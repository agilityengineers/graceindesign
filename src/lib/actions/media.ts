"use server";
import { eq } from "drizzle-orm";
import { db, media } from "@/lib/db";
import { adminAction, backTo } from "./_util";
import { str, strOrNull, parseNum } from "@/lib/utils";
import { putObject, deleteObject } from "@/lib/server/storage";
import { generateImage } from "@/lib/server/magnific";

const REVAL = ["/admin/content/media", "/", "/about", "/services", "/healthy-home-resources", "/healthy-home-resources/home-health-series", "/caribbean-connection", "/news"];

export async function mediaAction(formData: FormData) {
  const id = parseNum(formData.get("mediaId")); const op = str(formData.get("op")); const back = backTo(formData, "/admin/content/media");
  await adminAction("media", "media", op, async () => {
    const m = await db.query.media.findFirst({ where: eq(media.id, id) }); if (!m) throw new Error("Media not found");
    if (op === "delete") { if (m.storageKey) await deleteObject(m.storageKey).catch(() => {}); await db.delete(media).where(eq(media.id, id)); }
    else if (op === "update") await db.update(media).set({ name: str(formData.get("name")) || m.name, alt: strOrNull(formData.get("alt")), slot: strOrNull(formData.get("slot")), updatedAt: new Date() }).where(eq(media.id, id));
    return id;
  }, { back, ok: op === "delete" ? "Media deleted" : "Media updated", entityId: () => id, revalidate: REVAL });
}
export async function generateMedia(formData: FormData) {
  await adminAction("media", "media", "generate", async () => {
    const prompt = str(formData.get("prompt")); if (!prompt) throw new Error("Describe the image you want");
    const slot = strOrNull(formData.get("slot"));
    const aspect = str(formData.get("aspect")) || "16:9";
    const { bytes, mime, creationId } = await generateImage({ prompt, aspect });
    const key = `generated/${Date.now()}-${(slot || "image").replace(/[^a-zA-Z0-9._-]/g, "_")}.png`;
    const { url, key: storedKey } = await putObject(key, bytes);
    const existing = slot ? await db.query.media.findFirst({ where: eq(media.slot, slot) }) : null;
    if (existing) { await db.update(media).set({ url, storageKey: storedKey, mime, size: bytes.length, source: "magnific", magnificCreationId: creationId, subject: prompt, updatedAt: new Date() }).where(eq(media.id, existing.id)); return existing.id; }
    const [row] = await db.insert(media).values({ name: `${slot || "generated"}.png`, url, storageKey: storedKey, mime, size: bytes.length, slot, subject: prompt, aspect, source: "magnific", magnificCreationId: creationId }).returning();
    return row.id;
  }, { back: "/admin/content/media", ok: "Image generated and saved", entityId: (id) => id, revalidate: REVAL });
}
