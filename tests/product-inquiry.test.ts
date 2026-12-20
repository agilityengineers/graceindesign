import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PRODUCT_INQUIRY_DEFAULTS, DEFAULT_INQUIRY_CATEGORIES, PRODUCT_INQUIRY_KIND, LEAD_KIND_LABELS,
  activeCategories, pickCategories, cleanCategories, pickContactMethod, parseRef, formatRef, inquiryHref, videoAnchor,
  toPostInquiry, articleShowsInquiry, serviceShowsInquiry, parseCategoryList, cleanText,
} from "../src/lib/product-inquiry";
import { toEpisode, defaultEpisodes, defaultFeaturedEpisode } from "../src/lib/episodes";

test("the defaults carry GID's agreed wording and the ten categories in order", () => {
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.heading, "Inspired by what you see?");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.description, "Interested in learning more about the products and design solutions featured here? Let Grace In Design help you explore the possibilities.");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.button, "Request Product & Design Information");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.formHeading, "What would you like more information on?");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.submitLabel, "Connect with GID");
  assert.equal(DEFAULT_INQUIRY_CATEGORIES.length, 10);
  assert.equal(DEFAULT_INQUIRY_CATEGORIES[0], "Bathroom hardware and accessories");
  assert.equal(DEFAULT_INQUIRY_CATEGORIES[9], "Other products and design services");
  assert.deepEqual(activeCategories(PRODUCT_INQUIRY_DEFAULTS), DEFAULT_INQUIRY_CATEGORIES);
  // Decisions: email + Slack on, text off, visitor acknowledgement on.
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.emailTeam, true);
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.slackTeam, true);
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.smsTeam, false);
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.confirmVisitor, true);
  assert.equal(LEAD_KIND_LABELS[PRODUCT_INQUIRY_KIND], "Product & Design");
});

test("a visitor's ticks become offered categories only, once each, in the admin's order", () => {
  const offered = ["Lighting solutions", "Rugs and flooring", "Aging In Place solutions"];
  assert.deepEqual(pickCategories(["aging in place solutions", "Lighting solutions", "Lighting solutions"], offered), ["Lighting solutions", "Aging In Place solutions"]);
  assert.deepEqual(pickCategories(["Free money", 3, null], offered), []);
  assert.deepEqual(pickCategories("Lighting solutions", offered), []);
  // Hidden categories are not offered, so they can't be picked.
  assert.deepEqual(activeCategories({ categories: [{ label: "Shown", active: true }, { label: "Hidden", active: false }, { label: "  ", active: true }] }), ["Shown"]);
});

test("admin category lists are trimmed, de-duplicated and keep their shown/hidden state", () => {
  assert.deepEqual(cleanCategories([{ label: "  Lighting   solutions ", active: true }, { label: "lighting solutions", active: false }, { label: "", active: true }, { label: "Rugs", active: false }, "Plain string"]),
    [{ label: "Lighting solutions", active: true }, { label: "Rugs", active: false }, { label: "Plain string", active: true }]);
  assert.deepEqual(cleanCategories("not a list"), []);
  assert.equal(cleanCategories(Array.from({ length: 60 }, (_, i) => `Cat ${i}`)).length, 40);
});

test("contact preference must be one of the offered methods", () => {
  assert.equal(pickContactMethod("text message"), "Text message");
  assert.equal(pickContactMethod("Email"), "Email");
  assert.equal(pickContactMethod("carrier pigeon"), null);
  assert.equal(pickContactMethod(undefined), null);
});

test("CTA references round-trip and reject anything else", () => {
  for (const r of ["post:aging-in-place-bathroom-2", "video:12", "video:12:3", "block:7", "service:aging-in-place"]) assert.equal(formatRef(parseRef(r)!), r);
  assert.deepEqual(parseRef("video:12:0"), { type: "video", blockId: 12, index: 0 });
  assert.deepEqual(parseRef("video:12"), { type: "video", blockId: 12, index: null });
  for (const bad of ["", "post:", "post:Has-Caps", "post:../etc", "video:x", "video:1:2:3", "block:-1", "service:", "service:Residential", "page:home", "javascript:alert(1)", 42, null]) assert.equal(parseRef(bad), null, String(bad));
  assert.equal(inquiryHref({ type: "post", slug: "lighting-for-older-eyes" }), "/product-inquiry?ref=post%3Alighting-for-older-eyes");
  assert.equal(inquiryHref(null), "/product-inquiry");
  assert.equal(videoAnchor(12, null), "featured-episode");
  assert.equal(videoAnchor(12, 3), "episode-12-3");
});

test("articles: automatic for the chosen categories in any section, and every article can switch it on or off", () => {
  const on = { articlesOn: true, articleCategories: ["WELLness"] }, off = { articlesOn: false, articleCategories: ["WELLness"] };
  const wellness = { scope: "news", category: "WELLness", origin: "written" };
  assert.equal(articleShowsInquiry(wellness, on), true);
  assert.equal(articleShowsInquiry({ ...wellness, category: "wellness " }, on), true);
  assert.equal(articleShowsInquiry({ ...wellness, category: "Design" }, on), false);
  assert.equal(articleShowsInquiry({ ...wellness, origin: "rss" }, on), false); // imported reads aren't GID's showcases
  assert.equal(articleShowsInquiry(wellness, off), false);
  assert.equal(articleShowsInquiry({ ...wellness, inquiry: { show: "off" } }, on), false);
  assert.equal(articleShowsInquiry({ ...wellness, category: "Design", inquiry: { show: "on" } }, off), true);
  // Usable anywhere: the Caribbean Blog follows the same rules, and the automatic categories are the admin's choice.
  assert.equal(articleShowsInquiry({ ...wellness, scope: "caribbean", category: "Healthy Homes", inquiry: { show: "on" } }, on), true);
  assert.equal(articleShowsInquiry({ ...wellness, scope: "caribbean" }, on), true);
  assert.equal(articleShowsInquiry({ ...wellness, category: "Aging In Place" }, { articlesOn: true, articleCategories: ["WELLness", "aging in place"] }), true);
  assert.equal(articleShowsInquiry(wellness, { articlesOn: true, articleCategories: [] }), false);
});

test("service pages show the CTA only when switched on", () => {
  assert.equal(serviceShowsInquiry({}), false);
  assert.equal(serviceShowsInquiry({ inquiry: {} }), false);
  assert.equal(serviceShowsInquiry({ inquiry: { show: "auto" } }), false);
  assert.equal(serviceShowsInquiry({ inquiry: { show: "on" } }), true);
  assert.equal(serviceShowsInquiry({ inquiry: { show: "off" } }), false);
});

test("the automatic article categories are typed as a comma-separated list", () => {
  assert.deepEqual(parseCategoryList(" WELLness, Aging In Place ,wellness,, "), ["WELLness", "Aging In Place"]);
  assert.deepEqual(parseCategoryList("WELLness\nDesign"), ["WELLness", "Design"]);
  assert.deepEqual(parseCategoryList(""), []);
  assert.deepEqual(PRODUCT_INQUIRY_DEFAULTS.articleCategories, ["WELLness"]);
});

test("article CTA settings are cleaned", () => {
  assert.deepEqual(toPostInquiry(null), { show: "auto", heading: "", button: "", featuredManufacturer: "" });
  assert.deepEqual(toPostInquiry({ show: "sometimes", heading: "  Love this faucet? ", button: "Ask us", featuredManufacturer: " Moen " }), { show: "auto", heading: "Love this faucet?", button: "Ask us", featuredManufacturer: "Moen" });
  assert.equal(toPostInquiry({ heading: "x".repeat(500) }).heading?.length, 160);
});

test("Home Health Series episodes show the product link unless hidden, and carry a featured manufacturer", () => {
  assert.equal(defaultFeaturedEpisode().hideProductLink, false);
  assert.ok(defaultEpisodes().every((e) => e.hideProductLink === false && e.featuredManufacturer === ""));
  // Episodes saved before this feature have neither field: link shown, no manufacturer.
  const old = toEpisode({ title: "Night lighting", video: "/api/media/x.mp4" })!;
  assert.equal(old.hideProductLink, false);
  assert.equal(old.featuredManufacturer, "");
  const set = toEpisode({ title: "Grab bars", hideProductLink: true, featuredManufacturer: " Moen " })!;
  assert.equal(set.hideProductLink, true);
  assert.equal(set.featuredManufacturer, "Moen");
});

test("visitor text is trimmed and bounded", () => {
  assert.equal(cleanText("  Atlanta,\n  GA  ", 50), "Atlanta, GA");
  assert.equal(cleanText("line one\r\n\r\n\r\n\r\nline two", 100, true), "line one\n\nline two");
  assert.equal(cleanText("x".repeat(10), 4), "xxxx");
  assert.equal(cleanText(42, 10), "");
});
