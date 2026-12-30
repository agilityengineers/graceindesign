// The shop, start to finish, against a running dev server (like tests/smoke.mjs):
//   create two products and a bundle in the admin → upload their files → a ThriveCart sale arrives →
//   the buyer is emailed → downloads work → a review is written and approved → a refund closes the order.
// Needs: the dev server on :5000 started with THRIVECART_SECRET set, and DATABASE_URL (or .env) for the database.
//   THRIVECART_SECRET=test-secret-word npm run dev     (one terminal)
//   THRIVECART_SECRET=test-secret-word node tests/shop-smoke.mjs
// It creates products named "Smoke …" and removes them (and their orders) when it finishes.
import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";

const base = process.env.SHOT_BASE || "http://127.0.0.1:5000";
const secret = process.env.THRIVECART_SECRET || "test-secret-word";
const dbUrl = process.env.DATABASE_URL || fs.readFileSync(".env", "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1]?.replace(/^"|"$/g, "");
const pool = new pg.Pool({ connectionString: dbUrl });
const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
const shots = process.env.SHOT_OUT;
if (shots) fs.mkdirSync(shots, { recursive: true });

let passed = 0;
function ok(cond, label) { if (!cond) throw new Error(`FAILED: ${label}`); passed++; console.log(`  ✓ ${label}`); }
const run = String(Date.now()).slice(-6);
const orderIds = { main: `9${run}1`, later: `9${run}2` };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gid-shop-"));
const fileA = path.join(tmp, "bathroom-checklist.pdf"); fs.writeFileSync(fileA, Buffer.concat([Buffer.from("%PDF-1.4\n"), crypto.randomBytes(40000)]));
const fileB = path.join(tmp, "lighting guide (v2).zip"); fs.writeFileSync(fileB, crypto.randomBytes(9000));

/** A sale the way ThriveCart posts it: form fields with PHP-style names. */
function sale(fields) {
  const body = new URLSearchParams({ thrivecart_account: "smoke", thrivecart_secret: secret, currency: "USD", mode: "test", ...fields });
  return fetch(`${base}/api/webhooks/thrivecart`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`[${page.url()}] ${e.message}`));
const shot = async (name, full = true) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full }); };

async function createProduct(title, price, { file, checkout, tcId, bundle = [], description = "" }) {
  await page.goto(`${base}/admin/products`, { waitUntil: "networkidle" });
  await page.fill('form:has(button:text("Sell a product here")) input[name="title"]', title);
  await page.fill('form:has(button:text("Sell a product here")) input[name="price"]', price);
  await Promise.all([page.waitForURL(/\/admin\/products\/\d+/), page.click('button:text("Sell a product here")')]);
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  if (file) {
    await page.setInputFiles('label:has-text("Upload a file buyers receive") input[type="file"]', file);
    await page.waitForSelector(`input[name="name"][value="${path.basename(file)}"]`, { timeout: 60000 });
  }
  await page.fill('textarea[name="description"]', description || `${title}: a short description.`);
  await page.fill('textarea[name="long_description"]', `What it covers.\n\nA second paragraph about ${title}.`);
  if (checkout) await page.fill('input[name="checkout_url"]', checkout);
  if (tcId) await page.fill('input[name="tc_refs"]', tcId);
  for (const b of bundle) await page.check(`input[name="bundle_of"][value="${b}"]`);
  await page.check('input[name="is_active"]');
  await Promise.all([page.waitForURL(/ok=/), page.click('button:text("Save product")')]);
  return id;
}

try {
  // --- sign in as an owner (same one-time link the app issues) ---
  const token = crypto.randomBytes(32).toString("base64url");
  await q(`insert into magic_link_tokens (email, token_hash, redirect_to, expires_at) values ($1,$2,'/admin', now() + interval '10 minutes')`, [(process.env.SMOKE_LOGIN || "info@graceindesign.net"), crypto.createHash("sha256").update(token).digest("hex")]);
  await page.goto(`${base}/auth/verify#token=${encodeURIComponent(token)}`, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForURL((u) => u.pathname === "/admin", { timeout: 120000 });

  console.log("Admin: products");
  const a = await createProduct(`Smoke Bathroom Checklist ${run}`, "15", { file: fileA, checkout: "https://smoke.thrivecart.com/bathroom-checklist/", tcId: `7${run}` });
  const b = await createProduct(`Smoke Lighting Guide ${run}`, "9.50", { file: fileB, checkout: "https://smoke.thrivecart.com/lighting-guide/" });
  const bundle = await createProduct(`Smoke Safer Home Bundle ${run}`, "19", { checkout: "https://smoke.thrivecart.com/bundle/", tcId: `8${run}`, bundle: [a, b] });
  await page.goto(`${base}/admin/products/${a}`, { waitUntil: "networkidle" });
  ok(await page.locator("text=Before this can sell").count() === 1 && await page.locator('span[title="Add a photo so the card isn\'t blank"]').count() === 1, "the product page lists what is still missing (here, a photo)");
  await shot("admin-product");
  const [pa] = await q(`select slug, price, price_cents, tc_refs, is_active, etsy_url as url from products where id = $1`, [a]);
  ok(pa.price === "$15" && pa.price_cents === 1500 && pa.is_active && pa.url === `/shop/${pa.slug}`, "price, slug and visibility are saved");
  ok(pa.tc_refs[0] === `product-7${run}`, "a plain ThriveCart ID is stored as a purchase code");
  const filesA = await q(`select id, name, storage_key, size from product_files where product_id = $1`, [a]);
  ok(filesA.length === 1 && filesA[0].storage_key.startsWith(`store/files/${a}/`) && filesA[0].size === fs.statSync(fileA).size, "the paid file is stored under the private store/ folder");
  ok((await fetch(`${base}/api/media/${filesA[0].storage_key}`)).status === 404, "the media route never serves a paid file");

  console.log("Shop pages");
  await page.goto(`${base}/shop`, { waitUntil: "networkidle" });
  ok(await page.locator(`text=Smoke Bathroom Checklist ${run}`).count() > 0, "the storefront lists the product");
  await shot("shop");
  await page.goto(`${base}/shop?q=lighting+${run}`, { waitUntil: "networkidle" });
  ok(await page.locator(`article:has-text("Smoke Lighting Guide ${run}")`).count() === 1 && await page.locator(`article:has-text("Smoke Bathroom Checklist ${run}")`).count() === 0, "search narrows the list");
  await page.goto(`${base}/shop/${pa.slug}`, { waitUntil: "networkidle" });
  const buy = await page.getAttribute('a:text("Buy now")', "href");
  ok(buy === `https://smoke.thrivecart.com/bathroom-checklist/?passthrough%5Bgid_product%5D=${a}`, "Buy now opens the ThriveCart checkout with our product id attached");
  ok(await page.locator("text=bathroom-checklist.pdf").count() > 0, "the product page lists what you get");
  ok(await page.locator('h2:text("You may also like")').count() === 1, "related products are suggested");
  ok((await page.content()).includes('"@type":"Product"'), "the page carries product data for search engines");
  await shot("shop-product");
  const [pBundle] = await q(`select slug from products where id = $1`, [bundle]);
  await page.goto(`${base}/shop/${pBundle.slug}`, { waitUntil: "networkidle" });
  ok(await page.locator("text=lighting guide (v2).zip").count() > 0 && await page.locator("text=bathroom-checklist.pdf").count() > 0, "a bundle's page lists the files of everything inside it");

  console.log("ThriveCart → site");
  ok((await fetch(`${base}/api/webhooks/thrivecart`, { method: "HEAD" })).status === 200, "the webhook address answers ThriveCart's HEAD check");
  const base1 = { event: "order.success", event_id: `e${run}1`, order_id: orderIds.main, base_product: `7${run}`, customer_id: "501", "customer[email]": `Buyer.${run}@Example.com`, "customer[first_name]": "Maria", "customer[last_name]": "Thompson", "order[total]": "1500", "order[charges][0][name]": "Bathroom Checklist", "order[charges][0][amount]": "1500", "purchases[0]": "Bathroom Checklist", "purchase_map[0]": `product-7${run}`, purchase_map_flat: `product-7${run}` };
  ok((await sale({ ...base1, thrivecart_secret: "wrong" })).status === 401, "a notification without the secret word is refused");
  ok((await q(`select count(*)::int n from orders where external_id = $1`, [orderIds.main]))[0].n === 0, "…and nothing is stored from it");
  const r1 = await sale(base1); const j1 = await r1.json();
  ok(r1.status === 200 && j1.status === "processed" && /delivered/.test(j1.detail), `a sale is recorded and delivered (${j1.detail})`);
  ok((await (await sale(base1)).json()).status === "duplicate", "the same notification twice is handled once");
  const [order] = await q(`select * from orders where external_id = $1`, [orderIds.main]);
  ok(order.email === `buyer.${run}@example.com` && order.name === "Maria Thompson" && order.total_cents === 1500 && order.mode === "test" && order.delivered_at, "the order holds the buyer, total and delivery time");
  const mail = await q(`select subject, body_text from outbox where related_type = 'order' and related_id = $1 and to_addr = $2`, [order.id, order.email]);
  ok(mail.length === 1 && mail[0].body_text.includes(`/shop/order/${order.token}`), "the buyer is emailed their private download link, once");
  const [evt] = await q(`select payload from webhook_events where source = 'thrivecart' and dedupe_key = $1`, [`thrivecart:order.success:e${run}1`]);
  ok(!JSON.stringify(evt.payload).includes(secret) && !JSON.stringify(evt.payload).includes("example.com"), "the stored notification keeps neither the secret nor the buyer's details");

  console.log("Buyer: downloads and review");
  await page.goto(`${base}/shop/order/${order.token}`, { waitUntil: "networkidle" });
  ok(await page.locator('h1:text("Your downloads")').count() === 1 && await page.locator('a:text("Download")').count() === 1, "the order page offers the file");
  ok((await page.content()).includes('name="robots" content="noindex'), "the order page is kept out of search engines");
  await shot("order");
  const dl = await fetch(`${base}/api/shop/download/${order.token}/${filesA[0].id}`);
  const got = Buffer.from(await dl.arrayBuffer());
  ok(dl.status === 200 && got.equals(fs.readFileSync(fileA)) && /attachment; filename="bathroom-checklist.pdf"/.test(dl.headers.get("content-disposition") || ""), "the download is the uploaded file, byte for byte, under its own name");
  ok((await q(`select downloads from orders where id = $1`, [order.id]))[0].downloads[String(filesA[0].id)] === 1, "the download is counted");
  const filesB = await q(`select id from product_files where product_id = $1`, [b]);
  ok((await fetch(`${base}/api/shop/download/${order.token}/${filesB[0].id}`)).status === 404, "an order can't download a file it didn't buy");
  ok((await fetch(`${base}/api/shop/download/not-a-real-token/${filesA[0].id}`)).status === 404, "a made-up order link gets nothing");
  await page.click('button[aria-label="5 stars"]');
  await page.fill('textarea[name="body"]', "Clear, practical and easy to follow. We fixed three things the same weekend.");
  await page.fill('input[name="title"]', "Exactly what we needed");
  await page.click('button:text("Send review")');
  await page.waitForSelector("text=will appear on the site once");
  await page.goto(`${base}/shop/${pa.slug}`, { waitUntil: "networkidle" });
  ok(await page.locator("text=Exactly what we needed").count() === 0, "a new review is not shown until approved");
  await page.goto(`${base}/admin/orders?tab=reviews`, { waitUntil: "networkidle" });
  await shot("admin-reviews");
  await Promise.all([page.waitForURL(/ok=/), page.locator(`div:has(> div:has-text("Smoke Bathroom Checklist ${run}")) button:text("Approve")`).first().click()]);
  await page.goto(`${base}/shop/${pa.slug}`, { waitUntil: "networkidle" });
  ok(await page.locator("text=Exactly what we needed").count() === 1 && await page.locator("text=Maria T. · Verified buyer").count() === 1, "an approved review shows with a first name and initial");
  ok((await q(`select reviews, rating from products where id = $1`, [a]))[0].rating === "5.0", "the product's star rating follows its approved reviews");
  await shot("shop-product-reviewed");

  console.log("Bundles, late links and refunds");
  const base2 = { event: "order.success", event_id: `e${run}2`, order_id: orderIds.later, base_product: `8${run}`, customer_id: "502", "customer[email]": `buyer.${run}@example.com`, "customer[name]": "Maria Thompson", "order[total]": "2850", "purchases[0]": "Safer Home Bundle", "purchases[1]": "Mystery Upsell", "purchase_map[0]": `product-8${run}`, "purchase_map[1]": `upsell-6${run}` };
  ok((await (await sale(base2)).json()).status === "processed", "a bundle sale with an unknown upsell is recorded");
  const [order2] = await q(`select * from orders where external_id = $1`, [orderIds.later]);
  await page.goto(`${base}/shop/order/${order2.token}`, { waitUntil: "networkidle" });
  ok(await page.locator('a:text("Download")').count() === 2, "a bundle unlocks the files of both products inside it");
  ok((await q(`select count(*)::int n from order_items where order_id = $1 and product_id is null`, [order2.id]))[0].n === 1, "the unknown upsell is kept, waiting to be linked");
  await page.goto(`${base}/admin/orders`, { waitUntil: "networkidle" });
  ok(await page.locator(`text=upsell-6${run}`).count() > 0, "the orders screen shows the code that needs linking");
  await shot("admin-orders");
  // The buy button's passthrough id teaches the site a product's ThriveCart code on its first sale.
  const base3 = { event: "order.success", event_id: `e${run}3`, order_id: `9${run}3`, base_product: `5${run}`, "customer[email]": `second.${run}@example.com`, "order[total]": "950", "purchases[0]": "Lighting Guide", "purchase_map[0]": `product-5${run}`, "passthrough[gid_product]": String(b) };
  ok(/delivered/.test((await (await sale(base3)).json()).detail), "a product with no ThriveCart ID is matched through the buy button's product id");
  ok((await q(`select tc_refs from products where id = $1`, [b]))[0].tc_refs.includes(`product-5${run}`), "…and the code is remembered for next time");
  await fetch(`${base}/api/shop/lookup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `buyer.${run}@example.com` }) });
  ok((await q(`select body_text from outbox where related_type = 'order_lookup' and to_addr = $1`, [`buyer.${run}@example.com`]))[0]?.body_text.includes(order2.token), "“email me my downloads” sends the buyer their links");
  const none = await fetch(`${base}/api/shop/lookup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `nobody.${run}@example.com` }) });
  ok(none.status === 200 && (await q(`select count(*)::int n from outbox where to_addr = $1`, [`nobody.${run}@example.com`]))[0].n === 0, "…and answers the same, sending nothing, for an address with no orders");
  ok((await (await sale({ event: "order.refund", event_id: `e${run}4`, order_id: orderIds.main })).json()).status === "processed", "a refund notification is accepted");
  ok((await fetch(`${base}/api/shop/download/${order.token}/${filesA[0].id}`)).status === 403, "a refunded order can no longer download");
  await page.goto(`${base}/shop/order/${order.token}`, { waitUntil: "networkidle" });
  ok(await page.locator('h1:text("This order was refunded")').count() === 1, "the buyer's page says the order was refunded");

  ok(errors.length === 0, `no script errors on any page${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  console.log(`\nShop smoke test passed (${passed} checks).`);
} finally {
  // Leave the database as it was found.
  const ids = (await q(`select id from products where retailer = 'own' and title like $1`, [`Smoke % ${run}`])).map((r) => r.id);
  const keys = (await q(`select storage_key from product_files where product_id = any($1)`, [ids])).map((r) => r.storage_key);
  await q(`delete from orders where external_id like $1`, [`9${run}%`]);
  await q(`delete from webhook_events where source = 'thrivecart' and dedupe_key like $1`, [`%e${run}%`]);
  await q(`delete from outbox where to_addr like $1`, [`%.${run}@example.com`]);
  await q(`delete from products where id = any($1)`, [ids]);
  for (const k of keys) fs.rmSync(path.join(".data", "uploads", k), { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  await pool.end(); await browser.close();
}
