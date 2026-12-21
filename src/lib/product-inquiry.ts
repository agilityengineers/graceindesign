/**
 * Product & Design inquiries: the "Inspired by what you see?" call to action and the one master form every CTA leads
 * to (/product-inquiry). The CTA can go anywhere on the site: beside Home Health Series videos (on by default, and each
 * video can send its CTA to the consultation form or a link instead; see `videoCta`), at the
 * bottom of any article in any section (automatic for the categories chosen in the admin, WELLness by default), on any
 * service page, and as a block on any CMS page, Caribbean Connection included.
 *
 * Plain rules and defaults shared by the site, the admin and the server. Keep this file free of database imports so
 * client components can use it.
 *
 * Think of each CTA as a labelled envelope: the link carries a short reference (`ref`) to the video, article or page it
 * sits under, never the title itself. The server looks the reference up in the CMS, so the content title and the
 * featured manufacturer recorded on the lead always come from the admin, not from whatever a visitor's URL says.
 */

import { resolveCtaHref } from "./cta-href";

/** `leads.kind` for submissions from the master inquiry form. Every other lead keeps the default `consultation`. */
export const PRODUCT_INQUIRY_KIND = "product_inquiry";
export const LEAD_KINDS = ["consultation", PRODUCT_INQUIRY_KIND] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];
/** Labels for the Leads dashboard's Type filter. `consultation` also covers the older non-consultation forms (e.g. the checklist). */
export const LEAD_KIND_LABELS: Record<LeadKind, string> = { consultation: "Consultations & other", [PRODUCT_INQUIRY_KIND]: "Product & Design" };
export const PRODUCT_INQUIRY_LABEL = "Product & Design Inquiry";

export type InquiryCategory = { label: string; active: boolean };

export type ProductInquirySettings = {
  /** CTA wording used everywhere a block or article doesn't override it. */
  heading: string;
  description: string;
  button: string;
  /** Default text of the secondary CTA beside each Home Health Series video when it leads to the product-information form. */
  videoLink: string;
  /** Default text of that CTA when an episode sends it to the GID consultation form instead. */
  videoConsultLink: string;
  /** Show the CTA beside Home Health Series videos at all (each episode can also hide its own, change its text or destination). */
  videoLinksOn: boolean;
  /** Show the CTA automatically at the bottom of articles in `articleCategories` (any section) unless an article turns it off. */
  articlesOn: boolean;
  /** Article categories that get the CTA automatically. Any other article (Caribbean Blog included) can switch it on itself. */
  articleCategories: string[];
  /** The master form's question and the choices offered, in order. Hidden ones stay on old leads but aren't offered. */
  formHeading: string;
  submitLabel: string;
  categories: InquiryCategory[];
  /** Team notification channels for a new inquiry. Email goes to the sales inbox in Form builder → Notifications. */
  emailTeam: boolean;
  slackTeam: boolean;
  smsTeam: boolean;
  /** Short acknowledgement emailed to the visitor (no response-time promise). */
  confirmVisitor: boolean;
};

export const DEFAULT_INQUIRY_CATEGORIES: string[] = [
  "Bathroom hardware and accessories",
  "Decorative grab bars and support rails",
  "Shower benches and bathing solutions",
  "Kitchen hardware and accessories",
  "Cabinetry and storage solutions",
  "Furniture and furnishings",
  "Rugs and flooring",
  "Lighting solutions",
  "Aging In Place solutions",
  "Other products and design services",
];

export const PRODUCT_INQUIRY_DEFAULTS: ProductInquirySettings = {
  heading: "Inspired by what you see?",
  description: "Interested in learning more about the products and design solutions featured here? Let Grace In Design help you explore the possibilities.",
  button: "Request Product & Design Information",
  videoLink: "Request Product Information",
  videoConsultLink: "Consult With GID",
  videoLinksOn: true,
  articlesOn: true,
  articleCategories: ["WELLness"],
  formHeading: "What would you like more information on?",
  submitLabel: "Connect with GID",
  categories: DEFAULT_INQUIRY_CATEGORIES.map((label) => ({ label, active: true })),
  emailTeam: true,
  slackTeam: true,
  smsTeam: false,
  confirmVisitor: true,
};

/** "Preferred method of contact" choices on the form. */
export const CONTACT_METHODS = ["Email", "Phone call", "Text message", "No preference"] as const;

/** The category labels the form offers right now, in order. */
export function activeCategories(s: Pick<ProductInquirySettings, "categories">): string[] {
  return (Array.isArray(s.categories) ? s.categories : []).filter((c) => c && c.active && typeof c.label === "string" && c.label.trim()).map((c) => c.label.trim());
}

/**
 * What a visitor ticked, reduced to categories the form actually offers (case-insensitive match), once each, in the
 * admin's order. Anything else (a stale or forged value) is dropped.
 */
export function pickCategories(input: unknown, offered: string[]): string[] {
  const wanted = new Set((Array.isArray(input) ? input : []).filter((v): v is string => typeof v === "string").map((v) => v.trim().toLowerCase()));
  return offered.filter((label) => wanted.has(label.toLowerCase()));
}

/** Clean an admin-edited category list: trimmed, non-empty, unique labels (first one wins), at most 40, 120 characters each. */
export function cleanCategories(input: unknown): InquiryCategory[] {
  const out: InquiryCategory[] = []; const seen = new Set<string>();
  for (const c of Array.isArray(input) ? input : []) {
    const label = typeof c === "string" ? c : c && typeof c === "object" ? (c as { label?: unknown }).label : "";
    if (typeof label !== "string") continue;
    const clean = label.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push({ label: clean, active: typeof c === "object" && c ? (c as { active?: unknown }).active !== false : true });
    if (out.length >= 40) break;
  }
  return out;
}

/** The one value from CONTACT_METHODS a visitor picked, or null. */
export function pickContactMethod(v: unknown): string | null {
  return typeof v === "string" ? CONTACT_METHODS.find((m) => m.toLowerCase() === v.trim().toLowerCase()) ?? null : null;
}

// ---- Where an inquiry came from ---------------------------------------------------------------------------------

/**
 * A reference to the content a CTA sits under:
 * - `post:<slug>`               a News & Insights article
 * - `video:<blockId>`           the featured Home Health Series episode in that block
 * - `video:<blockId>:<index>`   card `index` (0-based) in a Home Health Series episode carousel block
 * - `block:<blockId>`           a Product & Design inquiry CTA block placed on a page
 * - `service:<slug>`            the CTA on a service page
 */
export type InquiryRef =
  | { type: "post"; slug: string }
  | { type: "video"; blockId: number; index: number | null }
  | { type: "block"; blockId: number }
  | { type: "service"; slug: string };

export function formatRef(r: InquiryRef): string {
  if (r.type === "post") return `post:${r.slug}`;
  if (r.type === "video") return r.index == null ? `video:${r.blockId}` : `video:${r.blockId}:${r.index}`;
  if (r.type === "service") return `service:${r.slug}`;
  return `block:${r.blockId}`;
}

export function parseRef(v: unknown): InquiryRef | null {
  if (typeof v !== "string" || v.length > 200) return null;
  let m = /^post:([a-z0-9][a-z0-9-]{0,180})$/.exec(v);
  if (m) return { type: "post", slug: m[1] };
  m = /^video:(\d{1,9})(?::(\d{1,4}))?$/.exec(v);
  if (m) return { type: "video", blockId: Number(m[1]), index: m[2] == null ? null : Number(m[2]) };
  m = /^block:(\d{1,9})$/.exec(v);
  if (m) return { type: "block", blockId: Number(m[1]) };
  m = /^service:([a-z0-9][a-z0-9-]{0,180})$/.exec(v);
  if (m) return { type: "service", slug: m[1] };
  return null;
}

/** Link to the master form for a piece of content. */
export function inquiryHref(r: InquiryRef | null): string {
  return r ? `/product-inquiry?ref=${encodeURIComponent(formatRef(r))}` : "/product-inquiry";
}

/** In-page anchor for a Home Health Series video, so "Back to the video" lands on it. */
export function videoAnchor(blockId: number, index: number | null): string {
  return index == null ? "featured-episode" : `episode-${blockId}-${index}`;
}

// ---- The secondary CTA beside each Home Health Series video -------------------------------------------------------

/**
 * Where an episode's CTA leads, chosen per video in Content → Pages → Home Health Series:
 * - `inquiry`      the product-information form (/product-inquiry), the default
 * - `consultation` the GID consultation form (the same pop-up as every "Book a consultation" button)
 * - `link`         any other page on the site, or another website (e.g. a manufacturer's product page)
 */
export const VIDEO_CTA_DESTINATIONS = [
  { value: "inquiry", label: "Product information form (default)" },
  { value: "consultation", label: "GID consultation form" },
  { value: "link", label: "Another page or website (CTA link below)" },
] as const;
export type VideoCtaDestination = (typeof VIDEO_CTA_DESTINATIONS)[number]["value"];

/** Anything unrecognised, including the blank value a newly added episode starts with, means the product-information form. */
export function toVideoCtaDestination(v: unknown): VideoCtaDestination {
  return v === "consultation" || v === "link" ? v : "inquiry";
}

/** The per-episode fields the CTA reads (src/lib/episodes.ts). */
export type VideoCtaEpisode = { num: string; title: string; hideProductLink: boolean; ctaText: string; ctaDestination: string; ctaLink: string };

/**
 * What the CTA beside one video does. Like a luggage tag, every version carries the video's reference, so the lead that
 * comes out of it records the video, the episode number and the featured manufacturer:
 * - `inquiry`: a link to the product-information form with `?ref=`
 * - `consultation`: a button that opens the consultation form, which sends the same `ref` with the request
 * - `link`: an ordinary link. Site pages open in place; other websites open in a new tab and, unless the admin already
 *   added their own, get `utm_` tags naming GID, the series and the episode so the other site's analytics can see where
 *   the visit came from.
 */
export type VideoCta =
  | { kind: "inquiry"; label: string; href: string }
  | { kind: "consultation"; label: string; ref: string }
  | { kind: "link"; label: string; href: string; external: boolean; newTab: boolean };

/**
 * The CTA for one episode, or null when it is hidden (site-wide switch off, or the episode's own "Hide" ticked).
 * A "link" destination with a blank or unusable link (e.g. `javascript:`) falls back to the product-information form,
 * so the CTA never renders a broken link; a link to /contact opens the consultation form like every other GID CTA.
 */
export function videoCta(ep: VideoCtaEpisode, s: Pick<ProductInquirySettings, "videoLinksOn" | "videoLink" | "videoConsultLink">, ref: InquiryRef): VideoCta | null {
  if (!s.videoLinksOn || ep.hideProductLink) return null;
  let dest = toVideoCtaDestination(ep.ctaDestination);
  let target: ReturnType<typeof resolveCtaHref> | null = null;
  if (dest === "link") {
    target = resolveCtaHref(ep.ctaLink);
    // resolveCtaHref answers "consult" for a /contact link and for anything it can't use as a link.
    if (target.kind === "consult") dest = /^\s*\/contact(?=[/?#]|\s*$)/i.test(ep.ctaLink || "") ? "consultation" : "inquiry";
    // A pasted link to the product form itself becomes the tracked version.
    else if (target.kind === "internal" && /^\/product-inquiry(?=[?#]|$)/.test(target.href)) dest = "inquiry";
  }
  const own = (ep.ctaText || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (dest === "consultation") return { kind: "consultation", label: own || s.videoConsultLink.trim() || PRODUCT_INQUIRY_DEFAULTS.videoConsultLink, ref: formatRef(ref) };
  if (dest === "inquiry" || !target || target.kind === "consult") return { kind: "inquiry", label: own || s.videoLink.trim() || PRODUCT_INQUIRY_DEFAULTS.videoLink, href: inquiryHref(ref) };
  const label = own || "Learn more";
  if (target.kind === "internal") return { kind: "link", label, href: target.href, external: false, newTab: false };
  return { kind: "link", label, href: target.newTab ? withVideoUtm(target.href, ep) : target.href, external: true, newTab: target.newTab };
}

/**
 * `utm_source=graceindesign&utm_medium=video&utm_campaign=home-health-series&utm_content=episode-4` added to a link to
 * another website. Left exactly as typed when it already carries any `utm_` tag (the admin's own tracking wins) or
 * isn't a valid http(s) URL.
 */
export function withVideoUtm(href: string, ep: Pick<VideoCtaEpisode, "num" | "title">): string {
  let u: URL;
  try { u = new URL(href); } catch { return href; }
  if (!/^https?:$/.test(u.protocol) || [...u.searchParams.keys()].some((k) => k.toLowerCase().startsWith("utm_"))) return href;
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  const content = ep.num.trim() ? `episode-${slug(ep.num.trim())}` : slug(ep.title);
  u.searchParams.set("utm_source", "graceindesign");
  u.searchParams.set("utm_medium", "video");
  u.searchParams.set("utm_campaign", "home-health-series");
  if (content) u.searchParams.set("utm_content", content);
  return u.toString();
}

/**
 * Keys in a lead's `answers` that the server writes from a CTA reference (the content, its episode number, and for
 * consultations the video's page), never the visitor. The consultation form drops any a visitor sends.
 */
export const SOURCE_ANSWER_KEYS = ["ref", "episode", "source_url"];

/** "4" → "Episode 4"; "Ep. 4" / "Episode 4" stay as typed. Empty stays empty. */
export function episodeLabel(num: string): string {
  const n = (num || "").trim();
  return !n ? "" : /^\d+[a-z]?$/i.test(n) ? `Episode ${n}` : n;
}

// ---- Articles and service pages ------------------------------------------------------------------------------------

/**
 * The CTA settings an article (posts.inquiry) or a service page (services.inquiry) carries. `show`: on / off force it;
 * auto = the site-wide rule (articles: on for the automatic categories; service pages: off).
 */
export type PostInquiry = { show?: "auto" | "on" | "off"; heading?: string; button?: string; featuredManufacturer?: string };
export type ServiceInquiry = PostInquiry;

export function toPostInquiry(v: unknown): PostInquiry {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const s = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const show = o.show === "on" || o.show === "off" ? o.show : "auto";
  return { show, heading: s(o.heading, 160), button: s(o.button, 80), featuredManufacturer: s(o.featuredManufacturer, 120) };
}

/**
 * Whether an article shows the Product & Design CTA, in any section (News & Insights or the Caribbean Blog). The
 * article's own on/off wins; "automatic" means on for GID's own articles (not RSS imports) whose category is one of the
 * admin's automatic categories, while the site-wide switch is on.
 */
export function articleShowsInquiry(post: { category: string; origin: string; inquiry?: unknown }, s: Pick<ProductInquirySettings, "articlesOn" | "articleCategories">): boolean {
  const { show } = toPostInquiry(post.inquiry);
  if (show === "on") return true;
  if (show === "off") return false;
  const auto = new Set((Array.isArray(s.articleCategories) ? s.articleCategories : []).map((c) => String(c).trim().toLowerCase()).filter(Boolean));
  return s.articlesOn && post.origin !== "rss" && auto.has(post.category.trim().toLowerCase());
}

/** Whether a service page shows the CTA: only when its own setting says so (the consultation form stays the main ask). */
export function serviceShowsInquiry(svc: { inquiry?: unknown }): boolean {
  return toPostInquiry(svc.inquiry).show === "on";
}

/** "WELLness, Aging In Place" → ["WELLness", "Aging In Place"]: trimmed, unique (case-insensitive), at most 20. */
export function parseCategoryList(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [];
  const out: string[] = []; const seen = new Set<string>();
  for (const p of parts) { const c = String(p).replace(/\s+/g, " ").trim().slice(0, 80); if (c && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); out.push(c); } }
  return out.slice(0, 20);
}

/** Keep a visitor-typed value short and single-spaced (multi-line fields keep their line breaks). */
export function cleanText(v: unknown, max: number, multiline = false): string {
  if (typeof v !== "string") return "";
  const s = multiline ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : v.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}
