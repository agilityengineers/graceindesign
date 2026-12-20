// server-only
/**
 * Product & Design inquiries: the master form behind every "Inspired by what you see?" CTA.
 *
 * Picture a reception desk with one sign-in book. Every CTA hands the visitor a ticket naming the video, article or page
 * it came from (`ref`). The desk looks the ticket up in the CMS to write down the title, the page and the featured
 * manufacturer, files the visit as a lead of kind `product_inquiry`, and rings the team (email + Slack by default).
 * The visitor gets a short acknowledgement email. Consultation follow-up sequences and the pre-consult checklist are
 * deliberately left out: this is a request for product information, not a booking.
 */
import { and, eq } from "drizzle-orm";
import { db, leads, leadActivity, pageBlocks, pages, posts, services } from "@/lib/db";
import { serviceHref } from "@/lib/data/site";
import { getSetting } from "@/lib/server/settings";
import { sendEmail } from "@/lib/server/outbox";
import { emitEvent } from "@/lib/server/webhooks";
import { notifyTeam, describeNotice } from "@/lib/server/notify";
import { publicLead } from "@/lib/server/consult";
import { featuredEpisodeOf, carouselEpisodesOf, type Episode } from "@/lib/episodes";
import {
  PRODUCT_INQUIRY_KIND, PRODUCT_INQUIRY_LABEL, activeCategories, pickCategories, pickContactMethod, cleanText,
  parseRef, formatRef, toPostInquiry, videoAnchor,
} from "@/lib/product-inquiry";

/** What a CTA reference points at, read from published content. */
export type InquirySource = {
  ref: string;
  kind: "video" | "article" | "page" | "service";
  /** The video, article or CTA title recorded on the lead (`leads.source_title`). */
  title: string;
  /** Groups leads on the dashboard's source filter (`leads.source_label`), e.g. "Home Health Series" or "WELLness articles". */
  pageLabel: string;
  /** Site path of the content, used for "Back to …" and stored as the originating page (`leads.source_page`). */
  url: string;
  /** Featured manufacturer set in the admin for that video, article or block (`leads.manufacturer`). */
  manufacturer: string;
};

/** Pages with their own designed route; CMS-made pages render at /p/<key>. */
const ROUTED_PAGES = new Set(["home", "about", "services", "hhr", "caribbean", "news", "contact", "aip-products", "aip-partners", "wellness", "home-health", "privacy", "terms", "accessibility"]);
const pagePath = (p: { key: string; slug: string }) => (ROUTED_PAGES.has(p.key) ? p.slug : `/p/${p.key}`);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const episodeTitle = (ep: Episode, fallback: string) => ep.title.trim() || (ep.num ? `Episode ${ep.num}` : fallback);

/** Look up a CTA reference. Unknown, unpublished or hidden content resolves to null (the form still works without it). */
export async function resolveInquirySource(raw: unknown): Promise<InquirySource | null> {
  const r = parseRef(raw);
  if (!r) return null;
  const ref = formatRef(r);
  if (r.type === "post") {
    const p = await db.query.posts.findFirst({ where: and(eq(posts.slug, r.slug), eq(posts.status, "published")) });
    if (!p) return null;
    // Grouped by section and category on the Leads source filter, e.g. "WELLness articles" or "Caribbean Blog".
    const pageLabel = p.scope === "caribbean" ? "Caribbean Blog" : p.category.trim() ? `${p.category.trim()} articles` : "News & Insights";
    return { ref, kind: "article", title: p.title, pageLabel, url: `/news/${p.slug}`, manufacturer: toPostInquiry(p.inquiry).featuredManufacturer || "" };
  }
  if (r.type === "service") {
    const svc = await db.query.services.findFirst({ where: and(eq(services.slug, r.slug), eq(services.status, "published")) });
    if (!svc) return null;
    const parent = svc.parentId ? await db.query.services.findFirst({ where: eq(services.id, svc.parentId) }) : null;
    return { ref, kind: "service", title: svc.title, pageLabel: "Services", url: serviceHref(svc.slug, parent?.slug), manufacturer: toPostInquiry(svc.inquiry).featuredManufacturer || "" };
  }
  const block = await db.query.pageBlocks.findFirst({ where: eq(pageBlocks.id, r.blockId) });
  if (!block || !block.visible) return null;
  const page = await db.query.pages.findFirst({ where: eq(pages.id, block.pageId) });
  if (!page || page.status !== "published") return null;
  const path = pagePath(page);
  const c = (block.content || {}) as Record<string, unknown>;
  if (r.type === "video") {
    const ep = block.type === "featured_episode" && r.index == null ? featuredEpisodeOf(c)
      : block.type === "episode_carousel" && r.index != null ? carouselEpisodesOf(c)[r.index] : undefined;
    if (!ep) return null;
    return { ref, kind: "video", title: episodeTitle(ep, page.title), pageLabel: page.title, url: `${path}#${videoAnchor(block.id, r.index)}`, manufacturer: ep.featuredManufacturer };
  }
  if (block.type !== "product_inquiry") return null;
  return { ref, kind: "page", title: text(c.contentTitle) || page.title, pageLabel: page.title, url: path, manufacturer: text(c.featuredManufacturer) };
}

export type ProductInquiryInput = {
  ref?: string | null;
  categories: unknown;
  name: unknown; email: unknown; phone?: unknown; location?: unknown; details?: unknown; contactPref?: unknown;
  utm?: Record<string, string>;
  honeypot?: string;
};
type Result = { ok: true; leadId: number; spam: boolean } | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTACT_PHRASE: Record<string, string> = { "Email": " by email", "Phone call": " by phone", "Text message": " by text message" };

export async function submitProductInquiry(input: ProductInquiryInput, meta: { ip?: string | null }): Promise<Result> {
  if (input.honeypot) return { ok: true, leadId: 0, spam: true };
  const settings = await getSetting("product_inquiry");
  const categories = pickCategories(input.categories, activeCategories(settings));
  const name = cleanText(input.name, 120);
  const email = cleanText(input.email, 200).toLowerCase();
  const phone = cleanText(input.phone, 40);
  const location = cleanText(input.location, 160);
  const details = cleanText(input.details, 3000, true);
  const contactPref = pickContactMethod(input.contactPref);
  if (!name || !email) return { ok: false, error: "Please add your name and email address." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Please check your email address." };
  if (!categories.length) return { ok: false, error: "Please choose at least one topic you'd like information on." };
  if ((contactPref === "Phone call" || contactPref === "Text message") && !phone) return { ok: false, error: "Please add a phone number so we can reach you that way." };

  const source = await resolveInquirySource(input.ref);
  const answers: Record<string, unknown> = { categories, location: location || undefined, contact_pref: contactPref || undefined, details: details || undefined, ref: source?.ref };
  for (const k of Object.keys(answers)) if (answers[k] === undefined) delete answers[k];

  const [lead] = await db.insert(leads).values({
    kind: PRODUCT_INQUIRY_KIND, name, email, phone: phone || null, contactPref, address: location || null,
    sourcePage: (source?.url || "/product-inquiry").slice(0, 300), sourceLabel: source?.pageLabel || PRODUCT_INQUIRY_LABEL,
    sourceTitle: source?.title || null, manufacturer: source?.manufacturer || null,
    utm: input.utm ?? {}, stage: "new", consentAt: new Date(), answers, tags: ["Product & Design"],
    followUpAt: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  }).returning();
  const from = source ? `“${source.title}” (${source.url})` : "the Product & Design form";
  await db.insert(leadActivity).values({ leadId: lead.id, type: "system", body: `Product & Design inquiry from ${from}${source?.manufacturer ? ` · featured manufacturer: ${source.manufacturer}` : ""}`, meta: { ip: meta.ip ?? undefined, ref: source?.ref } });

  // Acknowledgement to the visitor: sales conversation, so from consultation@ (a reply lands in the sales inbox). No response-time promise.
  if (settings.confirmVisitor) {
    const { phone: gidPhone } = await getSetting("contact");
    const first = name.split(" ")[0];
    await sendEmail({
      to: email, from: "consultation", subject: "We received your request — Grace In Design", relatedType: "lead", relatedId: lead.id,
      text: `Hi ${first},\n\nThank you for your interest in the products and design solutions ${source ? `featured in “${source.title}”` : "featured on our website"}. We've received your request for information on:\n\n${categories.map((c) => `• ${c}`).join("\n")}\n\nA member of the Grace In Design team will be in touch${CONTACT_PHRASE[contactPref || ""] || ""}. If there's anything you'd like to add in the meantime, simply reply to this email${gidPhone ? ` or call ${gidPhone}` : ""}.\n\nWarm regards,\nGrace In Design`,
    }).catch(() => null);
    await db.insert(leadActivity).values({ leadId: lead.id, type: "email", body: "Acknowledgement emailed to the visitor" });
  }

  const fields: [string, string][] = [["Name", name], ["Email", email], ["Phone", phone || "—"], ["Interested in", categories.join(", ")], ["From", source?.title || "Product & Design form"], ["Page", source?.url || "/product-inquiry"], ["Featured manufacturer", source?.manufacturer || "—"], ["Location", location || "—"], ["Preferred contact", contactPref || "—"]];
  const notice = await notifyTeam({
    kind: "product_inquiry",
    title: `New Product & Design inquiry: ${name}${source ? ` — ${source.title}` : ""}`,
    body: `New Product & Design inquiry.\n\n${fields.map(([k, v]) => `${k}: ${v}`).join("\n")}${details ? `\n\nAdditional information:\n${details}` : ""}`,
    fields: details ? [...fields, ["Additional information", details.slice(0, 500)]] : fields,
    adminPath: `/admin/leads?open=${lead.id}`,
    replyTo: email,
    sms: `New GID product inquiry: ${name} · ${categories[0]}${categories.length > 1 ? ` +${categories.length - 1}` : ""}${source ? ` · ${source.title}`.slice(0, 80) : ""}. Tap to open:`,
    cftTarget: "/crm",
    relatedType: "lead", relatedId: lead.id,
  }).catch((e) => ({ email: false, slack: false, sms: false, cftLink: null, errors: [String(e?.message || e)] }));
  await db.insert(leadActivity).values({ leadId: lead.id, type: "system", body: describeNotice(notice), meta: { slack: notice.slack, sms: notice.sms, email: notice.email } });
  await emitEvent("lead.created", { lead: publicLead(lead), kind: PRODUCT_INQUIRY_KIND, categories, source: source ? { ref: source.ref, kind: source.kind, title: source.title, url: source.url, manufacturer: source.manufacturer || null } : null }).catch(() => {});
  return { ok: true, leadId: lead.id, spam: false };
}
