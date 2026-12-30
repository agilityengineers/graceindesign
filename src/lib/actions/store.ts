"use server";
/** The shop in the admin: products sold here, the files buyers receive, orders and reviews. Rules live in src/lib/store.ts, the work in src/lib/server/store.ts. */
import { and, eq, ne, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, products, productFiles, orders, productReviews } from "@/lib/db";
import { requireArea } from "@/lib/auth/session";
import { audit } from "@/lib/server/audit";
import { adminAction } from "./_util";
import { str, strOrNull, parseNum, bool, slugify } from "@/lib/utils";
import { parseShelves } from "@/lib/shelves";
import { uploadToMedia } from "@/lib/server/media-upload";
import { deleteObject } from "@/lib/server/storage";
import { deliverOrder, deliverWaitingOrders } from "@/lib/server/store";
import { OWN_RETAILER, formatCents, isCheckoutUrl, parsePriceToCents, parseTcRefs, shopPath, summarizeRatings } from "@/lib/store";

const REVAL = ["/admin/products", "/admin/orders", "/shop", "/", "/healthy-home-resources", "/healthy-home-resources/aip-products"];
const editPath = (id: number) => `/admin/products/${id}`;

/** A slug nothing else uses: "bathroom-checklist", then "bathroom-checklist-2"… */
async function freeSlug(wanted: string, exceptId = 0) {
  const base = slugify(wanted).slice(0, 80) || "product";
  for (let n = 1; n < 200; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await db.query.products.findFirst({ where: and(eq(products.slug, slug), ne(products.id, exceptId)) });
    if (!taken) return slug;
  }
  return `${base}-${Date.now()}`;
}

/** "Sell a product here": creates it hidden, then opens its page so the price, pictures, files and checkout link can be filled in before anyone sees it. */
export async function createShopProduct(formData: FormData) {
  const user = await requireArea("products");
  const title = str(formData.get("title"));
  const priceCents = parsePriceToCents(str(formData.get("price")));
  if (!title) redirect(`/admin/products?err=${encodeURIComponent("Give the product a title")}`);
  if (str(formData.get("price")) && priceCents === null) redirect(`/admin/products?err=${encodeURIComponent("Enter the price as a number, for example 12 or 12.50")}`);
  const slug = await freeSlug(title);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(products);
  const [p] = await db.insert(products).values({ url: shopPath(slug), retailer: OWN_RETAILER, slug, title, priceCents, price: formatCents(priceCents) || "$—", category: str(formData.get("category")) || "Guides & checklists", type: "Digital download", reviews: "(0)", rating: "—", isActive: false, sort: Number(n) }).returning();
  await audit(user.id, "create", "product", p.id);
  revalidatePath("/admin/products", "layout");
  redirect(`${editPath(p.id)}?ok=${encodeURIComponent("Product created. It stays hidden until you tick “Show in the shop”.")}`);
}

export async function saveShopProduct(formData: FormData) {
  const id = parseNum(formData.get("productId"));
  await adminAction("products", "product", "update", async (user) => {
    const p = await db.query.products.findFirst({ where: eq(products.id, id) });
    if (!p || p.retailer !== OWN_RETAILER) throw new Error("Product not found");
    const title = str(formData.get("title")); if (!title) throw new Error("Give the product a title");
    const priceRaw = str(formData.get("price")); const priceCents = priceRaw ? parsePriceToCents(priceRaw) : null;
    if (priceRaw && priceCents === null) throw new Error("Enter the price as a number, for example 12 or 12.50");
    const compareRaw = str(formData.get("compare_at")); const compareAtCents = compareRaw ? parsePriceToCents(compareRaw) : null;
    if (compareRaw && compareAtCents === null) throw new Error("Enter the “was” price as a number, or leave it empty");
    const checkoutUrl = strOrNull(formData.get("checkout_url"));
    if (checkoutUrl && !isCheckoutUrl(checkoutUrl)) throw new Error("The ThriveCart checkout link must start with https://");
    const isActive = bool(formData.get("is_active"));
    if (isActive && priceCents === null) throw new Error("Set a price before showing the product in the shop");
    const slug = await freeSlug(str(formData.get("slug")) || title, p.id);
    const file = formData.get("image_file");
    const uploaded = file instanceof File && file.size > 0 ? (await uploadToMedia(file, { folder: "products", usedOn: ["Shop"], userId: user.id })).url : null;
    const images = formData.getAll("images").map((v) => str(v)).filter((v) => v.startsWith("/api/media/") || v.startsWith("media://") || v.startsWith("/media/")).slice(0, 12);
    const bundleOf = Array.from(new Set(formData.getAll("bundle_of").map((v) => parseNum(v)).filter((n) => Number.isInteger(n) && n > 0 && n !== p.id)));
    const tcRefs = parseTcRefs(str(formData.get("tc_refs")));
    const clash = tcRefs.length ? (await db.select({ id: products.id, title: products.title, tcRefs: products.tcRefs }).from(products).where(and(eq(products.retailer, OWN_RETAILER), ne(products.id, p.id)))).find((o) => o.tcRefs.some((r) => tcRefs.includes(r))) : null;
    if (clash) throw new Error(`“${clash.title}” already uses that ThriveCart code`);
    await db.update(products).set({
      title, slug, url: shopPath(slug), category: str(formData.get("category")) || "Uncategorized", tag: strOrNull(formData.get("tag")), type: str(formData.get("type")) || "Digital download",
      description: strOrNull(formData.get("description")), longDescription: strOrNull(formData.get("long_description")),
      priceCents, price: formatCents(priceCents) || "$—", compareAtCents, checkoutUrl, tcRefs, bundleOf, images,
      imageUrl: uploaded || strOrNull(formData.get("image")), shelves: parseShelves(formData.getAll("shelves")), featured: bool(formData.get("featured")), isActive, updatedAt: new Date(),
    }).where(eq(products.id, p.id));
    // A code or a bundle's contents may be what earlier orders were waiting for.
    await deliverWaitingOrders(p.id);
    return p;
  }, { back: editPath(id), ok: "Product saved", entityId: (p) => p.id, revalidate: REVAL });
}

export async function deleteShopProduct(formData: FormData) {
  const id = parseNum(formData.get("productId"));
  await adminAction("products", "product", "delete", async () => {
    const p = await db.query.products.findFirst({ where: eq(products.id, id) });
    if (!p || p.retailer !== OWN_RETAILER) throw new Error("Product not found");
    const files = await db.select().from(productFiles).where(eq(productFiles.productId, p.id));
    await db.delete(products).where(eq(products.id, p.id)); // files, reviews cascade; order lines keep their name
    for (const f of files) await deleteObject(f.storageKey).catch(() => {});
    return p;
  }, { back: "/admin/products", ok: "Product removed. Past orders keep their record, but its files can no longer be downloaded.", entityId: (p) => p.id, revalidate: REVAL });
}

/** A paid file: rename what the buyer's download is called, move it up the list, or remove it. */
export async function shopFileAction(formData: FormData) {
  const id = parseNum(formData.get("fileId")); const op = str(formData.get("op")); const productId = parseNum(formData.get("productId"));
  await adminAction("products", "product_file", op, async () => {
    const f = await db.query.productFiles.findFirst({ where: eq(productFiles.id, id) }); if (!f || f.productId !== productId) throw new Error("File not found");
    if (op === "delete") { await db.delete(productFiles).where(eq(productFiles.id, f.id)); await deleteObject(f.storageKey).catch(() => {}); }
    else if (op === "rename") { const name = str(formData.get("name")).replace(/[\\/]/g, "-").slice(0, 160); if (!name) throw new Error("Give the file a name"); await db.update(productFiles).set({ name, updatedAt: new Date() }).where(eq(productFiles.id, f.id)); }
    else if (op === "top") await db.update(productFiles).set({ sort: sql`(select coalesce(min(${productFiles.sort}), 0) - 1 from ${productFiles} where ${productFiles.productId} = ${f.productId})`, updatedAt: new Date() }).where(eq(productFiles.id, f.id));
    else throw new Error("Unknown action");
    return f;
  }, { back: editPath(productId), ok: op === "delete" ? "File removed" : "File updated", entityId: (f) => f.id, revalidate: REVAL });
}

/** An order: send the download email again, close its downloads, or reopen them. */
export async function orderAction(formData: FormData) {
  const id = parseNum(formData.get("orderId")); const op = str(formData.get("op"));
  await adminAction("products", "order", op, async () => {
    const o = await db.query.orders.findFirst({ where: eq(orders.id, id) }); if (!o) throw new Error("Order not found");
    if (op === "resend") { const r = await deliverOrder(o.id); if (!r.sent) throw new Error(`Not sent: ${r.reason}`); return "Download email sent again"; }
    if (op === "close") { await db.update(orders).set({ status: "refunded", refundedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, o.id)); return "Downloads closed for this order"; }
    if (op === "reopen") { await db.update(orders).set({ status: "paid", refundedAt: null, updatedAt: new Date() }).where(eq(orders.id, o.id)); return "Downloads reopened"; }
    if (op === "reset") { await db.update(orders).set({ downloads: {}, updatedAt: new Date() }).where(eq(orders.id, o.id)); return "Download counts reset"; }
    throw new Error("Unknown action");
  }, { back: "/admin/orders", ok: (m) => m, entityId: () => id, revalidate: ["/admin/orders"] });
}

/** Keep the product's star line (shown on cards) in step with its approved reviews. */
async function refreshRating(productId: number) {
  const rows = await db.select({ rating: productReviews.rating }).from(productReviews).where(and(eq(productReviews.productId, productId), eq(productReviews.status, "approved")));
  const s = summarizeRatings(rows.map((r) => r.rating));
  await db.update(products).set({ reviews: `(${s.count})`, rating: s.count ? s.average.toFixed(1) : "—", updatedAt: new Date() }).where(eq(products.id, productId));
}

export async function reviewAction(formData: FormData) {
  const id = parseNum(formData.get("reviewId")); const op = str(formData.get("op"));
  await adminAction("products", "review", op, async () => {
    const r = await db.query.productReviews.findFirst({ where: eq(productReviews.id, id) }); if (!r) throw new Error("Review not found");
    if (op === "approve" || op === "hide") await db.update(productReviews).set({ status: op === "approve" ? "approved" : "hidden", updatedAt: new Date() }).where(eq(productReviews.id, r.id));
    else if (op === "delete") await db.delete(productReviews).where(eq(productReviews.id, r.id));
    else throw new Error("Unknown action");
    await refreshRating(r.productId);
    return r;
  }, { back: "/admin/orders?tab=reviews", ok: op === "approve" ? "Review approved and shown on the product page" : op === "hide" ? "Review hidden" : "Review deleted", entityId: (r) => r.id, revalidate: REVAL });
}
