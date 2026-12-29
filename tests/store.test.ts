/**
 * The shop's rules (src/lib/store.ts): reading ThriveCart's notifications, prices, search, related
 * products, reviews, and which files an order unlocks. Run: npm run test:store
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseBracketForm, normalizeThrivecart, parseTcRefs, isTcRef, checkoutLink, isCheckoutUrl, formatCents, parsePriceToCents, savingsLabel, matchesSearch, relatedProducts, summarizeRatings, cleanReview, publicReviewerName, unlockedProductIds, downloadLimitReached, MAX_DOWNLOADS_PER_FILE, productFileKey, fileSizeLabel } from "../src/lib/store";
import { classifyMediaKey, isPublicStorageKey } from "../src/lib/media-access";

/** A sale as ThriveCart posts it: form fields with PHP-style names (their "Webhook notifications" help article). */
const SALE = new URLSearchParams([
  ["event", "order.success"], ["event_id", "9001"], ["mode", "live"], ["thrivecart_account", "graceindesign"], ["thrivecart_secret", "S3CRETWORD"],
  ["base_product", "12"], ["order_id", "55501"], ["currency", "usd"], ["customer_id", "777"],
  ["customer[email]", "Maria@Example.com "], ["customer[first_name]", "Maria"], ["customer[last_name]", "Thompson"], ["customer[address][city]", "Atlanta"],
  ["order[total]", "2400"], ["order[processor]", "stripe"],
  ["order[charges][0][name]", "Bathroom Safety Checklist"], ["order[charges][0][amount]", "1500"],
  ["order[charges][1][name]", "Lighting Guide"], ["order[charges][1][amount]", "900"],
  ["purchases[0]", "Bathroom Safety Checklist"], ["purchases[1]", "Lighting Guide"],
  ["purchase_map[0]", "product-12"], ["purchase_map[1]", "bump-12"], ["purchase_map_flat", "product-12, bump-12"],
  ["passthrough[gid_product]", "41"],
]);

test("ThriveCart's form fields are rebuilt into nested objects and lists", () => {
  const p = parseBracketForm(SALE.entries());
  assert.equal((p.customer as any).address.city, "Atlanta");
  assert.deepEqual(p.purchase_map, ["product-12", "bump-12"]);
  assert.equal((p.order as any).charges[1].name, "Lighting Guide");
});

test("field names can't reach into object internals", () => {
  const p = parseBracketForm([["__proto__[polluted]", "yes"], ["a[constructor][prototype][x]", "1"], ["ok", "1"]]);
  assert.equal(({} as any).polluted, undefined);
  assert.deepEqual(Object.keys(p), ["ok"]);
});

test("a sale is read into the fields the shop needs", () => {
  const ev = normalizeThrivecart(parseBracketForm(SALE.entries()));
  assert.equal(ev.event, "order.success");
  assert.equal(ev.orderId, "55501");
  assert.equal(ev.email, "maria@example.com");
  assert.equal(ev.name, "Maria Thompson");
  assert.equal(ev.totalCents, 2400);
  assert.equal(ev.currency, "USD");
  assert.equal(ev.mode, "live");
  assert.equal(ev.secret, "S3CRETWORD");
  assert.equal(ev.passthroughProductId, 41);
  assert.deepEqual(ev.items, [{ ref: "product-12", name: "Bathroom Safety Checklist", amountCents: 1500 }, { ref: "bump-12", name: "Lighting Guide", amountCents: 900 }]);
});

test("a sale with no purchase map falls back to the flat list, then to the base product", () => {
  assert.deepEqual(normalizeThrivecart({ purchase_map_flat: "product-3, upsell-9", purchases: ["A", "B"] }).items.map((i) => i.ref), ["product-3", "upsell-9"]);
  assert.deepEqual(normalizeThrivecart({ base_product: "7" }).items, [{ ref: "product-7", name: "product-7", amountCents: null }]);
  assert.deepEqual(normalizeThrivecart({}).items, []);
});

test("test-mode sales are told apart from live ones", () => {
  assert.equal(normalizeThrivecart({ mode: "test" }).mode, "test");
  assert.equal(normalizeThrivecart({}).mode, "live");
});

test("the admin can type a ThriveCart product ID as a plain number or a code", () => {
  assert.deepEqual(parseTcRefs("12"), ["product-12"]);
  assert.deepEqual(parseTcRefs("12, upsell-3  BUMP-12 nonsense product-12"), ["product-12", "upsell-3", "bump-12"]);
  assert.deepEqual(parseTcRefs(""), []);
  assert.ok(isTcRef("downsell-5") && !isTcRef("product-") && !isTcRef("12"));
});

test("the buy link carries our product id and must be https", () => {
  assert.equal(checkoutLink("https://graceindesign.thrivecart.com/checklist/", 41), "https://graceindesign.thrivecart.com/checklist/?passthrough%5Bgid_product%5D=41");
  assert.ok(isCheckoutUrl("https://x.thrivecart.com/a/") && !isCheckoutUrl("http://x.thrivecart.com/a/") && !isCheckoutUrl("javascript:alert(1)") && !isCheckoutUrl(""));
});

test("prices", () => {
  assert.equal(formatCents(1250), "$12.50");
  assert.equal(formatCents(1200), "$12");
  assert.equal(formatCents(null), "");
  assert.equal(parsePriceToCents("$12.50"), 1250);
  assert.equal(parsePriceToCents("12"), 1200);
  assert.equal(parsePriceToCents("1,200.5"), 120050);
  assert.equal(parsePriceToCents("free"), null);
  assert.equal(parsePriceToCents("-3"), null);
  assert.equal(savingsLabel(1500, 2000), "Save 25%");
  assert.equal(savingsLabel(2000, 2000), "");
  assert.equal(savingsLabel(1500, null), "");
});

test("search needs every word, anywhere in the product", () => {
  const p = { title: "Bathroom Safety Checklist", description: "Room by room", category: "Guides & checklists", tag: "New" };
  assert.ok(matchesSearch(p, "bathroom checklist"));
  assert.ok(matchesSearch(p, "  GUIDES "));
  assert.ok(matchesSearch(p, ""));
  assert.ok(!matchesSearch(p, "bathroom kitchen"));
});

test("related products: same category first, then featured, never the product itself", () => {
  const all = [{ id: 1, category: "A", featured: false }, { id: 2, category: "B", featured: false }, { id: 3, category: "B", featured: true }, { id: 4, category: "A", featured: false }, { id: 5, category: "C", featured: true }];
  assert.deepEqual(relatedProducts(all[0], all, 3).map((p) => p.id), [4, 3, 5]);
  assert.deepEqual(relatedProducts(all[0], [all[0]]), []);
});

test("ratings average to one decimal and ignore junk", () => {
  assert.deepEqual(summarizeRatings([5, 4, 4, 9, NaN]), { count: 3, average: 4.3 });
  assert.deepEqual(summarizeRatings([]), { count: 0, average: 0 });
});

test("a review needs stars and something to say", () => {
  assert.deepEqual(cleanReview({ rating: "5", title: " Great ", body: "Clear and practical.", name: "Maria Thompson" }), { rating: 5, title: "Great", body: "Clear and practical.", name: "Maria Thompson" });
  assert.ok("error" in cleanReview({ rating: 6, title: "", body: "Clear and practical.", name: "" }));
  assert.ok("error" in cleanReview({ rating: 4.5, title: "", body: "Clear and practical.", name: "" }));
  assert.ok("error" in cleanReview({ rating: 4, title: "", body: "ok", name: "" }));
  assert.equal((cleanReview({ rating: 4, title: "", body: "x".repeat(5000), name: "" }) as any).body.length, 2000);
});

test("public reviews show a first name and an initial", () => {
  assert.equal(publicReviewerName("Maria Thompson"), "Maria T.");
  assert.equal(publicReviewerName("maria"), "maria");
  assert.equal(publicReviewerName("  "), "Verified buyer");
});

test("a bundle unlocks the files of everything inside it", () => {
  assert.deepEqual(unlockedProductIds([10, 3], new Map([[10, [3, 4, 5]]])).sort((a, b) => a - b), [3, 4, 5, 10]);
  assert.deepEqual(unlockedProductIds([], new Map()), []);
});

test("downloads stop at the per-file limit", () => {
  assert.ok(!downloadLimitReached({}, 7));
  assert.ok(!downloadLimitReached({ "7": MAX_DOWNLOADS_PER_FILE - 1 }, 7));
  assert.ok(downloadLimitReached({ "7": MAX_DOWNLOADS_PER_FILE }, 7));
});

test("paid files live where the media route never serves them and the public bucket never holds them", () => {
  const key = productFileKey(41, "1790000000000-checklist.pdf");
  assert.equal(key, "store/files/41/1790000000000-checklist.pdf");
  assert.equal(classifyMediaKey(key).kind, "store");
  assert.ok(!isPublicStorageKey(key));
  assert.ok(!isPublicStorageKey("leads/9/proposal.pdf") && !isPublicStorageKey("projects/GID-1/plan.pdf") && !isPublicStorageKey("uploads-tmp/1/x/0") && !isPublicStorageKey("store/../library/x.png"));
  assert.ok(isPublicStorageKey("library/1790000000000-hero.jpg") && isPublicStorageKey("products/photo.webp"));
});

test("file sizes read naturally", () => {
  assert.equal(fileSizeLabel(500), "1 KB");
  assert.equal(fileSizeLabel(2.5 * 1024 * 1024), "2.5 MB");
  assert.equal(fileSizeLabel(48 * 1024 * 1024), "48 MB");
});
