/**
 * Decides what a CMS "Call to action" button should do with the URL an editor typed.
 *
 * - empty, or anything under /contact  → open the consultation form (the block's original behaviour)
 * - a site path (/…) or page anchor (#…) → ordinary in-site link
 * - a full URL, mailto: or tel:         → external link, opened in a new tab for http(s)
 * - a bare domain ("etsy.com/listing/…")  → treated as https://, so it doesn't resolve
 *                                          relative to the current page
 */
export type CtaTarget =
  | { kind: "consult" }
  | { kind: "internal"; href: string }
  | { kind: "external"; href: string; newTab: boolean };

const BARE_DOMAIN = /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(?=[/?#:]|$)/i;

export function resolveCtaHref(raw: unknown): CtaTarget {
  const href = typeof raw === "string" ? raw.trim() : "";
  if (!href || /^\/contact(?=[/?#]|$)/i.test(href)) return { kind: "consult" };
  if (href.startsWith("/") && !href.startsWith("//")) return { kind: "internal", href };
  if (href.startsWith("#")) return { kind: "internal", href };
  if (/^https?:\/\//i.test(href)) return { kind: "external", href, newTab: true };
  if (href.startsWith("//")) return { kind: "external", href: `https:${href}`, newTab: true };
  if (/^(mailto|tel):/i.test(href)) return { kind: "external", href, newTab: false };
  if (BARE_DOMAIN.test(href)) return { kind: "external", href: `https://${href}`, newTab: true };
  // Anything else (e.g. "javascript:", or text that isn't a link) is not trusted as a URL:
  // fall back to the consultation form rather than render a broken or unsafe link.
  return { kind: "consult" };
}
