// The links and wording that replaced Etsy, edited the way an admin does it, against a running dev server:
//   a resource card's second link and the page header button (edit → preview → publish → hide), the menu & footer labels, the Shop page
//   wording, retired Etsy products, and the renamed scheduled job.
// Needs the dev server on :5000 and DATABASE_URL (or .env). Use a development database: it edits Healthy Home Resources, the video page
// and Site settings, and puts the saved rows back when it finishes.
//   npm run dev      (one terminal)
//   npm run test:shop-links-admin
import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";

const base = process.env.SHOT_BASE || "http://127.0.0.1:5000";
const dbUrl = process.env.DATABASE_URL || fs.readFileSync(".env", "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1]?.replace(/^"|"$/g, "");
const pool = new pg.Pool({ connectionString: dbUrl });
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
const shots = process.env.SHOT_OUT; if (shots) fs.mkdirSync(shots, { recursive: true });
let passed = 0;
function ok(cond, label) { if (!cond) throw new Error(`FAILED: ${label}`); passed++; console.log(`  ✓ ${label}`); }
const HHR = "/healthy-home-resources", SERIES = "/healthy-home-resources/home-health-series";

const before = {
  blocks: await q(`select b.id, b.content, b.draft_content from page_blocks b join pages p on p.id = b.page_id where p.key in ('hhr','home-health')`),
  pages: await q(`select id, has_draft, published_at, updated_at from pages where key in ('hhr','home-health')`),
  settings: await q(`select key, value from site_settings where key in ('nav_labels','shop_page')`),
  old: await q(`select id, is_active, retailer, etsy_url, title, updated_at from products where retailer = 'etsy'`),
};
const blockId = async (key, type) => (await q(`select b.id from page_blocks b join pages p on p.id = b.page_id where p.key = $1 and b.type = $2 order by b.sort limit 1`, [key, type]))[0].id;
const cardsBlock = await blockId("hhr", "hhr_cards"), headerBlock = await blockId("home-health", "page_header");
const listing = `https://www.etsy.com/listing/9${Date.now()}/smoke`;
let oldId = 0;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage(); page.setDefaultTimeout(15000); // the signed-in admin
const visitor = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); // someone who isn't signed in
const errors = []; for (const p of [page, visitor]) p.on("pageerror", (e) => errors.push(`[${p.url()}] ${e.message}`));
const go = (p, url) => p.goto(base + url, { waitUntil: "networkidle" });
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const submit = (loc) => Promise.all([page.waitForURL(/[?&](ok|err)=/), loc.click()]);
const publish = async (key) => { await go(page, `/admin/content?page=${key}`); await submit(page.locator('button:text-is("Publish")')); };
const editor = (key, id) => go(page, `/admin/content?page=${key}&block=${id}`);
const saveDraft = () => submit(page.locator('button:text-is("Save draft")'));

try {
  for (const u of ["/shop", SERIES, "/about", "/admin", "/admin/content", "/admin/content/settings", "/admin/products"]) await fetch(base + u); // a dev server compiles a page on its first visit; do that up front
  const email = process.env.SMOKE_LOGIN || "info@graceindesign.net";
  const token = crypto.randomBytes(32).toString("base64url");
  await q(`insert into magic_link_tokens (email, token_hash, redirect_to, expires_at) values ($1, $2, '/admin', now() + interval '10 minutes')`, [email, crypto.createHash("sha256").update(token).digest("hex")]);
  await page.goto(`${base}/auth/verify#token=${encodeURIComponent(token)}`, { waitUntil: "networkidle" });
  await page.waitForURL((u) => u.pathname === "/admin", { timeout: 30000 });

  console.log("Resource cards");
  await q(`update page_blocks set draft_content = null where id = $1`, [cardsBlock]);
  // Start from cards saved before the new fields existed: a plain single-link row.
  await q(`update page_blocks set content = jsonb_set(content, '{cards}', (select jsonb_agg(c - 'secondaryCta' - 'secondaryHref' - 'showSecondary' order by o) from jsonb_array_elements(content->'cards') with ordinality t(c, o))) where id = $1`, [cardsBlock]);
  const title = (await q(`select content->'cards'->2->>'title' t from page_blocks where id = $1`, [cardsBlock]))[0].t;
  const card = (p) => p.locator(".res-card", { hasText: title });
  await go(visitor, HHR);
  ok(await visitor.locator("a.res-card").count() === 4, "without a second link, all four cards are one link each, as before");
  await editor("hhr", cardsBlock);
  const third = page.locator('div:has(> div > span:text-is("Cards 3"))');
  ok(await third.getByLabel("Secondary CTA label").count() === 1 && await third.getByLabel("Show secondary CTA").count() === 1, "cards saved earlier show the new fields in the editor");
  ok(await page.getByLabel("Show secondary CTA").count() === 4, "…on all four cards");
  await third.getByLabel("Primary CTA label").fill("Shop the collection →"); await third.getByLabel("Primary CTA destination").fill("/shop");
  await third.getByLabel("Secondary CTA label").fill("Watch the video series"); await third.getByLabel("Secondary CTA destination").fill(SERIES); await third.getByLabel("Show secondary CTA").check();
  await shot(page, "admin-cards");
  await saveDraft();
  await go(visitor, HHR); ok(await visitor.locator("a.res-card").count() === 4, "a saved draft isn't public yet");
  await go(page, `${HHR}?preview=1`); ok(await card(page).locator("a").count() === 2, "the preview shows both links");
  await publish("hhr"); await go(visitor, HHR);
  const links = await card(visitor).locator("a").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href")]));
  ok(JSON.stringify(links) === JSON.stringify([["Shop the collection →", "/shop"], ["Watch the video series →", SERIES]]), "published: two links, right wording (one arrow) and right destinations");
  ok(await visitor.locator("a.res-card").count() === 3 && await card(visitor).evaluate((e) => e.tagName) === "DIV", "only that card stops being one big link");
  await card(visitor).locator("h2").click(); await visitor.waitForTimeout(300); ok(new URL(visitor.url()).pathname === HHR, "clicking the card's text goes nowhere");
  await card(visitor).getByText("Shop the collection").click(); await visitor.waitForURL(/\/shop$/); ok(await visitor.locator("h1").count() === 1, "the first link opens the shop");
  await go(visitor, HHR); await card(visitor).getByText("Watch the video series").click(); await visitor.waitForURL(new RegExp(`${SERIES}$`)); ok(true, "the second link opens the video series");
  await editor("hhr", cardsBlock); await third.getByLabel("Show secondary CTA").uncheck(); await saveDraft(); await publish("hhr"); await go(visitor, HHR);
  ok(await visitor.locator("a.res-card").count() === 4, "switched off, the card is a single link again");
  await editor("hhr", cardsBlock); ok(await third.getByLabel("Secondary CTA label").inputValue() === "Watch the video series", "…and its wording is kept for next time");

  console.log("Page header button");
  await q(`update page_blocks set draft_content = null, content = content - 'buttonLabel' - 'buttonHref' - 'showButton' where id = $1`, [headerBlock]);
  const button = (p) => p.locator("section:has(h1) a.btn, section:has(h1) button.btn");
  await go(visitor, SERIES); ok(await button(visitor).count() === 0, "no button until one is set up");
  await editor("home-health", headerBlock);
  await page.getByLabel("Button label").fill("SHOP THE HEALTHY HOME SERIES →"); await page.getByLabel("Button destination").fill("/shop"); await page.getByLabel("Show button").check(); await shot(page, "admin-header"); await saveDraft();
  await go(page, `${SERIES}?preview=1`); ok(await button(page).count() === 1, "the preview shows the button");
  await go(visitor, SERIES); ok(await button(visitor).count() === 0, "…but visitors don't see it yet");
  await publish("home-health"); await go(visitor, SERIES);
  ok((await button(visitor).textContent()).trim() === "SHOP THE HEALTHY HOME SERIES" && await button(visitor).getAttribute("href") === "/shop", "published: the button shows and goes to the shop");
  await editor("home-health", headerBlock); await page.getByLabel("Button label").fill("Browse the guides"); await page.getByLabel("Button destination").fill("/contact"); await saveDraft(); await publish("home-health"); await go(visitor, SERIES);
  ok((await button(visitor).textContent()).trim() === "Browse the guides" && await button(visitor).evaluate((e) => e.tagName) === "BUTTON", "a new label and /contact (the consultation form) both work");
  await editor("home-health", headerBlock); await page.getByLabel("Show button").uncheck(); await saveDraft(); await publish("home-health"); await go(visitor, SERIES);
  ok(await button(visitor).count() === 0, "switched off, the button is gone");

  console.log("Menu, footer and Shop page wording");
  await q(`delete from site_settings where key in ('nav_labels','shop_page')`);
  await go(visitor, "/about");
  const menu = visitor.locator(".site-nav"), footer = visitor.locator("footer");
  ok(await menu.locator('> a[href="/shop"]').count() === 1 && await footer.locator('a[href="/shop"]').count() === 1, "Shop is in the menu and the footer");
  ok(!/etsy/i.test(await visitor.content()), "the page doesn't mention Etsy");
  await go(page, "/admin/content/settings"); const labels = page.locator('form:has(button:text-is("Save labels"))'), shopForm = page.locator('form:has(button:text-is("Save shop page"))');
  ok(await page.locator('text=/etsy/i').count() === 0, "Site settings has no Etsy entry");
  await shot(page, "admin-settings");
  await labels.locator('[name="homeHealth"]').fill("Healthy Home Series"); await labels.locator('[name="shop"]').fill("GID Shop"); await submit(labels.locator("button"));
  await go(visitor, "/about");
  ok(await menu.getByText("Healthy Home Series", { exact: true }).count() === 1 && await footer.getByText("Healthy Home Series", { exact: true }).count() === 1 && await visitor.getByText("Home Health Series").count() === 0, "the renamed series shows in the menu and footer");
  ok(await menu.getByText("GID Shop", { exact: true }).count() === 1, "…and so does a renamed Shop");
  await go(page, "/admin/content/settings"); await labels.locator('[name="shop"]').fill(""); await submit(labels.locator("button"));
  await go(visitor, "/about"); ok(await menu.getByText("Shop", { exact: true }).count() === 1, "a cleared label goes back to the standard wording");
  await go(page, "/admin/content/settings"); await shopForm.locator('[name="title"]').fill("Guides for home"); await shopForm.locator('[name="emptyMessage"]').fill("Opening soon."); await shopForm.locator('[name="seoTitle"]').fill("Guides to download"); await submit(shopForm.locator("button"));
  await go(visitor, "/shop"); ok(await visitor.locator("h1").textContent() === "Guides for home" && /Guides to download/.test(await visitor.title()), "the Shop page heading and search title follow Site settings");
  const stocked = (await q(`select count(*)::int n from products where retailer = 'own' and is_active and slug is not null`))[0].n > 0;
  ok(stocked || await visitor.getByText("Opening soon.").count() === 1, "…and so does the message while it has no products");
  await visitor.setViewportSize({ width: 390, height: 800 }); await go(visitor, "/shop"); await visitor.locator(".nav-burger").click();
  ok(await visitor.locator('#mobile-nav a[href="/shop"]').isVisible(), "Shop is in the phone menu"); await visitor.setViewportSize({ width: 1440, height: 900 });

  console.log("Retired Etsy products");
  // Shown, featured and on both shelves: the worst case for an old listing.
  oldId = (await q(`insert into products (etsy_url, retailer, title, category, is_active, featured, shelves, sort) values ($1, 'etsy', 'Smoke old listing', 'Guides & checklists', true, true, $2, 999) returning id`, [listing, ["aip", "wellness"]]))[0].id;
  for (const u of ["/", HHR, "/healthy-home-resources/aip-products"]) { await go(visitor, u); ok(!(await visitor.content()).includes("Smoke old listing"), `an old listing never shows on ${u}`); }
  await go(page, "/admin/products");
  ok(await page.getByText("kept for your records, never shown to visitors").count() >= 1, "the admin labels it as kept for the records");
  const form = page.locator(`form:has(input[name="productId"][value="${oldId}"]):has(input[value="update"])`);
  ok(await form.locator('select[name="retailer"]').inputValue() === "etsy", "its card still names its old store");
  ok(await page.locator('form:has(button:text("Fetch & add")) option[value="etsy"]').count() === 0, "…which a new product can't choose");
  await form.locator('[name="category"]').fill("Smoke category"); await submit(form.locator('button:text-is("Save")'));
  const saved = (await q(`select retailer, etsy_url, category from products where id = $1`, [oldId]))[0];
  ok(saved.retailer === "etsy" && saved.etsy_url === listing && saved.category === "Smoke category", "saving its card keeps its store and link");
  await go(page, "/admin/products"); const add = page.locator('form:has(button:text("Fetch & add"))'); await add.locator('[name="url"]').fill("https://www.etsy.com/listing/1/x"); await submit(add.locator("button"));
  ok(/Sell(%20|\+)a(%20|\+)product(%20|\+)here/.test(page.url()) && (await q(`select count(*)::int n from products where etsy_url = 'https://www.etsy.com/listing/1/x'`))[0].n === 0, "pasting an Etsy link points to “Sell a product here” instead");

  console.log("Scheduled job");
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const res = await fetch(`${base}/api/cron/nope`, { headers: { authorization: `Bearer ${secret}` } });
    const body = await res.json(); ok(res.status === 400 && /listings/.test(body.error) && !/etsy/.test(body.error), "the job list shows “listings”, not “etsy”");
  }
  ok(errors.length === 0, `no script errors on any page${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  console.log(`\nShop links smoke test passed (${passed} checks).`);
} finally {
  // Put the saved rows back as they were.
  for (const b of before.blocks) await q(`update page_blocks set content = $2, draft_content = $3 where id = $1`, [b.id, JSON.stringify(b.content), b.draft_content === null ? null : JSON.stringify(b.draft_content)]);
  for (const p of before.pages) await q(`update pages set has_draft = $2, published_at = $3, updated_at = $4 where id = $1`, [p.id, p.has_draft, p.published_at, p.updated_at]);
  await q(`delete from site_settings where key in ('nav_labels','shop_page')`);
  for (const s of before.settings) await q(`insert into site_settings (key, value) values ($1, $2)`, [s.key, JSON.stringify(s.value)]);
  if (oldId) await q(`delete from products where id = $1`, [oldId]);
  await pool.end(); await browser.close();
}
