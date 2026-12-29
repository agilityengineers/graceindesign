import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, products, productFiles, productReviews, type Product } from "@/lib/db";
import { getMediaMap, resolveImg } from "./media";
import { OWN_RETAILER, checkoutLink, formatCents, isCheckoutUrl, savingsLabel, summarizeRatings, shopPath, type RatingSummary } from "@/lib/store";

/** A product sold here, ready for a page: images resolved, price formatted, rating summarised. */
export type ShopProduct = {
  id: number; slug: string; href: string; title: string; description: string; longDescription: string; category: string; tag: string; type: string;
  priceCents: number | null; price: string; compareAt: string; savings: string;
  img: string; images: string[]; featured: boolean; buyUrl: string; bundleOf: number[]; rating: RatingSummary;
};

function toShop(p: Product, map: Awaited<ReturnType<typeof getMediaMap>>, ratings: number[]): ShopProduct {
  const img = p.imageUrl ? resolveImg(map, p.imageUrl) : "";
  const extra = (p.images || []).filter(Boolean).map((u) => resolveImg(map, u));
  return {
    id: p.id, slug: p.slug!, href: shopPath(p.slug!), title: p.title, description: p.description || "", longDescription: p.longDescription || "", category: p.category, tag: p.tag || "", type: p.type || "Digital download",
    priceCents: p.priceCents, price: formatCents(p.priceCents), compareAt: p.compareAtCents && p.priceCents && p.compareAtCents > p.priceCents ? formatCents(p.compareAtCents) : "", savings: savingsLabel(p.priceCents, p.compareAtCents),
    img, images: [img, ...extra].filter(Boolean), featured: p.featured, buyUrl: p.priceCents != null && isCheckoutUrl(p.checkoutUrl) ? checkoutLink(p.checkoutUrl!, p.id) : "", bundleOf: p.bundleOf || [], rating: summarizeRatings(ratings),
  };
}

/** Every visible product sold here, in the admin's order. */
export const getShopProducts = cache(async (): Promise<ShopProduct[]> => {
  const [rows, map] = await Promise.all([db.select().from(products).where(and(eq(products.retailer, OWN_RETAILER), eq(products.isActive, true), isNotNull(products.slug))).orderBy(asc(products.sort), asc(products.id)), getMediaMap()]);
  if (rows.length === 0) return [];
  const reviews = await db.select({ productId: productReviews.productId, rating: productReviews.rating }).from(productReviews).where(and(eq(productReviews.status, "approved"), inArray(productReviews.productId, rows.map((r) => r.id))));
  return rows.map((p) => toShop(p, map, reviews.filter((r) => r.productId === p.id).map((r) => r.rating)));
});

/** One product by its address. `includeHidden` lets a signed-in editor preview a product before it is shown. */
export const getShopProduct = cache(async (slug: string, includeHidden = false): Promise<(ShopProduct & { hidden: boolean }) | null> => {
  const p = await db.query.products.findFirst({ where: and(eq(products.retailer, OWN_RETAILER), eq(products.slug, slug)) });
  if (!p || (!p.isActive && !includeHidden)) return null;
  const [map, reviews] = await Promise.all([getMediaMap(), db.select({ rating: productReviews.rating }).from(productReviews).where(and(eq(productReviews.productId, p.id), eq(productReviews.status, "approved")))]);
  return { ...toShop(p, map, reviews.map((r) => r.rating)), hidden: !p.isActive };
});

export async function getApprovedReviews(productId: number) {
  return db.select({ id: productReviews.id, name: productReviews.name, rating: productReviews.rating, title: productReviews.title, body: productReviews.body, createdAt: productReviews.createdAt }).from(productReviews).where(and(eq(productReviews.productId, productId), eq(productReviews.status, "approved"))).orderBy(desc(productReviews.createdAt)).limit(100);
}

/** Names and sizes only (never the storage key): the "What you get" list on a product page. */
export async function getIncludedFiles(productIds: number[]) {
  if (productIds.length === 0) return [];
  return db.select({ id: productFiles.id, productId: productFiles.productId, name: productFiles.name, size: productFiles.size }).from(productFiles).where(inArray(productFiles.productId, productIds)).orderBy(asc(productFiles.sort), asc(productFiles.id));
}

/** Whether the shop has anything to show: the menu and footer only link to it once it does. */
export const shopIsOpen = cache(async (): Promise<boolean> => {
  try { return !!(await db.query.products.findFirst({ columns: { id: true }, where: and(eq(products.retailer, OWN_RETAILER), eq(products.isActive, true), isNotNull(products.slug)) })); }
  catch { return false; }
});
