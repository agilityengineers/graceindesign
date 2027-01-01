/** The rules behind `npm run content:shop` (scripts/etsy-to-shop.ts), kept apart from the database so tests/shop-links.test.ts can run them. */
import { SHOP_PATH } from "./store";

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const VIDEO_SERIES_PATH = "/healthy-home-resources/home-health-series";

/** An address of an Etsy SHOP front (etsy.com/shop/Name, Name.etsy.com), as opposed to one listing (etsy.com/listing/…, Name.etsy.com/listing/…). */
const SHOP_URL = /(?:https?:)?(?:\/\/)?(?:(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?shop\/[\w-]+|(?!www\.)[\w-]+\.etsy\.com)(?![\w-]*\/(?:[a-z]{2}\/)?listing)(?:[/?#][^\s"'<>)]*)?/gi;
export function isEtsyShopUrl(v: unknown): boolean { return typeof v === "string" && v.trim().replace(SHOP_URL, "") === "" && v.trim() !== ""; }

/** Points every Etsy shop link in a value at /shop: a field that holds just the link, or a link inside rich text. Visible text is left alone. */
export function moveShopLinks<T extends Json>(v: T): T {
  if (typeof v === "string") return (isEtsyShopUrl(v) ? SHOP_PATH : v.replace(/(href\s*=\s*)(["'])(.*?)\2/gi, (all, pre, q, url) => (isEtsyShopUrl(url) ? `${pre}${q}${SHOP_PATH}${q}` : all))) as T;
  if (Array.isArray(v)) return v.map((x) => moveShopLinks(x)) as T;
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moveShopLinks(x)])) as T;
  return v;
}

/** The shop's card on Healthy Home Resources: named for the series, or whichever card still links to the Etsy shop. Never one whose second link has already been set up. */
function isSeriesCard(card: Json): card is Obj {
  return isObj(card) && !("secondaryCta" in card && card.secondaryCta) && (isEtsyShopUrl(card.href) || /\b(healthy home|home health) series\b/i.test(String(card.title ?? "")));
}

/** One page block with its links moved, and a plain sentence for each thing that changed. */
export function moveBlock(pageKey: string, type: string, content: Json): { content: Json; notes: string[] } {
  const notes: string[] = []; let next = content;
  if (pageKey === "hhr" && type === "hhr_cards" && isObj(next) && Array.isArray(next.cards)) {
    next = { ...next, cards: next.cards.map((card) => {
      if (!isSeriesCard(card)) return card;
      notes.push(`“${card.title}” card: “Shop the collection” → ${SHOP_PATH} (was “${card.cta ?? ""}” → ${card.href ?? "nothing"}), and “Watch the video series” → ${VIDEO_SERIES_PATH}`);
      return { ...card, cta: "Shop the collection", href: SHOP_PATH, secondaryCta: "Watch the video series", secondaryHref: VIDEO_SERIES_PATH, showSecondary: true };
    }) };
  }
  if (pageKey === "home-health" && type === "page_header" && isObj(next) && !next.buttonLabel && !next.buttonHref) {
    next = { ...next, buttonLabel: "SHOP THE HEALTHY HOME SERIES", buttonHref: SHOP_PATH, showButton: true };
    notes.push(`header button “SHOP THE HEALTHY HOME SERIES” → ${SHOP_PATH}`);
  }
  const moved = moveShopLinks(next);
  if (JSON.stringify(moved) !== JSON.stringify(next)) notes.push(`Etsy shop link → ${SHOP_PATH}`);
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
