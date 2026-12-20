import "server-only";
import { eq } from "drizzle-orm";
import { db, media } from "@/lib/db";
import { putObject, deleteObject, mimeFromName, safeKey } from "@/lib/server/storage";

import { mediaUploadError } from "@/lib/upload-limits";

export type MediaUploadOpts = { folder: string; usedOn?: string[]; slot?: string | null; alt?: string | null; userId?: number | null; subject?: string | null; /** Swap the file behind this library entry, keeping its slot, alt text and every page that uses it. */ replaceMediaId?: number | null };

/** Store an uploaded file and register it in the media library. Returns the served URL. */
export async function uploadToMedia(file: File, opts: MediaUploadOpts) {
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file first");
  return storeMediaBytes(Buffer.from(await file.arrayBuffer()), { name: file.name, type: file.type }, opts);
}

/** The same, for bytes that are already in hand (a file that arrived in pieces — see /api/admin/upload). */
export async function storeMediaBytes(bytes: Buffer, file: { name: string; type: string }, opts: MediaUploadOpts) {
  const mime = file.type || mimeFromName(file.name);
  const error = mediaUploadError({ name: file.name, type: mime, size: bytes.length });
  if (error) throw new Error(error === "Choose a file first" ? error : `${file.name}: ${error.replace(/^F/, "f")}`);
  const replacing = opts.replaceMediaId ? await db.query.media.findFirst({ where: eq(media.id, opts.replaceMediaId) }) : null;
  if (opts.replaceMediaId && !replacing) throw new Error("Media not found");
  const key = `${opts.folder.replace(/^\/+|\/+$/g, "")}/${Date.now()}-${safeKey(file.name)}`;
  const { url, key: storedKey } = await putObject(key, bytes);
  const fresh = { url, storageKey: storedKey, mime, size: bytes.length, name: file.name, source: "upload" as const, updatedAt: new Date() };
  if (replacing) {
    await db.update(media).set(fresh).where(eq(media.id, replacing.id));
    if (replacing.storageKey && replacing.storageKey !== storedKey) await deleteObject(replacing.storageKey).catch(() => {});
    return { url, id: replacing.id, key: storedKey };
  }
  if (opts.slot) {
    // Replacing a slot: point the existing media row at the new file so every page using media://slot updates.
    const existing = await db.query.media.findFirst({ where: eq(media.slot, opts.slot) });
    if (existing) { await db.update(media).set(fresh).where(eq(media.id, existing.id)); return { url, id: existing.id, key: storedKey }; }
  }
  const [row] = await db.insert(media).values({ name: file.name, url, storageKey: storedKey, mime, size: bytes.length, alt: opts.alt ?? null, slot: opts.slot ?? null, subject: opts.subject ?? null, usedOn: opts.usedOn ?? [], source: "upload" }).returning();
  return { url, id: row.id, key: storedKey };
}
