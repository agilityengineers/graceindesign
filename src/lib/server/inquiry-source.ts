// server-only
/**
 * Where a lead came from: the video, article, service page or CTA block named by a CTA's reference
 * (`video:<block>[:<card>]`, `post:<slug>`, `service:<slug>`, `block:<id>`; src/lib/product-inquiry.ts).
 *
 * Shared by the product-information form (src/lib/server/product-inquiry.ts) and the consultation form
 * (src/lib/server/consult.ts), so a Home Health Series video's CTA records the same details whichever form it leads to.
 * Everything is read from published content, never from the visitor's URL.
 */
import { and, eq } from "drizzle-orm";
import { db, pageBlocks, pages, posts, services } from "@/lib/db";
import { serviceHref } from "@/lib/service-href"; // not "@/lib/data/site": that module is server-only, and this file is reached by `npm run cron`
import { featuredEpisodeOf, carouselEpisodesOf, type Episode } from "@/lib/episodes";
import { parseRef, formatRef, toPostInquiry, videoAnchor, episodeLabel } from "@/lib/product-inquiry";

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
  /** Videos only: the episode number as the admin typed it ("08"), stored on the lead as `answers.episode`. */
  episode: string;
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
    return { ref, kind: "article", title: p.title, pageLabel, url: `/news/${p.slug}`, manufacturer: toPostInquiry(p.inquiry).featuredManufacturer || "", episode: "" };
  }
  if (r.type === "service") {
    const svc = await db.query.services.findFirst({ where: and(eq(services.slug, r.slug), eq(services.status, "published")) });
    if (!svc) return null;
    const parent = svc.parentId ? await db.query.services.findFirst({ where: eq(services.id, svc.parentId) }) : null;
    return { ref, kind: "service", title: svc.title, pageLabel: "Services", url: serviceHref(svc.slug, parent?.slug), manufacturer: toPostInquiry(svc.inquiry).featuredManufacturer || "", episode: "" };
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
    return { ref, kind: "video", title: episodeTitle(ep, page.title), pageLabel: page.title, url: `${path}#${videoAnchor(block.id, r.index)}`, manufacturer: ep.featuredManufacturer, episode: ep.num.trim().slice(0, 20) };
  }
  if (block.type !== "product_inquiry") return null;
  return { ref, kind: "page", title: text(c.contentTitle) || page.title, pageLabel: page.title, url: path, manufacturer: text(c.featuredManufacturer), episode: "" };
}

/** "“Grab bars that look good” (Episode 08)" for activity logs and notifications. */
export function describeSource(s: Pick<InquirySource, "title" | "episode">): string {
  const ep = episodeLabel(s.episode);
  return `“${s.title}”${ep && !s.title.includes(ep) ? ` (${ep})` : ""}`;
}

/**
 * Details of the source kept in a lead's `answers`: the reference and, for videos, the episode number. The Leads
 * drawer reads them for its "where it came from" panel and leaves them out of the visitor's own answers.
 */
export function sourceAnswers(s: InquirySource | null): Record<string, string> {
  if (!s) return {};
  return { ref: s.ref, ...(s.episode ? { episode: s.episode } : {}) };
}
