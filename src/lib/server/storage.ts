/**
 * Media storage. Three places a file can live, tried in this order:
 *
 *   1. Cloudflare R2, once its keys are set (docs/cloudflare-storage.md). Two buckets: a private one for
 *      client files, paid downloads and uploads in progress, and an optional public one for site images
 *      and video, which browsers then read straight from Cloudflare's network.
 *   2. Replit Object Storage, where everything lived before R2.
 *   3. The local filesystem, for development.
 *
 * Moving house without closing the shop: with R2 switched on, new files go to R2, and a file that is
 * still only in the old store is read from there and copied across on the way out. `npm run
 * media:to-r2` moves the rest in one go.
 *
 * Files are addressed as /api/media/<key> whichever store holds them, so stored links never change.
 * Keys under leads/ and projects/ are private there (see src/lib/media-access.ts), store/ is never
 * served there at all, and everything else is public.
 */
import fs from "fs/promises";
import path from "path";
import { env } from "@/lib/env";
import { safeKey, isPublicStorageKey, PUBLIC_CACHE_CONTROL } from "@/lib/media-access";
import { signHeaders, presignUrl, payloadHash, attachmentDisposition, EMPTY_SHA256, type S3Credentials, type S3Target } from "@/lib/r2-sign";

export { safeKey };

const LOCAL_DIR = path.join(process.cwd(), ".data", "uploads");

type StorageClient = {
  uploadFromBytes(key: string, bytes: Buffer): Promise<{ ok: boolean; error?: unknown }>;
  downloadAsBytes(key: string): Promise<{ ok: boolean; value?: Buffer[]; error?: unknown }>;
  delete(key: string): Promise<{ ok: boolean; error?: unknown }>;
  list(opts?: { prefix?: string }): Promise<{ ok: boolean; value?: { name: string }[]; error?: unknown }>;
};

let replitClient: StorageClient | null | undefined;
async function getReplit(): Promise<StorageClient | null> {
  if (replitClient !== undefined) return replitClient;
  if (!env.isReplit && !env.objectStorageBucket) { replitClient = null; return null; }
  try {
    const mod: any = await import("@replit/object-storage");
    replitClient = new mod.Client(env.objectStorageBucket ? { bucketId: env.objectStorageBucket } : undefined) as StorageClient;
  } catch (e) {
    console.warn("Replit Object Storage unavailable, using local filesystem", (e as Error).message);
    replitClient = null;
  }
  return replitClient;
}

/** Where a key lives on the local filesystem; refuses anything that would resolve outside the uploads folder. */
function localPath(k: string) {
  const file = path.resolve(LOCAL_DIR, k);
  if (!file.startsWith(LOCAL_DIR + path.sep)) throw new Error("Bad storage key");
  return file;
}

// --- Cloudflare R2 ---------------------------------------------------------------

export function r2Ready() { const r = env.r2; return !!(r.accountId && r.accessKeyId && r.secretAccessKey && r.bucket); }
/** Site images and video are read straight from Cloudflare only when the public bucket and its address are both set. */
export function r2PublicReady() { return r2Ready() && !!(env.r2.publicBucket && env.r2.publicUrl); }
export type StorageBackend = "r2" | "replit" | "local";
export function storageBackend(): StorageBackend { return r2Ready() ? "r2" : env.isReplit || env.objectStorageBucket ? "replit" : "local"; }

const r2Creds = (): S3Credentials => ({ accessKeyId: env.r2.accessKeyId, secretAccessKey: env.r2.secretAccessKey });
const r2Target = (): S3Target => ({ host: `${env.r2.accountId}.r2.cloudflarestorage.com`, region: "auto" });
/** Site content goes to the public bucket when there is one; everything else (and everything, when there isn't) to the private bucket. */
export function r2BucketFor(key: string) { return env.r2.publicBucket && isPublicStorageKey(key) ? env.r2.publicBucket : env.r2.bucket; }

async function r2Request(method: string, bucket: string, key: string, body?: Buffer, extra: Record<string, string> = {}) {
  const target = r2Target();
  const objectPath = `/${bucket}/${key}`;
  const headers = signHeaders({ method, path: objectPath, headers: extra, bodyHash: body ? payloadHash(body) : EMPTY_SHA256, creds: r2Creds(), target });
  const url = `https://${target.host}${objectPath.split("/").map(encodeURIComponent).join("/")}`;
  return fetch(url, { method, headers, body: body ? new Uint8Array(body) : undefined, cache: "no-store" });
}
/**
 * What R2 stores alongside a file and repeats to browsers. Public files are read straight from Cloudflare, so
 * the "keep this for a year" note has to travel with them. Safe because an upload's name carries its timestamp:
 * a replacement always gets a new address. Left unset, fetch's own `cache: "no-store"` would be sent, and stored,
 * as "no-cache", and every visitor would re-check every image on every page.
 */
function storedHeaders(key: string): Record<string, string> {
  const type = { "content-type": mimeFromName(key) };
  return isPublicStorageKey(key) ? { ...type, "cache-control": PUBLIC_CACHE_CONTROL } : type;
}
/** Rewrites what is stored alongside a file by copying it onto itself inside R2; the bytes never leave Cloudflare. */
async function r2Relabel(key: string) {
  const bucket = r2BucketFor(key);
  const source = `/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const res = await r2Request("PUT", bucket, key, undefined, { ...storedHeaders(key), "x-amz-copy-source": source, "x-amz-metadata-directive": "REPLACE" });
  const text = await res.text();
  // S3-style copies can report a failure inside a 200 answer.
  if (!res.ok || text.includes("<Error>")) throw new Error(`Cloudflare R2 relabel failed (${res.status}): ${text.slice(0, 200)}`);
}
async function r2Put(key: string, bytes: Buffer) {
  const res = await r2Request("PUT", r2BucketFor(key), key, bytes, storedHeaders(key));
  if (!res.ok) throw new Error(`Cloudflare R2 upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  if (isPublicStorageKey(key)) rememberInR2(key);
}
async function r2Get(key: string): Promise<Buffer | null> {
  const res = await r2Request("GET", r2BucketFor(key), key);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudflare R2 read failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// Keys known to be in the public bucket, so a page of thirty images doesn't ask Cloudflare thirty times
// whether each one has arrived. Only "yes" is remembered: a file can appear in R2 but never quietly vanish.
const inR2 = new Set<string>();
function rememberInR2(key: string) { if (inR2.size > 20000) inR2.clear(); inR2.add(key); }

/**
 * The Cloudflare address of a public file, or null when it should still be served through the site:
 * R2 isn't set up, the key is private, or the file hasn't been copied to R2 yet.
 */
export async function publicFileUrl(key: string): Promise<string | null> {
  const k = safeKey(key);
  if (!r2PublicReady() || !isPublicStorageKey(k)) return null;
  if (!inR2.has(k)) {
    try { const res = await r2Request("HEAD", env.r2.publicBucket, k); if (!res.ok) return null; } catch { return null; }
    rememberInR2(k);
  }
  return `${env.r2.publicUrl}/${k.split("/").map(encodeURIComponent).join("/")}`;
}

// One size for everything keeps the count of resized versions (what Cloudflare meters) at one per photo.
// `format=auto` sends WebP or AVIF to browsers that read them; `onerror=redirect` falls back to the original.
const RESIZE_OPTIONS = "width=2000,fit=scale-down,quality=82,format=auto,onerror=redirect";

/**
 * Where a page should load a public file from. With R2_IMAGE_RESIZE on, photos go through Cloudflare's
 * resizer, which leaves the original in the bucket untouched; everything else gets its plain address.
 */
export async function publicImageUrl(key: string): Promise<string | null> {
  const direct = await publicFileUrl(key);
  if (!direct || !env.r2.imageResize || !/\.(jpe?g|png|webp)$/i.test(key)) return direct;
  return `${env.r2.publicUrl}/cdn-cgi/image/${RESIZE_OPTIONS}${direct.slice(env.r2.publicUrl.length)}`;
}

/**
 * A link that downloads one private file straight from Cloudflare under the given name, valid for
 * `seconds`. Null when R2 isn't set up; the caller then streams the file through the site instead.
 */
export function signedDownloadUrl(key: string, filename: string, seconds = 300): string | null {
  if (!r2Ready()) return null;
  const k = safeKey(key);
  return presignUrl({ path: `/${r2BucketFor(k)}/${k}`, query: { "response-content-disposition": attachmentDisposition(filename), "response-content-type": mimeFromName(filename) }, expires: seconds, creds: r2Creds(), target: r2Target() });
}

// --- The older stores ------------------------------------------------------------

async function legacyGet(k: string): Promise<Buffer | null> {
  const client = await getReplit();
  if (client) {
    const res = await client.downloadAsBytes(k);
    if (!res.ok || !res.value) return null;
    return Buffer.concat(res.value);
  }
  try { return await fs.readFile(localPath(k)); } catch { return null; }
}
async function legacyDelete(k: string) {
  const client = await getReplit();
  if (client) { await client.delete(k); return; }
  try { await fs.unlink(localPath(k)); } catch { /* ignore */ }
}

/** Every key in Replit Object Storage (or the local folder), for the one-off move to R2. */
export async function listLegacyKeys(): Promise<string[]> {
  const client = await getReplit();
  if (client) { const res = await client.list(); if (!res.ok) throw new Error(`Could not list Replit Object Storage: ${String(res.error)}`); return (res.value || []).map((o) => o.name); }
  const out: string[] = [];
  const walk = async (dir: string) => { for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, e.name); if (e.isDirectory()) await walk(p); else out.push(path.relative(LOCAL_DIR, p).split(path.sep).join("/")); } };
  await walk(LOCAL_DIR);
  return out;
}

/**
 * Copy one file from the old store to R2 unless it is already there. A public file that is there without the
 * year-long cache note (copied before the note existed) has it corrected in place. Used by scripts/media-to-r2.ts.
 */
export async function copyLegacyToR2(key: string): Promise<"copied" | "relabeled" | "already there" | "missing"> {
  if (!r2Ready()) throw new Error("Cloudflare R2 is not set up (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)");
  const k = safeKey(key);
  const head = await r2Request("HEAD", r2BucketFor(k), k);
  if (head.ok) {
    if (!isPublicStorageKey(k) || head.headers.get("cache-control") === PUBLIC_CACHE_CONTROL) return "already there";
    await r2Relabel(k);
    return "relabeled";
  }
  const bytes = await legacyGet(k);
  if (!bytes) return "missing";
  await r2Put(k, bytes);
  return "copied";
}

// --- What the rest of the site calls -----------------------------------------------

export async function putObject(key: string, bytes: Buffer): Promise<{ key: string; url: string }> {
  const k = safeKey(key);
  if (r2Ready()) await r2Put(k, bytes);
  else {
    const client = await getReplit();
    if (client) {
      const res = await client.uploadFromBytes(k, bytes);
      if (!res.ok) throw new Error(`Object storage upload failed: ${String(res.error)}`);
    } else {
      const file = localPath(k);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, bytes);
    }
  }
  return { key: k, url: `/api/media/${k}` };
}

export async function getObject(key: string): Promise<Buffer | null> {
  const k = safeKey(key);
  if (!r2Ready()) return legacyGet(k);
  const found = await r2Get(k);
  if (found) return found;
  // Not in R2 yet: read it from where it used to live and carry it across, so the next request finds it there.
  const old = await legacyGet(k);
  if (old && !k.startsWith("uploads-tmp/")) await r2Put(k, old).catch((e) => console.warn(`[storage] could not copy ${k} to R2:`, (e as Error).message));
  return old;
}

export async function deleteObject(key: string) {
  const k = safeKey(key);
  if (r2Ready()) { inR2.delete(k); await r2Request("DELETE", r2BucketFor(k), k).catch(() => {}); }
  // Also clear any copy left in the old store, or a deleted file would come back through the read fallback.
  await legacyDelete(k).catch(() => {});
}

export function mimeFromName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  return ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", pdf: "application/pdf", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", avif: "image/avif", ics: "text/calendar", zip: "application/zip", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", epub: "application/epub+zip", mp3: "audio/mpeg", csv: "text/csv", txt: "text/plain" } as Record<string, string>)[ext || ""] || "application/octet-stream";
}
