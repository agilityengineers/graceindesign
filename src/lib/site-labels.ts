/**
 * Wording that isn't part of any page's blocks: the menu and footer labels, and the Shop page's own text.
 * Edited in Admin → Content → Site settings. Client-safe and pure, so the menu (a client component), the
 * server and the tests all share one set of rules. A field left blank always falls back to the wording here,
 * so a menu item can never end up with no name.
 */
export const NAV_LABEL_DEFAULTS = {
  home: "Home",
  about: "About",
  services: "Services",
  hhr: "Healthy Home Resources",
  shop: "Shop",
  caribbean: "Caribbean Connection",
  news: "News & Insights",
  aipProducts: "AIP Products",
  aipProductsNote: "Aging In Place essentials we recommend",
  wellness: "WELLness Resources",
  wellnessNote: "Guides for healthier living spaces",
  homeHealth: "Home Health Series",
  homeHealthNote: "Articles & videos on home wellness",
  aipPartners: "AIP Partners",
  aipPartnersNote: "Professionals we know and trust",
  contact: "Contact",
  footerCompany: "Company",
  footerContact: "Contact",
};
export type NavLabels = typeof NAV_LABEL_DEFAULTS;
export type NavLabelKey = keyof NavLabels;

export const SHOP_PAGE_DEFAULTS = {
  eyebrow: "Shop",
  title: "Healthy Home Series",
  intro: "Practical guides and checklists from our Certified Aging-in-Place Specialists. Buy once, download straight away, keep forever.",
  emptyMessage: "The shop is being stocked. Please check back soon.",
  seoTitle: "Shop",
  seoDescription: "Guides, checklists and resources from Grace In Design's Healthy Home Series. Instant digital download.",
};
export type ShopPageText = typeof SHOP_PAGE_DEFAULTS;

/** The saved wording with every blank (or missing, or non-text) field replaced by its default. Unknown keys are dropped. */
function withDefaults<T extends Record<string, string>>(defaults: T, saved: unknown): T {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(defaults).map(([k, d]) => { const v = s[k]; return [k, typeof v === "string" && v.trim() ? v.trim() : d]; })) as T;
}
export function navLabels(saved: unknown): NavLabels { return withDefaults(NAV_LABEL_DEFAULTS, saved); }
export function shopPageText(saved: unknown): ShopPageText { return withDefaults(SHOP_PAGE_DEFAULTS, saved); }

/** The admin form: each group of labels, in the order visitors meet them. */
export const NAV_LABEL_FIELDS: { title: string; fields: { key: NavLabelKey; label: string }[] }[] = [
  { title: "Main menu", fields: [
    { key: "home", label: "Home" }, { key: "about", label: "About" }, { key: "services", label: "Services" }, { key: "hhr", label: "Healthy Home Resources" },
    { key: "shop", label: "Shop" }, { key: "caribbean", label: "Caribbean Connection" }, { key: "news", label: "News & Insights" },
  ] },
  { title: "Healthy Home Resources dropdown", fields: [
    { key: "aipProducts", label: "AIP Products" }, { key: "aipProductsNote", label: "AIP Products: small description" },
    { key: "wellness", label: "WELLness Resources" }, { key: "wellnessNote", label: "WELLness Resources: small description" },
    { key: "homeHealth", label: "Video series" }, { key: "homeHealthNote", label: "Video series: small description" },
    { key: "aipPartners", label: "AIP Partners" }, { key: "aipPartnersNote", label: "AIP Partners: small description" },
  ] },
  { title: "Footer only", fields: [
    { key: "footerCompany", label: "First column heading" }, { key: "footerContact", label: "Last column heading" }, { key: "contact", label: "Contact link" },
  ] },
];

/** Longest wording a label may have: enough for any sensible name, short enough to keep the menu on one line. */
export function labelMax(key: NavLabelKey) { return key.endsWith("Note") ? 60 : 30; }
/** What the admin form sends, tidied for saving: one line each, trimmed to length, blanks kept blank (so they keep following the default). */
export function cleanText<T extends Record<string, string>>(defaults: T, read: (key: string) => string, max: (key: string) => number): T {
  return Object.fromEntries(Object.keys(defaults).map((k) => [k, read(k).replace(/\s+/g, " ").trim().slice(0, max(k))])) as T;
}

/** "Home Health Series page": the source recorded on a new lead from the video page follows the menu label. Leads already saved keep the label they came in with. */
export function pageSourceLabel(sourcePage: string, labels: Record<string, string>, nav: NavLabels): string {
  if (sourcePage === "home-health") return `${nav.homeHealth} page`;
  return labels[sourcePage] || "Website";
}
