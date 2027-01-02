/** Etsy → our own shop: card links, the header button, menu wording, retired Etsy products and the rules of `npm run content:shop`. Run: npm run test:shop-links */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ctaText, headerButton, resolveLinkHref, secondaryLink } from "../src/lib/cta-href";
import { NAV_LABEL_DEFAULTS, NAV_LABEL_FIELDS, SHOP_PAGE_DEFAULTS, cleanText, labelMax, navLabels, pageSourceLabel, shopPageText } from "../src/lib/site-labels";
import { RETAILER_KEYS, asRetailer, isRetailer, isRetiredListing } from "../src/lib/retailers";
import { PRODUCTS } from "../src/lib/seed-data/products";
import { PAGE_LABELS } from "../src/lib/seed-data/form";
import { etsyMentions, isEtsyShopUrl, moveBlock, moveShopLinks, VIDEO_SERIES_PATH } from "../src/lib/etsy-move";

const pair = { secondaryCta: "Watch the video series", secondaryHref: VIDEO_SERIES_PATH, showSecondary: true };

test("a card's second link shows only when it is on and complete", () => {
  assert.deepEqual(secondaryLink(pair), { label: "Watch the video series", target: { kind: "internal", href: VIDEO_SERIES_PATH } });
  assert.equal(secondaryLink({}), null); // cards saved before the fields existed
  assert.equal(secondaryLink({ ...pair, showSecondary: false }), null);
  assert.equal(secondaryLink({ ...pair, secondaryCta: "  " }), null);
  assert.equal(secondaryLink({ ...pair, secondaryHref: "" }), null);
  assert.equal(secondaryLink({ ...pair, secondaryHref: "javascript:alert(1)" }), null);
});
test("card links: /contact is a page, websites open in a new tab", () => {
  assert.deepEqual(resolveLinkHref("/contact?from=hhr"), { kind: "internal", href: "/contact?from=hhr" });
  assert.deepEqual(resolveLinkHref("example.com/x"), { kind: "external", href: "https://example.com/x", newTab: true });
  assert.equal(resolveLinkHref(undefined), null);
});
test("an arrow typed at the end of a label is not doubled", () => {
  for (const v of ["Shop the collection →", "Shop the collection ->", " Shop the collection  → "]) assert.equal(ctaText(v), "Shop the collection");
  assert.equal(ctaText("A → B"), "A → B");
  assert.equal(ctaText(undefined), "");
});
test("the header button: off by default, hidden while incomplete, /contact opens the consultation form", () => {
  const on = { buttonLabel: "SHOP THE HEALTHY HOME SERIES →", buttonHref: "/shop", showButton: true };
  assert.deepEqual(headerButton(on), { label: "SHOP THE HEALTHY HOME SERIES", target: { kind: "internal", href: "/shop" } });
  assert.equal(headerButton({ title: "Any other page" }), null);
  assert.equal(headerButton({ ...on, showButton: false }), null);
  assert.equal(headerButton({ ...on, buttonHref: " " }), null);
  assert.equal(headerButton({ ...on, buttonLabel: "" }), null);
  assert.deepEqual(headerButton({ ...on, buttonHref: "/contact" })?.target, { kind: "consult" });
});

test("blank or missing menu wording falls back; typed wording is kept", () => {
  assert.deepEqual(navLabels(undefined), NAV_LABEL_DEFAULTS);
  const n = navLabels({ homeHealth: " Healthy Home Series ", shop: "  ", news: 7, hacked: "x" });
  assert.equal(n.homeHealth, "Healthy Home Series");
  assert.equal(n.shop, "Shop");
  assert.equal(n.news, "News & Insights");
  assert.ok(!("hacked" in n));
  assert.equal(shopPageText({ title: "Our shop", intro: "" }).title, "Our shop");
  assert.equal(shopPageText({ title: "Our shop", intro: "" }).intro, SHOP_PAGE_DEFAULTS.intro);
});
test("every label can be edited, and is tidied when saved", () => {
  const keys = NAV_LABEL_FIELDS.flatMap((g) => g.fields.map((f) => f.key));
  assert.deepEqual([...keys].sort(), Object.keys(NAV_LABEL_DEFAULTS).sort());
  for (const [k, v] of Object.entries(NAV_LABEL_DEFAULTS)) assert.ok(v.length <= labelMax(k as keyof typeof NAV_LABEL_DEFAULTS), k);
  const saved = cleanText(NAV_LABEL_DEFAULTS, (k) => (k === "shop" ? "  The \n shop " : k === "news" ? "x".repeat(99) : ""), (k) => labelMax(k as keyof typeof NAV_LABEL_DEFAULTS));
  assert.equal(saved.shop, "The shop"); assert.equal(saved.news.length, 30); assert.equal(saved.home, "");
});
test("the source on new leads from the video page follows the menu wording", () => {
  assert.equal(pageSourceLabel("home-health", PAGE_LABELS, NAV_LABEL_DEFAULTS), PAGE_LABELS["home-health"]); // unchanged until it is renamed
  assert.equal(pageSourceLabel("home-health", PAGE_LABELS, navLabels({ homeHealth: "Healthy Home Series" })), "Healthy Home Series page");
  assert.equal(pageSourceLabel("about", PAGE_LABELS, NAV_LABEL_DEFAULTS), "About page");
  assert.equal(pageSourceLabel("nope", PAGE_LABELS, NAV_LABEL_DEFAULTS), "Website");
});

test("Etsy is retired: old records are recognised, nothing new can use it, Amazon is untouched", () => {
  assert.ok(!RETAILER_KEYS.includes("etsy")); assert.equal(isRetailer("etsy"), false);
  assert.equal(asRetailer("etsy"), "etsy"); // an old record keeps its store when its card is saved
  assert.equal(isRetiredListing({ retailer: "etsy", url: "https://www.etsy.com/listing/1" }), true);
  assert.equal(isRetiredListing({ retailer: "other", url: "https://www.etsy.com/listing/1" }), true); // re-labelling the store doesn't bring the link back
  assert.equal(isRetiredListing({ retailer: "amazon", url: "https://www.amazon.com/dp/B0CXYZ1234" }), false);
  assert.equal(isRetiredListing({ retailer: "own", url: "/shop/checklist" }), false);
  assert.ok(PRODUCTS.every((p) => !isRetiredListing({ retailer: "other", url: p.url })));
});

test("shop-front links are told apart from single listings", () => {
  for (const v of ["https://www.etsy.com/shop/GraceInDesignStore", "etsy.com/shop/GraceInDesign?ref=x", "https://www.etsy.com/uk/shop/GraceInDesign", "https://graceindesign.etsy.com", "https://graceindesign.etsy.com/?section_id=1"]) assert.equal(isEtsyShopUrl(v), true, v);
  for (const v of ["https://www.etsy.com/listing/4548113647/x", "https://graceindesign.etsy.com/listing/12/x", "https://www.etsy.com", "our Etsy shop", "https://notetsy.com/shop/x", "https://www.etsy.com/shop/KingstonCraftsCo", "https://kingstoncrafts.etsy.com", "https://help.etsy.com/hc/en-us/articles/1", "https://i.etsy.com/x.jpg", "https://graceindesign.etsy.com/en-ca/listing/12/x", "https://www.etsy.com/shop/GraceInDesign and more", "https://example.com/?u=https://www.etsy.com/shop/x", "", null]) assert.equal(isEtsyShopUrl(v), false, String(v));
});
test("links move; visible wording does not", () => {
  const html = `<p>Visit our <a class="x" href="https://www.etsy.com/shop/GraceInDesign">Etsy shop</a> or <a href='https://www.etsy.com/listing/1/a'>this one</a>.</p>`;
  assert.equal(moveShopLinks(html), `<p>Visit our <a class="x" href="/shop">Etsy shop</a> or <a href='https://www.etsy.com/listing/1/a'>this one</a>.</p>`);
  assert.deepEqual(moveShopLinks({ a: ["https://etsy.com/shop/graceindesign", "Our Etsy shop"], n: 1, b: null }), { a: ["/shop", "Our Etsy shop"], n: 1, b: null });
});
test("the series card and the video page get their links once, and an admin's later edits are left alone", () => {
  const cards = [{ title: "AIP Products", href: "/a", cta: "Browse" }, { title: "GID Healthy Home Series", body: "In our Etsy shop.", cta: "Explore the collection", href: "https://www.etsy.com/shop/GraceInDesignStore", img: "media://x" }];
  const once = moveBlock("hhr", "hhr_cards", { cards });
  assert.deepEqual(once.content, { cards: [cards[0], { ...cards[1], cta: "Shop the collection", href: "/shop", ...pair }] });
  assert.equal(once.notes.length, 1);
  assert.deepEqual(moveBlock("hhr", "hhr_cards", once.content), { content: once.content, notes: [] });
  const edited = { cards: [{ ...cards[1], cta: "Buy the guides", href: "/shop", ...pair, showSecondary: false }] };
  assert.deepEqual(moveBlock("hhr", "hhr_cards", edited), { content: edited, notes: [] });

  const head = moveBlock("home-health", "page_header", { title: "Short episodes" });
  assert.deepEqual(head.content, { title: "Short episodes", buttonLabel: "SHOP THE HEALTHY HOME SERIES", buttonHref: "/shop", showButton: true });
  const off = { ...(head.content as object), showButton: false };
  assert.deepEqual(moveBlock("home-health", "page_header", off), { content: off, notes: [] });
  assert.deepEqual(moveBlock("about", "page_header", { title: "About" }), { content: { title: "About" }, notes: [] });
});
test("only the series card is set up; other cards just lose their Etsy address", () => {
  const cards = [{ title: "AIP Products", cta: "Browse products", href: "https://www.etsy.com/shop/GraceInDesign" }, { title: "Home Health Series", cta: "Start the series", href: VIDEO_SERIES_PATH }, { title: "GID Healthy Home Series", cta: "Explore", href: "https://www.etsy.com/shop/GraceInDesignStore" }];
  const r = moveBlock("hhr", "hhr_cards", { cards });
  assert.deepEqual(r.content, { cards: [{ ...cards[0], href: "/shop" }, cards[1], { ...cards[2], cta: "Shop the collection", href: "/shop", ...pair }] });
  assert.match(r.notes.join(), /etsy\.com\/shop\/GraceInDesign → \/shop/); // the old address is on record
});
test("links an admin cleared stay cleared; a card merely opened in the editor first is still set up", () => {
  const cleared = { cards: [{ title: "GID Healthy Home Series", cta: "Buy guides", href: "/shop/bundle", secondaryCta: "", secondaryHref: "", showSecondary: false }] };
  assert.deepEqual(moveBlock("hhr", "hhr_cards", cleared), { content: cleared, notes: [] });
  const header = { title: "x", buttonLabel: "", buttonHref: "", showButton: false };
  assert.deepEqual(moveBlock("home-health", "page_header", header), { content: header, notes: [] });
  const opened = { cards: [{ ...cleared.cards[0], href: "https://www.etsy.com/shop/GraceInDesignStore" }] };
  assert.equal((moveBlock("hhr", "hhr_cards", opened).content as typeof opened).cards[0].showSecondary, true);
});
test("leftover wording is reported in readable form", () => {
  assert.deepEqual(etsyMentions({ body: "<p>Sold in our <b>Etsy</b> shop.</p>", n: 3, list: ["x", "Etsy shop"] }), ["Sold in our Etsy shop.", "Etsy shop"]);
  assert.match(etsyMentions(`<a href="https://www.etsy.com/listing/1">Guide</a>`)[0], /etsy\.com\/listing\/1/);
  assert.deepEqual(etsyMentions("nothing here"), []);
});
