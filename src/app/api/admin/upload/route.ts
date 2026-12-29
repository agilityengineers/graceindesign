import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCurrentUser, can, type Area } from "@/lib/auth/session";
import { audit } from "@/lib/server/audit";
import { putObject, getObject, deleteObject } from "@/lib/server/storage";
import { storeMediaBytes } from "@/lib/server/media-upload";
import { isUploadId, isUploadPartIndex, uploadPartKey, uploadPartCount, uploadMaxBytes, UPLOAD_PART_BYTES, PRODUCT_FILE_UPLOAD_MAX_MB } from "@/lib/upload-limits";
import { eq, sql } from "drizzle-orm";
import { db, products, productFiles } from "@/lib/db";
import { safeKey, mimeFromName } from "@/lib/server/storage";
import { deliverWaitingOrders } from "@/lib/server/store";
import { OWN_RETAILER, productFileKey } from "@/lib/store";
export const dynamic = "force-dynamic";
// Joining a 100 MB file reads every piece back from storage and writes the whole file once.
export const maxDuration = 300;

/**
 * Uploads in pieces, for files too big for one request (the host refuses anything over about 32 MB).
 *
 *   PUT  /api/admin/upload?id=<uuid>&index=<n>   body = the raw bytes of piece n (at most 8 MB)
 *   POST /api/admin/upload                       { id, name, type, size, parts, slot?, alt?, mediaId?, productId? }
 *
 * With `productId` the joined file becomes a paid download of that shop product: stored privately
 * under store/files/ (never in the media library, never served by /api/media) and listed in
 * product_files. Any orders that were waiting for the product's files are then delivered.
 *
 * Pieces wait in storage rather than in memory because the site can run as several copies at once,
 * and two pieces of one file may land on different copies. The POST joins them, files the result in
 * the media library exactly as a normal upload would, and clears the pieces away.
 */

// Anyone who edits content can add a file to the library; changing a slot or an existing entry needs the Media area.
const AREAS: Area[] = ["media", "pages", "services", "posts", "hero", "products", "social", "caribbean"];
const REVAL = ["/admin/content/media", "/", "/about", "/services", "/healthy-home-resources", "/healthy-home-resources/home-health-series", "/caribbean-connection", "/news"];
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function uploader(req: Request) {
  // A browser only sends this header from the admin's own script; another site can't add it without a CORS grant it doesn't have.
  if (req.headers.get("x-gid-upload") !== "1") return null;
  const user = await getCurrentUser();
  return user && AREAS.some((a) => can(user, a)) ? user : null;
}

export async function PUT(req: Request) {
  const user = await uploader(req);
  if (!user) return fail("Sign in to upload", 403);
  const q = new URL(req.url).searchParams;
  const id = q.get("id"); const index = Number(q.get("index") ?? NaN);
  if (!isUploadId(id) || !isUploadPartIndex(index)) return fail("Bad upload piece");
  if (Number(req.headers.get("content-length") || 0) > UPLOAD_PART_BYTES) return fail("Upload piece is too large", 413);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > UPLOAD_PART_BYTES) return fail("Bad upload piece");
  await putObject(uploadPartKey(user.id, id, index), bytes);
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const user = await uploader(req);
  if (!user) return fail("Sign in to upload", 403);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("Bad request"); }
  const { id, parts } = body;
  const name = typeof body.name === "string" ? body.name.slice(0, 200) : "";
  const type = typeof body.type === "string" ? body.type.slice(0, 100) : "";
  const size = Number(body.size);
  const slot = typeof body.slot === "string" && body.slot.trim() ? body.slot.trim() : null;
  const alt = typeof body.alt === "string" && body.alt.trim() ? body.alt.trim() : null;
  const mediaId = Number(body.mediaId) || null;
  const productId = Number(body.productId) || null;
  if (productId && !can(user, "products")) return fail("Your role can't add product files", 403);
  if (!isUploadId(id) || !name || !Number.isInteger(size) || size <= 0) return fail("Bad request");
  if (typeof parts !== "number" || parts !== uploadPartCount(size)) return fail("Bad request");
  if ((slot || mediaId) && !can(user, "media")) return fail("Your role can't replace library files", 403);
  const keys = Array.from({ length: parts }, (_, i) => uploadPartKey(user.id, id, i));
  const cleanUp = () => Promise.all(keys.map((k) => deleteObject(k).catch(() => {})));
  try {
    const maxBytes = productId ? PRODUCT_FILE_UPLOAD_MAX_MB * 1024 * 1024 : uploadMaxBytes({ name, type });
    if (size > maxBytes) throw new Error(`${name} is larger than ${maxBytes / 1024 / 1024} MB`);
    // One buffer of the final size, filled piece by piece, so the file is only held in memory once.
    const whole = Buffer.allocUnsafe(size);
    let at = 0;
    for (const key of keys) {
      const part = await getObject(key);
      if (!part || at + part.length > size) throw new Error("The upload didn't arrive complete — please try again");
      part.copy(whole, at); at += part.length;
    }
    if (at !== size) throw new Error("The upload didn't arrive complete — please try again");
    if (productId) {
      const product = await db.query.products.findFirst({ where: eq(products.id, productId) });
      if (!product || product.retailer !== OWN_RETAILER) throw new Error("That product isn't sold here");
      const stored = await putObject(productFileKey(productId, `${Date.now()}-${safeKey(name)}`), whole);
      const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(productFiles).where(eq(productFiles.productId, productId));
      const [file] = await db.insert(productFiles).values({ productId, name, storageKey: stored.key, mime: type || mimeFromName(name), size, sort: Number(n) }).returning();
      await cleanUp();
      await audit(user.id, "upload", "product_file", file.id);
      await deliverWaitingOrders(productId).catch((e) => console.error("[shop] could not deliver waiting orders:", (e as Error).message));
      for (const p of ["/admin/products", "/admin/orders", "/shop"]) revalidatePath(p, "layout");
      return NextResponse.json({ url: "", id: file.id });
    }
    const saved = await storeMediaBytes(whole, { name, type }, { folder: "library", slot, alt, userId: user.id, replaceMediaId: mediaId });
    await cleanUp();
    await audit(user.id, mediaId ? "replace" : "upload", "media", saved.id);
    for (const p of REVAL) revalidatePath(p, "layout");
    return NextResponse.json({ url: saved.url, id: saved.id });
  } catch (e) {
    await cleanUp();
    return fail(String((e as Error)?.message || e).slice(0, 200));
  }
}
