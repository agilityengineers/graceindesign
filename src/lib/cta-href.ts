/**
 * Decides what a CMS "Call to action" button should do with the URL an editor typed.
 *
 * - empty, or anything under /contact  → open the consultation form (the block's original behaviour)
 * - a site path (/…) or page anchor (#…) → ordinary in-site link
 * - a full URL, mailto: or tel:         → external link, opened in a new tab for http(s)
 * - a bare domain ("example.com/guide")  → treated as https://, so it doesn't resolve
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

export type LinkTarget = Exclude<CtaTarget, { kind: "consult" }>;
/**
 * The same rules for a plain text link (a resource card's second link), which never opens the consultation form:
 * /contact is an ordinary page, and a blank or unusable address gives null so no broken link is drawn.
 */
export function resolveLinkHref(raw: unknown): LinkTarget | null {
  const href = typeof raw === "string" ? raw.trim() : "";
  if (/^\/contact(?=[/?#]|$)/i.test(href)) return { kind: "internal", href };
  const t = resolveCtaHref(href);
  return t.kind === "consult" ? null : t;
}

/** A label as typed, without an arrow at the end: the site draws its own, and editors often paste one in ("Shop the collection →"). */
export function ctaText(raw: unknown): string { return (typeof raw === "string" ? raw : "").replace(/\s*(→|->|&rarr;)\s*$/i, "").trim(); }

/** A page header's button, or null when it is switched off, has no label or has no destination. */
export function headerButton(c: Record<string, unknown>): { label: string; target: CtaTarget } | null {
  const label = ctaText(c.buttonLabel);
  const href = typeof c.buttonHref === "string" ? c.buttonHref.trim() : "";
  return c.showButton === true && label && href ? { label, target: resolveCtaHref(href) } : null;
}

/** A resource card's second link, or null when it is switched off or incomplete. With one, the card stops being a single big link. */
export function secondaryLink(card: Record<string, unknown>): { label: string; target: LinkTarget } | null {
  const label = ctaText(card.secondaryCta); const target = resolveLinkHref(card.secondaryHref);
  return card.showSecondary === true && label && target ? { label, target } : null;
}
