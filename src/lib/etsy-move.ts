/** The rules behind `npm run content:shop` (scripts/etsy-to-shop.ts), kept apart from the database so tests/shop-links.test.ts can run them. */
import { SHOP_PATH } from "./store";

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const VIDEO_SERIES_PATH = "/healthy-home-resources/home-health-series";

/** Grace In Design's OWN Etsy shop front: etsy.com/shop/GraceInDesign…, graceindesign….etsy.com. Another maker's shop (say, a vendor in an event or article) and single listings (…/listing/…) are not ours to redirect. */
const SHOP_URL = /^(?:(?:https?:)?\/\/)?(?:(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?shop\/graceindesign[a-z0-9]*|graceindesign[a-z0-9]*\.etsy\.com(?!\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?listing\b))(?:[/?#][^\s"'<>]*)?$/i;
export function isEtsyShopUrl(v: unknown): boolean { return typeof v === "string" && SHOP_URL.test(v.trim()); }

/** Points every link to our Etsy shop in a value at /shop: a field that holds just the link, or a link inside rich text. Visible text is left alone. Each address replaced is added to `old`. */
export function moveShopLinks<T extends Json>(v: T, old: string[] = []): T {
  if (typeof v === "string") {
    if (isEtsyShopUrl(v)) { old.push(v.trim()); return SHOP_PATH as T; }
    return v.replace(/(href\s*=\s*)(["'])(.*?)\2/gi, (all, pre, q, url) => { if (!isEtsyShopUrl(url)) return all; old.push(url); return `${pre}${q}${SHOP_PATH}${q}`; }) as T;
  }
  if (Array.isArray(v)) return v.map((x) => moveShopLinks(x, old)) as T;
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moveShopLinks(x, old)])) as T;
  return v;
}

/**
 * The one card to give the shop and video links: "Healthy Home Series", or the older "Home Health Series" name if that card sells from Etsy.
 * Once its main link has left Etsy and it has been saved with the second-link fields, it is the admin's and stays as it is, even if they cleared it.
 */
function seriesCard(cards: Json[]): number {
  const named = (re: RegExp, needsEtsy: boolean) => cards.findIndex((c) => isObj(c) && re.test(String(c.title ?? "")) && (!needsEtsy || isEtsyShopUrl(c.href)));
  const healthy = named(/\bhealthy home series\b/i, false); const i = healthy >= 0 ? healthy : named(/\bhome health series\b/i, true);
  const card = i >= 0 ? (cards[i] as Obj) : null;
  return card && (isEtsyShopUrl(card.href) || !("showSecondary" in card)) ? i : -1;
}

/** One page block with its links moved, and a plain sentence for each thing that changed. */
export function moveBlock(pageKey: string, type: string, content: Json): { content: Json; notes: string[] } {
  const notes: string[] = []; let next = content;
  if (pageKey === "hhr" && type === "hhr_cards" && isObj(next) && Array.isArray(next.cards)) {
    const i = seriesCard(next.cards);
    if (i >= 0) {
      const card = next.cards[i] as Obj;
      notes.push(`“${card.title}” card: “Shop the collection” → ${SHOP_PATH} (was “${card.cta ?? ""}” → ${card.href ?? "nothing"}), and “Watch the video series” → ${VIDEO_SERIES_PATH}`);
      next = { ...next, cards: next.cards.map((c, n) => (n === i ? { ...card, cta: "Shop the collection", href: SHOP_PATH, secondaryCta: "Watch the video series", secondaryHref: VIDEO_SERIES_PATH, showSecondary: true } : c)) };
    }
  }
  if (pageKey === "home-health" && type === "page_header" && isObj(next) && !("showButton" in next)) {
    next = { ...next, buttonLabel: "SHOP THE HEALTHY HOME SERIES", buttonHref: SHOP_PATH, showButton: true };
    notes.push(`header button “SHOP THE HEALTHY HOME SERIES” → ${SHOP_PATH}`);
  }
  const old: string[] = []; const moved = moveShopLinks(next, old);
  for (const url of old) notes.push(`link ${url} → ${SHOP_PATH}`);
  return { content: moved, notes };
}

/** Every piece of text that still mentions Etsy, shortened around the word, so an admin can find it. */
export function etsyMentions(v: unknown): string[] {
  if (typeof v === "string") {
    const i = v.search(/etsy/i); if (i < 0) return [];
    const plain = /<\w/.test(v) && !/etsy/i.test(v.replace(/<[^>]+>/g, "")) ? v : v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); // keep the tags only when the mention is inside one (a link's address)
    const at = plain.search(/etsy/i); const from = Math.max(0, at - 70), to = Math.min(plain.length, at + 70);
    return [`${from > 0 ? "…" : ""}${plain.slice(from, to).trim()}${to < plain.length ? "…" : ""}`];
  }
  if (Array.isArray(v)) return v.flatMap(etsyMentions);
  return isObj(v) ? Object.values(v).flatMap(etsyMentions) : [];
}
