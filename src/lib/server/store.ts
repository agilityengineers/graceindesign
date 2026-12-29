// server-only (also used by scripts/cron.ts, so no "server-only" import)
/**
 * The shop's back room: turns a sale ThriveCart reports into an order, hands the buyer their files,
 * and looks after reviews. The rules themselves (what a notification means, which files an order
 * unlocks, download limits) are in src/lib/store.ts, where they can be tested without a database.
 *
 * A sale, start to finish:
 *   1. The buyer pays on ThriveCart (Stripe behind it).
 *   2. ThriveCart posts `order.success` to /api/webhooks/thrivecart with the account's secret word.
 *   3. recordOrder() stores the order and matches each purchase code to a product sold here.
 *   4. deliverOrder() emails the buyer a private link to /shop/order/<token>.
 *   5. Each download on that page is checked against the order, then fetched from Cloudflare R2
 *      through a link that expires in five minutes (or streamed from here when R2 isn't set up).
 */
import crypto from "crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db, products, productFiles, orders, orderItems, productReviews, webhookEvents, outbox, type Order, type ProductFile } from "@/lib/db";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/server/outbox";
import { notifySlack } from "@/lib/server/slack";
import { getObject, signedDownloadUrl, mimeFromName } from "@/lib/server/storage";
import { randomToken } from "@/lib/server/crypto";
import { OWN_RETAILER, REVIEW_REQUEST_AFTER_DAYS, normalizeThrivecart, unlockedProductIds, downloadLimitReached, cleanReview, formatCents, orderPath, shopPath, type TcEvent } from "@/lib/store";

export function thrivecartConfigured() { return !!env.thrivecartSecret; }
/** Compared as digests so the check takes the same time whatever was sent. */
function secretMatches(given: string) {
  const a = crypto.createHash("sha256").update(given).digest(); const b = crypto.createHash("sha256").update(env.thrivecartSecret).digest();
  return crypto.timingSafeEqual(a, b);
}
const first = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "there";
const link = (path: string) => `${env.baseUrl}${path}`;

// --- ThriveCart → site -------------------------------------------------------------------

export type ThrivecartResult = { status: "processed" | "ignored" | "duplicate" | "unauthorized" | "failed"; detail?: string };

/**
 * One ThriveCart notification. Refused without the secret word; handled once (ThriveCart repeats a
 * notification it thinks we missed); a notification whose handling failed is tried again when it is
 * re-sent. Only what the shop needs is kept from the payload: no address, no secret.
 */
export async function handleThrivecart(payload: Record<string, unknown>): Promise<ThrivecartResult> {
  const ev = normalizeThrivecart(payload);
  if (!thrivecartConfigured() || !ev.secret || !secretMatches(ev.secret)) return { status: "unauthorized" };
  if (!ev.event) return { status: "ignored", detail: "no event" };
  const dedupeKey = `thrivecart:${ev.event}:${ev.eventId || ev.orderId || crypto.randomUUID()}`;
  const kept = { event: ev.event, eventId: ev.eventId, orderId: ev.orderId, mode: ev.mode, totalCents: ev.totalCents, currency: ev.currency, items: ev.items };
  let [evt] = await db.insert(webhookEvents).values({ source: "thrivecart", dedupeKey, eventType: ev.event, payload: kept, status: "received" }).onConflictDoNothing().returning();
  if (!evt) {
    const seen = await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.dedupeKey, dedupeKey) });
    if (!seen || seen.status !== "failed") return { status: "duplicate" };
    evt = seen; // it failed last time: have another go
  }
  try {
    let status: "processed" | "ignored" = "processed"; let detail = "";
    if (ev.event === "order.success") detail = await recordOrder(ev);
    else if (ev.event === "order.refund") detail = await markRefunded(ev.orderId);
    else status = "ignored";
    await db.update(webhookEvents).set({ status, error: null, processedAt: new Date() }).where(eq(webhookEvents.id, evt.id));
    return { status, detail };
  } catch (e) {
    const detail = String((e as Error)?.message || e).slice(0, 1000);
    await db.update(webhookEvents).set({ status: "failed", error: detail, processedAt: new Date() }).where(eq(webhookEvents.id, evt.id));
    return { status: "failed", detail };
  }
}

/** Store the sale, match what was bought to products sold here, and send the files. Safe to call twice for one order: an upsell accepted after the first notification just adds its line. */
async function recordOrder(ev: TcEvent): Promise<string> {
  if (!ev.orderId) throw new Error("ThriveCart sent an order without an id");
  if (!ev.email) throw new Error(`ThriveCart order ${ev.orderId} has no customer email`);
  const own = await db.select({ id: products.id, tcRefs: products.tcRefs }).from(products).where(eq(products.retailer, OWN_RETAILER));
  const byRef = (ref: string) => own.find((p) => p.tcRefs.includes(ref))?.id ?? null;
  // The buy button sends our product id along with the checkout, so a sale is matched even when the
  // ThriveCart product ID was never typed into the admin. The code is then remembered on the product.
  const main = ev.items.find((i) => i.ref.startsWith("product-"));
  if (main && byRef(main.ref) === null && ev.passthroughProductId) {
    const p = own.find((x) => x.id === ev.passthroughProductId);
    if (p) { p.tcRefs = [...p.tcRefs, main.ref]; await db.update(products).set({ tcRefs: p.tcRefs, updatedAt: new Date() }).where(eq(products.id, p.id)); }
  }
  let [order] = await db.insert(orders).values({ provider: "thrivecart", externalId: ev.orderId, mode: ev.mode, status: "paid", token: randomToken(24), email: ev.email, name: ev.name || null, customerRef: ev.customerRef || null, totalCents: ev.totalCents, currency: ev.currency }).onConflictDoNothing().returning();
  const isNew = !!order;
  if (!order) {
    order = (await db.query.orders.findFirst({ where: and(eq(orders.provider, "thrivecart"), eq(orders.externalId, ev.orderId)) }))!;
    if (ev.totalCents != null && ev.totalCents !== order.totalCents) await db.update(orders).set({ totalCents: ev.totalCents, updatedAt: new Date() }).where(eq(orders.id, order.id));
  }
  const have = new Set((await db.select({ ref: orderItems.ref }).from(orderItems).where(eq(orderItems.orderId, order.id))).map((r) => r.ref));
  const fresh = ev.items.filter((i) => !have.has(i.ref));
  if (fresh.length) await db.insert(orderItems).values(fresh.map((i) => ({ orderId: order.id, productId: byRef(i.ref), ref: i.ref, name: i.name, amountCents: i.amountCents })));
  if (!isNew && fresh.length === 0) return `order ${ev.orderId} already recorded`;
  const sent = await deliverOrder(order.id);
  if (isNew) {
    await notifySlack({ title: ev.mode === "test" ? "Test order (ThriveCart test mode)" : "New shop order", fields: [["Items", ev.items.map((i) => i.name).join(", ") || "—"], ["Total", formatCents(ev.totalCents, ev.currency) || "—"], ["Buyer", ev.name || ev.email], ["Delivery", sent.sent ? "Download link emailed" : sent.reason]], buttons: [{ label: "Open orders", url: link("/admin/orders"), primary: true }] }).catch(() => {});
  }
  return `order ${ev.orderId}: ${sent.sent ? "delivered" : sent.reason}`;
}

/** A refund closes the order's download page. (ThriveCart doesn't say which line was refunded, so the whole order closes; Admin → Orders can reopen it.) */
async function markRefunded(externalId: string): Promise<string> {
  if (!externalId) return "refund without an order id";
  const [o] = await db.update(orders).set({ status: "refunded", refundedAt: new Date(), updatedAt: new Date() }).where(and(eq(orders.provider, "thrivecart"), eq(orders.externalId, externalId))).returning();
  return o ? `order ${externalId} refunded` : `refund for unknown order ${externalId}`;
}

// --- Delivery ---------------------------------------------------------------------------

export type OrderGroup = { product: { id: number; title: string; slug: string | null; imageUrl: string | null }; bought: boolean; files: ProductFile[] };

/** What an order unlocks, product by product: everything bought, plus the contents of any bundle. */
export async function orderFiles(orderId: number): Promise<OrderGroup[]> {
  const items = await db.select({ productId: orderItems.productId }).from(orderItems).where(eq(orderItems.orderId, orderId));
  const bought = items.map((i) => i.productId).filter((id): id is number => id !== null);
  if (bought.length === 0) return [];
  const boughtRows = await db.select({ id: products.id, bundleOf: products.bundleOf }).from(products).where(inArray(products.id, bought));
  const ids = unlockedProductIds(bought, new Map(boughtRows.map((r) => [r.id, r.bundleOf])));
  const rows = await db.select({ id: products.id, title: products.title, slug: products.slug, imageUrl: products.imageUrl }).from(products).where(inArray(products.id, ids));
  const files = await db.select().from(productFiles).where(inArray(productFiles.productId, ids)).orderBy(asc(productFiles.sort), asc(productFiles.id));
  return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r).map((product) => ({ product, bought: bought.includes(product.id), files: files.filter((f) => f.productId === product.id) }));
}

/** Email the buyer the link to their downloads. When the order has nothing to hand over, the team is told instead of the buyer. */
export async function deliverOrder(orderId: number): Promise<{ sent: boolean; reason: string }> {
  const order = await db.query.orders.findFirst({ where: eq(orders.id, orderId) });
  if (!order) return { sent: false, reason: "order not found" };
  if (order.status !== "paid") return { sent: false, reason: "order is refunded" };
  const groups = await orderFiles(order.id);
  const ready = groups.filter((g) => g.files.length > 0);
  if (ready.length === 0) {
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const reason = groups.length === 0 ? "nothing bought is linked to a product yet" : "the product has no files uploaded yet";
    if (!order.deliveredAt) await sendEmail({ to: env.adminNotifyEmail, from: "support", subject: `Shop order ${order.externalId} is waiting: ${reason}`, relatedType: "order", relatedId: order.id, text: `An order came in but the buyer has not been sent anything, because ${reason}.\n\nBought: ${items.map((i) => `${i.name} (${i.ref})`).join(", ") || "—"}\n\nOpen ${link("/admin/orders")} to see it. Put the ThriveCart code on the right product and upload its files in Admin → Products; the download email then goes out by itself.` }).catch(() => {});
    return { sent: false, reason };
  }
  const page = link(orderPath(order.token));
  const names = ready.map((g) => `• ${g.product.title}`).join("\n");
  await sendEmail({ to: order.email, from: "support", subject: ready.length === 1 ? `Your download: ${ready[0].product.title}` : "Your Grace In Design downloads", relatedType: "order", relatedId: order.id, text: `Hi ${first(order.name)},\n\nThank you for your purchase. Your ${ready.length === 1 && ready[0].files.length === 1 ? "file is" : "files are"} ready to download:\n\n${page}\n\n${names}\n\nThis link is yours. Keep this email and you can come back to your files whenever you need them.\n\nQuestions? Just reply to this email.\n\nGrace In Design` });
  await db.update(orders).set({ deliveredAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, order.id));
  return { sent: true, reason: "sent" };
}

/** After a product gains a ThriveCart code or its files: match earlier unmatched purchases to it and deliver any order still waiting. */
export async function deliverWaitingOrders(productId: number): Promise<number> {
  const p = await db.query.products.findFirst({ where: eq(products.id, productId) });
  if (!p) return 0;
  if (p.tcRefs.length) await db.update(orderItems).set({ productId: p.id }).where(and(isNull(orderItems.productId), inArray(orderItems.ref, p.tcRefs)));
  const waiting = await db.selectDistinct({ id: orders.id }).from(orders).innerJoin(orderItems, eq(orderItems.orderId, orders.id)).where(and(eq(orderItems.productId, p.id), isNull(orders.deliveredAt), eq(orders.status, "paid")));
  let sent = 0;
  for (const o of waiting) if ((await deliverOrder(o.id)).sent) sent++;
  return sent;
}

export type DownloadResult =
  | { ok: true; redirect: string }
  | { ok: true; bytes: Buffer; name: string; mime: string }
  | { ok: false; status: number; message: string };

/** One download from an order page: the order must be paid, the file must belong to it, and the per-file limit must not be spent. */
export async function downloadForOrder(token: string, fileId: number): Promise<DownloadResult> {
  const order = token ? await db.query.orders.findFirst({ where: eq(orders.token, token) }) : null;
  if (!order) return { ok: false, status: 404, message: "This download link isn't valid." };
  if (order.status !== "paid") return { ok: false, status: 403, message: "This order was refunded, so its downloads are closed." };
  const file = (await orderFiles(order.id)).flatMap((g) => g.files).find((f) => f.id === fileId);
  if (!file) return { ok: false, status: 404, message: "That file isn't part of this order." };
  if (downloadLimitReached(order.downloads, file.id)) return { ok: false, status: 429, message: "This file has been downloaded as many times as one order allows. Reply to your order email and we'll help." };
  const key = String(file.id);
  await db.update(orders).set({ downloads: sql`jsonb_set(${orders.downloads}, ${`{${key}}`}::text[], (coalesce((${orders.downloads}->>${key})::int, 0) + 1)::text::jsonb)`, updatedAt: new Date() }).where(eq(orders.id, order.id));
  const direct = signedDownloadUrl(file.storageKey, file.name);
  if (direct) return { ok: true, redirect: direct };
  const bytes = await getObject(file.storageKey);
  if (!bytes) return { ok: false, status: 404, message: "This file is missing. Reply to your order email and we'll send it." };
  return { ok: true, bytes, name: file.name, mime: file.mime || mimeFromName(file.name) };
}

export async function getOrderByToken(token: string): Promise<Order | null> {
  return (token && (await db.query.orders.findFirst({ where: eq(orders.token, token) }))) || null;
}

/**
 * "I lost my download email": send every order link for an address to that address. Says nothing about
 * whether the address has orders, and won't send twice within ten minutes.
 */
export async function emailOrderLinks(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  const mine = await db.select().from(orders).where(and(eq(orders.email, email), eq(orders.status, "paid"))).orderBy(desc(orders.createdAt)).limit(25);
  if (mine.length === 0) return;
  const recent = await db.select({ id: outbox.id }).from(outbox).where(and(eq(outbox.toAddr, email), eq(outbox.relatedType, "order_lookup"), gte(outbox.createdAt, new Date(Date.now() - 10 * 60000)))).limit(1);
  if (recent.length) return;
  const lines: string[] = [];
  for (const o of mine) {
    const titles = (await orderFiles(o.id)).filter((g) => g.files.length).map((g) => g.product.title);
    if (titles.length) lines.push(`${titles.join(", ")}\n${link(orderPath(o.token))}`);
  }
  if (lines.length === 0) return;
  await sendEmail({ to: email, from: "support", subject: "Your Grace In Design downloads", relatedType: "order_lookup", text: `Hi ${first(mine[0].name)},\n\nHere ${lines.length === 1 ? "is the link" : "are the links"} to what you've bought from us:\n\n${lines.join("\n\n")}\n\nIf you didn't ask for this email you can ignore it.\n\nGrace In Design` });
}

// --- Reviews ---------------------------------------------------------------------------

/** A review from an order page. One per product per order; sending another replaces it and puts it back in the approval queue. */
export async function submitReview(token: string, productId: number, input: { rating: unknown; title: unknown; body: unknown; name: unknown }): Promise<{ ok: true } | { ok: false; error: string }> {
  const order = await getOrderByToken(token);
  if (!order || order.status !== "paid") return { ok: false, error: "This order link isn't valid for reviews." };
  const groups = await orderFiles(order.id);
  const group = groups.find((g) => g.product.id === productId);
  if (!group) return { ok: false, error: "That product isn't part of this order." };
  const clean = cleanReview(input);
  if ("error" in clean) return { ok: false, error: clean.error };
  const name = clean.name || order.name || "";
  await db.insert(productReviews).values({ productId, orderId: order.id, name, rating: clean.rating, title: clean.title, body: clean.body, status: "pending" })
    .onConflictDoUpdate({ target: [productReviews.orderId, productReviews.productId], set: { name, rating: clean.rating, title: clean.title, body: clean.body, status: "pending", updatedAt: new Date() } });
  await notifySlack({ title: "New product review to approve", fields: [["Product", group.product.title], ["Rating", `${clean.rating} / 5`]], text: clean.body.slice(0, 500), buttons: [{ label: "Review it", url: link("/admin/orders?tab=reviews"), primary: true }] }).catch(() => {});
  return { ok: true };
}

/** Ask for a review a week after the files went out. Once per order; test orders are never asked. */
export async function sendReviewRequests(): Promise<number> {
  const due = await db.select().from(orders).where(and(eq(orders.status, "paid"), eq(orders.mode, "live"), isNull(orders.reviewRequestedAt), lt(orders.deliveredAt, new Date(Date.now() - REVIEW_REQUEST_AFTER_DAYS * 86400000)))).orderBy(asc(orders.deliveredAt)).limit(25);
  let sent = 0;
  for (const o of due) {
    const groups = (await orderFiles(o.id)).filter((g) => g.bought);
    if (groups.length) {
      const what = groups.length === 1 ? groups[0].product.title : "your recent downloads";
      await sendEmail({ to: o.email, from: "support", subject: `How are you finding ${what}?`, relatedType: "order_review", relatedId: o.id, text: `Hi ${first(o.name)},\n\nYou bought ${what} from us about a week ago. We hope it's been useful.\n\nWould you take a minute to leave a short review? It helps other families decide, and it helps us make better resources.\n\n${link(orderPath(o.token))}#review\n\nThe same page still has your files, whenever you need them again.\n\nThank you,\nGrace In Design` });
      sent++;
    }
    await db.update(orders).set({ reviewRequestedAt: new Date() }).where(eq(orders.id, o.id));
  }
  return sent;
}

// --- Admin figures ------------------------------------------------------------------------

export type SalesSummary = { today: number; days30: number; allTime: number; orders: number; refunded: number; byProduct: { productId: number | null; title: string; units: number; cents: number }[] };

/** Live, paid orders only: test-mode and refunded orders are counted separately so the totals mean money kept. */
export async function salesSummary(): Promise<SalesSummary> {
  const paid = and(eq(orders.status, "paid"), eq(orders.mode, "live"));
  const sum = async (since?: Date) => Number((await db.select({ c: sql<string>`coalesce(sum(${orders.totalCents}), 0)` }).from(orders).where(since ? and(paid, gte(orders.createdAt, since)) : paid))[0].c);
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const [today, days30, allTime] = await Promise.all([sum(startOfDay), sum(new Date(Date.now() - 30 * 86400000)), sum()]);
  const [{ n }] = await db.select({ n: sql<string>`count(*)` }).from(orders).where(paid);
  const [{ r }] = await db.select({ r: sql<string>`count(*)` }).from(orders).where(and(eq(orders.status, "refunded"), eq(orders.mode, "live")));
  const rows = await db.select({ productId: orderItems.productId, title: sql<string>`coalesce(max(${products.title}), max(${orderItems.name}))`, units: sql<string>`count(*)`, cents: sql<string>`coalesce(sum(${orderItems.amountCents}), 0)` })
    .from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).leftJoin(products, eq(products.id, orderItems.productId)).where(paid).groupBy(orderItems.productId, sql`case when ${orderItems.productId} is null then ${orderItems.ref} end`).orderBy(sql`count(*) desc`).limit(50);
  return { today, days30, allTime, orders: Number(n), refunded: Number(r), byProduct: rows.map((x) => ({ productId: x.productId, title: x.title, units: Number(x.units), cents: Number(x.cents) })) };
}

export { shopPath };
