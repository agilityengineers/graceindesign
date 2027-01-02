/**
 * The shop: products Grace In Design sells itself (digital downloads first), as opposed to the Amazon
 * and other-store listings the catalog links out to. Client-safe and pure — no database, no network — so
 * `tsx --test tests/store.test.ts` can exercise every rule.
 *
 * Who does what: the website is the shop floor (catalog, product pages, search, reviews) and the
 * stockroom (the files). ThriveCart is the till: it takes the payment through Stripe, then tells the
 * site about the sale (src/app/api/webhooks/thrivecart), and the site hands over the goods.
 */

/** `products.retailer` for something sold here. */
export const OWN_RETAILER = "own";
export const SHOP_PATH = "/shop";
export function shopPath(slug: string) { return `${SHOP_PATH}/${slug}`; }
export function orderPath(token: string) { return `${SHOP_PATH}/order/${token}`; }

/** Storage folder for the files buyers pay for. Private, and never served by /api/media (classifyMediaKey). */
export const STORE_FILES_ROOT = "store";
export function productFileKey(productId: number, storedName: string) { return `${STORE_FILES_ROOT}/files/${productId}/${storedName}`; }

/** One file per download product can be large; uploads travel in pieces (upload-limits.ts), so this is the cap on the joined file. */
export const PRODUCT_FILE_MAX_MB = 100;
/** How many times one order may fetch one file. Generous for a buyer with several devices, stingy for a link passed around a forum. */
export const MAX_DOWNLOADS_PER_FILE = 25;
/** Days after a purchase before the buyer is asked for a review. */
export const REVIEW_REQUEST_AFTER_DAYS = 7;

// --- Prices ------------------------------------------------------------------------

/** 1250 → "$12.50", 1200 → "$12". */
export function formatCents(cents: number | null | undefined, currency = "USD") {
  if (cents == null || !Number.isFinite(cents)) return "";
  const whole = cents % 100 === 0;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100); }
  catch { return `$${(cents / 100).toFixed(whole ? 0 : 2)}`; }
}
/** "$12.50", "12.5", "12" → 1250, 1250, 1200. Null for anything that isn't a price (blank, "free", negative). */
export function parsePriceToCents(input: string | null | undefined): number | null {
  const s = String(input ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
/** "Save 25%" for a bundle or a sale; empty when there is nothing to save. */
export function savingsLabel(priceCents: number | null | undefined, compareAtCents: number | null | undefined) {
  if (!priceCents || !compareAtCents || compareAtCents <= priceCents) return "";
  return `Save ${Math.round((1 - priceCents / compareAtCents) * 100)}%`;
}

// --- ThriveCart ----------------------------------------------------------------------

/** "product-12", "bump-12", "upsell-3", "downsell-5": how ThriveCart names what was bought (its `purchase_map`). */
export function isTcRef(v: unknown): v is string { return typeof v === "string" && /^(product|bump|upsell|downsell)-\d+$/.test(v); }
/** What the admin types into "ThriveCart product ID": "12" means product-12; codes such as "upsell-3" are kept; anything else is dropped. */
export function parseTcRefs(input: string | null | undefined): string[] {
  const out = new Set<string>();
  for (const raw of String(input ?? "").split(/[\s,;]+/)) {
    const t = raw.trim().toLowerCase();
    if (/^\d+$/.test(t)) out.add(`product-${Number(t)}`);
    else if (isTcRef(t)) out.add(t.replace(/-0+(\d)/, "-$1"));
  }
  return [...out];
}
/** A ThriveCart checkout link must be a full https address; the product id rides along so the sale can be matched even before the ThriveCart product ID is filled in. */
export function isCheckoutUrl(url: string | null | undefined) { try { return new URL(String(url)).protocol === "https:"; } catch { return false; } }
export function checkoutLink(url: string, productId: number) {
  try { const u = new URL(url); u.searchParams.set("passthrough[gid_product]", String(productId)); return u.toString(); } catch { return url; }
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/**
 * ThriveCart posts form fields with PHP-style names (`customer[email]`, `purchase_map[0]`, `order[charges][0][name]`).
 * This rebuilds the nested object. Lists come back as arrays; names that could tamper with object internals are skipped.
 */
export function parseBracketForm(pairs: Iterable<[string, string]>): Record<string, unknown> {
  const root: Record<string, unknown> = Object.create(null);
  for (const [rawKey, value] of pairs) {
    const head = rawKey.match(/^[^[\]]+/)?.[0];
    if (!head) continue;
    const path = [head, ...[...rawKey.slice(head.length).matchAll(/\[([^[\]]*)\]/g)].map((m) => m[1])];
    if (path.length > 8 || path.some((p) => FORBIDDEN_KEYS.has(p))) continue;
    let node: Record<string, unknown> = root;
    for (let i = 0; i < path.length - 1; i++) {
      const k = path[i] === "" ? String(Object.keys(node).length) : path[i];
      const next = node[k];
      if (typeof next !== "object" || next === null) node[k] = Object.create(null);
      node = node[k] as Record<string, unknown>;
    }
    const last = path[path.length - 1];
    node[last === "" ? String(Object.keys(node).length) : last] = value;
  }
  return listify(root) as Record<string, unknown>;
}
function listify(node: unknown): unknown {
  if (typeof node !== "object" || node === null) return node;
  const obj = node as Record<string, unknown>;
  const keys = Object.keys(obj);
  const isList = keys.length > 0 && keys.every((k, i) => k === String(i));
  if (isList) return keys.map((k) => listify(obj[k]));
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = listify(obj[k]);
  return out;
}

export type TcItem = { ref: string; name: string; amountCents: number | null };
export type TcEvent = {
  event: string; eventId: string; orderId: string; mode: "live" | "test"; secret: string;
  email: string; name: string; customerRef: string; currency: string; totalCents: number | null;
  items: TcItem[]; passthroughProductId: number | null;
};

const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const cents = (v: unknown) => { const n = Number(text(v)); return text(v) !== "" && Number.isFinite(n) ? Math.round(n) : null; };
const obj = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "object" && v !== null ? Object.values(v) : []);

/**
 * The fields the site needs from a ThriveCart notification, whatever shape they arrived in. Prices are
 * already in cents ("1499" for $14.99). What was bought comes from `purchase_map` (the codes) lined up
 * with `purchases` (the names); the amount per line is taken from the order's charges when a name matches.
 */
export function normalizeThrivecart(payload: Record<string, unknown>): TcEvent {
  const customer = obj(payload.customer); const order = obj(payload.order);
  const refs = list(payload.purchase_map).map(text).filter(Boolean);
  const flat = text(payload.purchase_map_flat).split(",").map((s) => s.trim()).filter(Boolean);
  const names = list(payload.purchases).map(text);
  const charges = list(order.charges).map(obj);
  const base = text(payload.base_product);
  const codes = (refs.length ? refs : flat.length ? flat : base ? [`product-${base}`] : []).map((r) => r.toLowerCase()).filter(isTcRef);
  const items: TcItem[] = codes.map((ref, i) => {
    const name = names[i] || ref;
    const charge = charges.find((c) => text(c.name) === name);
    return { ref, name, amountCents: charge ? cents(charge.amount) : null };
  });
  const first = text(customer.first_name) || text(customer.firstname); const last = text(customer.last_name) || text(customer.lastname);
  const passthrough = Number(text(obj(payload.passthrough).gid_product) || text(payload.gid_product));
  return {
    event: text(payload.event), eventId: text(payload.event_id), orderId: text(payload.order_id),
    mode: text(payload.mode).toLowerCase() === "test" ? "test" : "live", secret: text(payload.thrivecart_secret),
    email: text(customer.email).toLowerCase(), name: text(customer.name) || [first, last].filter(Boolean).join(" "),
    customerRef: text(payload.customer_id), currency: (text(payload.currency) || "USD").toUpperCase(), totalCents: cents(order.total),
    items, passthroughProductId: Number.isInteger(passthrough) && passthrough > 0 ? passthrough : null,
  };
}

// --- Catalog helpers -------------------------------------------------------------------

export type Searchable = { title: string; description?: string | null; longDescription?: string | null; category?: string | null; tag?: string | null };
/** Every word of the search must appear somewhere in the product's title, descriptions, category or tag. */
export function matchesSearch(p: Searchable, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [p.title, p.description, p.longDescription, p.category, p.tag].filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** "You may also like": the same category first, then featured products, then whatever is left; never the product itself. */
export function relatedProducts<T extends { id: number; category: string; featured: boolean }>(current: T, all: readonly T[], limit = 4): T[] {
  const others = all.filter((p) => p.id !== current.id);
  const rank = (p: T) => (p.category === current.category ? 0 : p.featured ? 1 : 2);
  return others.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).slice(0, limit).map((x) => x.p);
}

export type RatingSummary = { count: number; average: number };
export function summarizeRatings(ratings: readonly number[]): RatingSummary {
  const ok = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);
  return { count: ok.length, average: ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 10) / 10 : 0 };
}

export type ReviewInput = { rating: number; title: string; body: string; name: string };
/** A review needs 1–5 stars and something to say; lengths are capped so one review can't fill the page. */
export function cleanReview(input: { rating: unknown; title: unknown; body: unknown; name: unknown }): ReviewInput | { error: string } {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Choose a star rating from 1 to 5" };
  const body = String(input.body ?? "").trim().slice(0, 2000);
  if (body.length < 10) return { error: "Tell us a little more (at least 10 characters)" };
  return { rating, body, title: String(input.title ?? "").trim().slice(0, 120), name: String(input.name ?? "").trim().slice(0, 60) };
}
/** "Maria Thompson" → "Maria T." so a public review doesn't print a buyer's full name. */
export function publicReviewerName(name: string | null | undefined) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Verified buyer";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** Which files an order unlocks: the files of each product bought, plus the files of everything in a bundle. */
export function unlockedProductIds(boughtIds: readonly number[], bundles: ReadonlyMap<number, readonly number[]>): number[] {
  const out = new Set<number>();
  for (const id of boughtIds) { out.add(id); for (const inner of bundles.get(id) || []) out.add(inner); }
  return [...out];
}

export function downloadLimitReached(counts: Record<string, number> | null | undefined, fileId: number) {
  return (counts?.[String(fileId)] || 0) >= MAX_DOWNLOADS_PER_FILE;
}

export function fileSizeLabel(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
