/**
 * Product & Design inquiries: the "Inspired by what you see?" call to action under Home Health Series videos and
 * WELLness articles, and the one master form every CTA leads to (/product-inquiry).
 *
 * Plain rules and defaults shared by the site, the admin and the server. Keep this file free of database imports so
 * client components can use it.
 *
 * Think of each CTA as a labelled envelope: the link carries a short reference (`ref`) to the video, article or page it
 * sits under, never the title itself. The server looks the reference up in the CMS, so the content title and the
 * featured manufacturer recorded on the lead always come from the admin, not from whatever a visitor's URL says.
 */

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
  /** The one-line link directly under each Home Health Series video. */
  videoLink: string;
  /** Show that link under Home Health Series videos at all (each episode can also hide its own). */
  videoLinksOn: boolean;
  /** Show the CTA at the bottom of WELLness articles unless an article turns it off. */
  articlesOn: boolean;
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
  videoLink: "Request product & design information",
  videoLinksOn: true,
  articlesOn: true,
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
 */
export type InquiryRef =
  | { type: "post"; slug: string }
  | { type: "video"; blockId: number; index: number | null }
  | { type: "block"; blockId: number };

export function formatRef(r: InquiryRef): string {
  if (r.type === "post") return `post:${r.slug}`;
  if (r.type === "video") return r.index == null ? `video:${r.blockId}` : `video:${r.blockId}:${r.index}`;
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

// ---- Articles ------------------------------------------------------------------------------------------------------

/** The CTA settings an article can carry (posts.inquiry). `show`: auto = on for WELLness articles; on / off force it. */
export type PostInquiry = { show?: "auto" | "on" | "off"; heading?: string; button?: string; featuredManufacturer?: string };

export function toPostInquiry(v: unknown): PostInquiry {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const s = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  const show = o.show === "on" || o.show === "off" ? o.show : "auto";
  return { show, heading: s(o.heading, 160), button: s(o.button, 80), featuredManufacturer: s(o.featuredManufacturer, 120) };
}

/**
 * Whether an article shows the Product & Design CTA. Never on the Caribbean Blog. Otherwise an article's own on/off
 * wins; "automatic" means on for GID's own WELLness articles (category "WELLness", not RSS imports) while the
 * site-wide switch is on.
 */
export function articleShowsInquiry(post: { scope: string; category: string; origin: string; inquiry?: unknown }, s: Pick<ProductInquirySettings, "articlesOn">, wellnessCategory: string): boolean {
  if (post.scope !== "news") return false;
  const { show } = toPostInquiry(post.inquiry);
  if (show === "on") return true;
  if (show === "off") return false;
  return s.articlesOn && post.origin !== "rss" && post.category.trim().toLowerCase() === wellnessCategory.toLowerCase();
}

/** Keep a visitor-typed value short and single-spaced (multi-line fields keep their line breaks). */
export function cleanText(v: unknown, max: number, multiline = false): string {
  if (typeof v !== "string") return "";
  const s = multiline ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : v.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}
