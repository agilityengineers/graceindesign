import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PRODUCT_INQUIRY_DEFAULTS, DEFAULT_INQUIRY_CATEGORIES, PRODUCT_INQUIRY_KIND, LEAD_KIND_LABELS,
  activeCategories, pickCategories, cleanCategories, pickContactMethod, parseRef, formatRef, inquiryHref, videoAnchor,
  toPostInquiry, articleShowsInquiry, serviceShowsInquiry, parseCategoryList, cleanText,
  videoCta, withVideoUtm, toVideoCtaDestination, episodeLabel, SOURCE_ANSWER_KEYS, VIDEO_CTA_DESTINATIONS,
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

// ---- The configurable CTA beside each Home Health Series video ----------------------------------------------------

const S = { videoLinksOn: true, videoLink: "Request Product Information", videoConsultLink: "Consult With GID" };
const EP = { num: "08", title: "The bathroom: five changes", hideProductLink: false, ctaText: "", ctaDestination: "", ctaLink: "" };
const FEATURED = { type: "video" as const, blockId: 12, index: null };
const CARD = { type: "video" as const, blockId: 14, index: 2 };

test("video CTA defaults: product information form, site-wide wording, carrying the video's reference", () => {
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.videoLink, "Request Product Information");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.videoConsultLink, "Consult With GID");
  assert.equal(PRODUCT_INQUIRY_DEFAULTS.videoLinksOn, true);
  assert.deepEqual(videoCta(EP, S, FEATURED), { kind: "inquiry", label: "Request Product Information", href: "/product-inquiry?ref=video%3A12" });
  assert.deepEqual(videoCta(EP, S, CARD), { kind: "inquiry", label: "Request Product Information", href: "/product-inquiry?ref=video%3A14%3A2" });
  // Blank site-wide wording falls back to the built-in default rather than an empty button.
  assert.equal(videoCta(EP, { ...S, videoLink: "  " }, FEATURED)?.label, "Request Product Information");
});

test("video CTA visibility: the site-wide switch and each video's own Hide", () => {
  assert.equal(videoCta({ ...EP, hideProductLink: true }, S, FEATURED), null);
  assert.equal(videoCta(EP, { ...S, videoLinksOn: false }, FEATURED), null);
  assert.equal(videoCta({ ...EP, ctaDestination: "consultation" }, { ...S, videoLinksOn: false }, FEATURED), null);
});

test("video CTA text is set per video, trimmed and bounded", () => {
  assert.equal(videoCta({ ...EP, ctaText: "  Ask about   these grab bars " }, S, FEATURED)?.label, "Ask about these grab bars");
  assert.equal(videoCta({ ...EP, ctaText: "x".repeat(200) }, S, FEATURED)?.label.length, 80);
});

test("video CTA can open the GID consultation form, still carrying the video's reference", () => {
  assert.deepEqual(videoCta({ ...EP, ctaDestination: "consultation" }, S, CARD), { kind: "consultation", label: "Consult With GID", ref: "video:14:2" });
  assert.equal(videoCta({ ...EP, ctaDestination: "consultation", ctaText: "Book a design consult" }, S, CARD)?.label, "Book a design consult");
  // A link to /contact means the consultation form, like every other GID CTA.
  assert.equal(videoCta({ ...EP, ctaDestination: "link", ctaLink: "/contact" }, S, CARD)?.kind, "consultation");
  assert.equal(videoCta({ ...EP, ctaDestination: "link", ctaLink: "/contactless-tips", ctaText: "Tips" }, S, CARD)?.kind, "link");
});

test("video CTA can link to a site page (same tab) or another website (new tab, tagged with the episode)", () => {
  assert.deepEqual(videoCta({ ...EP, ctaDestination: "link", ctaLink: "/services/aging-in-place", ctaText: "Our Aging In Place service" }, S, FEATURED),
    { kind: "link", label: "Our Aging In Place service", href: "/services/aging-in-place", external: false, newTab: false });
  assert.deepEqual(videoCta({ ...EP, ctaDestination: "link", ctaLink: "https://www.moen.com/grab-bars?color=bronze" }, S, FEATURED),
    { kind: "link", label: "Learn more", href: "https://www.moen.com/grab-bars?color=bronze&utm_source=graceindesign&utm_medium=video&utm_campaign=home-health-series&utm_content=episode-08", external: true, newTab: true });
  // A bare domain is treated as https, as in the Call to Action block.
  assert.equal(videoCta({ ...EP, ctaDestination: "link", ctaLink: "moen.com/grab-bars" }, S, FEATURED)?.kind, "link");
  // mailto/tel open in place and are never tagged.
  assert.deepEqual(videoCta({ ...EP, ctaDestination: "link", ctaLink: "mailto:info@example.com", ctaText: "Email us" }, S, FEATURED),
    { kind: "link", label: "Email us", href: "mailto:info@example.com", external: true, newTab: false });
});

test("a link destination with no usable link falls back to the product information form", () => {
  for (const ctaLink of ["", "   ", "javascript:alert(1)", "not a link"]) {
    assert.deepEqual(videoCta({ ...EP, ctaDestination: "link", ctaLink }, S, FEATURED), { kind: "inquiry", label: "Request Product Information", href: "/product-inquiry?ref=video%3A12" }, ctaLink);
  }
  // A pasted link to the product form itself becomes the tracked version.
  assert.equal(videoCta({ ...EP, ctaDestination: "link", ctaLink: "/product-inquiry" }, S, FEATURED)?.kind, "inquiry");
  assert.deepEqual(videoCta({ ...EP, ctaDestination: "link", ctaLink: "/product-inquiry?x=1", ctaText: "Ask" }, S, CARD), { kind: "inquiry", label: "Ask", href: "/product-inquiry?ref=video%3A14%3A2" });
});

test("utm tags name the episode, and never overwrite the admin's own tracking", () => {
  assert.equal(withVideoUtm("https://example.com/p", { num: "", title: "Light that helps you sleep!" }), "https://example.com/p?utm_source=graceindesign&utm_medium=video&utm_campaign=home-health-series&utm_content=light-that-helps-you-sleep");
  assert.equal(withVideoUtm("https://example.com/p?utm_source=partner", { num: "4", title: "x" }), "https://example.com/p?utm_source=partner");
  assert.equal(withVideoUtm("https://example.com/p#specs", { num: "4", title: "x" }), "https://example.com/p?utm_source=graceindesign&utm_medium=video&utm_campaign=home-health-series&utm_content=episode-4#specs");
  assert.equal(withVideoUtm("not a url", { num: "4", title: "x" }), "not a url");
});

test("CTA destinations: the admin's three choices, and anything else means the product form", () => {
  assert.deepEqual(VIDEO_CTA_DESTINATIONS.map((d) => d.value), ["inquiry", "consultation", "link"]);
  for (const v of ["", undefined, null, "Consultation", "elsewhere", 3]) assert.equal(toVideoCtaDestination(v), "inquiry", String(v));
  assert.equal(toVideoCtaDestination("consultation"), "consultation");
  assert.equal(toVideoCtaDestination("link"), "link");
});

test("episodes carry their CTA settings; episodes saved before them get the defaults", () => {
  const old = toEpisode({ title: "Night lighting", video: "/api/media/x.mp4", hideProductLink: false, featuredManufacturer: "" })!;
  assert.deepEqual([old.ctaText, old.ctaDestination, old.ctaLink], ["", "inquiry", ""]);
  const set = toEpisode({ title: "Grab bars", num: "08", ctaText: " Consult With GID ", ctaDestination: "consultation", ctaLink: " https://x.com ", featuredManufacturer: "Moen" })!;
  assert.deepEqual([set.ctaText, set.ctaDestination, set.ctaLink, set.featuredManufacturer], ["Consult With GID", "consultation", "https://x.com", "Moen"]);
  assert.equal(toEpisode({ title: "x", ctaDestination: "somewhere" })!.ctaDestination, "inquiry");
  // Starter episodes have every CTA field, so the block editor shows them the first time it opens.
  for (const e of [defaultFeaturedEpisode(), ...defaultEpisodes()]) assert.deepEqual([e.hideProductLink, e.ctaText, e.ctaDestination, e.ctaLink], [false, "", "", ""]);
});

test("episode numbers read naturally, and source details are server-only answer keys", () => {
  assert.equal(episodeLabel("08"), "Episode 08");
  assert.equal(episodeLabel(" 4 "), "Episode 4");
  assert.equal(episodeLabel("Ep. 4"), "Ep. 4");
  assert.equal(episodeLabel(""), "");
  assert.deepEqual(SOURCE_ANSWER_KEYS, ["ref", "episode", "source_url"]);
});
