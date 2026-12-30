/**
 * The storage layer with Cloudflare R2 switched on (src/lib/server/storage.ts), run against a stand-in
 * for R2: `fetch` is replaced by an in-memory bucket store that refuses any request without a signature.
 * Checks which bucket each kind of file goes to, that reads fall back to the old store and copy across,
 * and that public and paid files get the right kind of address. Run: npm run test:store
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.R2_ACCOUNT_ID = "acct123"; process.env.R2_ACCESS_KEY_ID = "AKIDEXAMPLE"; process.env.R2_SECRET_ACCESS_KEY = "secretexample";
process.env.R2_BUCKET = "gid-private"; process.env.R2_PUBLIC_BUCKET = "gid-media"; process.env.R2_PUBLIC_URL = "https://media.example.com/";
delete process.env.REPL_ID; delete process.env.REPLIT_DEV_DOMAIN; delete process.env.REPLIT_DOMAINS; delete process.env.REPLIT_OBJECT_STORAGE_BUCKET;

const HOST = "https://acct123.r2.cloudflarestorage.com";
const buckets = new Map<string, Buffer>(); // "bucket/key" → bytes
const calls: string[] = [];
const cacheNotes = new Map<string, string | null>(); // "bucket/key" → the cache-control stored with it
const copies: string[] = []; let refuseCopies = false; // in-bucket copies asked for, by source

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input)); const method = (init?.method || "GET").toUpperCase();
  assert.equal(url.origin, HOST, "requests go to the account's R2 endpoint");
  const headers = new Headers(init?.headers);
  assert.match(headers.get("authorization") || "", /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request,SignedHeaders=[a-z0-9;-]+,Signature=[0-9a-f]{64}$/, "every request is signed");
  assert.match(headers.get("x-amz-content-sha256") || "", /^[0-9a-f]{64}$/);
  const id = decodeURIComponent(url.pathname.slice(1));
  calls.push(`${method} ${id}`);
  if (method === "PUT" && headers.has("x-amz-copy-source")) {
    copies.push(decodeURIComponent(headers.get("x-amz-copy-source")!)); assert.equal(headers.get("x-amz-metadata-directive"), "REPLACE");
    if (refuseCopies) return new Response("<Error><Code>InternalError</Code></Error>", { status: 200 });
    cacheNotes.set(id, headers.get("cache-control")); return new Response("<CopyObjectResult/>", { status: 200 });
  }
  if (method === "PUT") { cacheNotes.set(id, headers.get("cache-control")); if (headers.has("cache-control")) assert.match(headers.get("authorization")!, /SignedHeaders=[^,]*cache-control/, "the cache note is covered by the signature"); buckets.set(id, Buffer.from(init!.body as Uint8Array)); return new Response(null, { status: 200 }); }
  if (method === "DELETE") { buckets.delete(id); return new Response(null, { status: 204 }); }
  const hit = buckets.get(id);
  if (!hit) return new Response(method === "HEAD" ? null : "<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
  const note = cacheNotes.get(id);
  return new Response(method === "HEAD" ? null : new Uint8Array(hit), { status: 200, headers: note ? { "cache-control": note } : {} });
}) as typeof fetch;

// Loaded after the settings above are in place (the storage module reads them once, on import).
let storage: typeof import("../src/lib/server/storage");
test.before(async () => { storage = await import("../src/lib/server/storage"); });
const localDir = path.join(process.cwd(), ".data", "uploads");
const stamp = `t${Date.now()}`;

test("R2 is recognised as the store, with a public side", () => {
  assert.equal(storage.storageBackend(), "r2");
  assert.ok(storage.r2Ready() && storage.r2PublicReady());
});

test("site images go to the public bucket; client files, paid files and upload pieces to the private one", async () => {
  await storage.putObject(`library/${stamp}-hero.jpg`, Buffer.from("img"));
  await storage.putObject(`store/files/7/${stamp}-guide.pdf`, Buffer.from("paid"));
  await storage.putObject(`leads/3/${stamp}-plan.pdf`, Buffer.from("client"));
  await storage.putObject(`uploads-tmp/1/${stamp}/0`, Buffer.from("piece"));
  assert.ok(buckets.has(`gid-media/library/${stamp}-hero.jpg`));
  assert.ok(buckets.has(`gid-private/store/files/7/${stamp}-guide.pdf`));
  assert.ok(buckets.has(`gid-private/leads/3/${stamp}-plan.pdf`));
  assert.ok(buckets.has(`gid-private/uploads-tmp/1/${stamp}/0`));
  assert.equal([...buckets.keys()].filter((k) => k.startsWith("gid-media/")).length, 1, "nothing private ever lands in the public bucket");
});

test("a stored file reads back the same", async () => {
  assert.equal((await storage.getObject(`store/files/7/${stamp}-guide.pdf`))?.toString(), "paid");
  assert.equal(await storage.getObject(`library/${stamp}-missing.jpg`), null);
});

test("a public file gets its Cloudflare address; a private one never does", async () => {
  assert.equal(await storage.publicFileUrl(`library/${stamp}-hero.jpg`), `https://media.example.com/library/${stamp}-hero.jpg`);
  assert.equal(await storage.publicFileUrl(`store/files/7/${stamp}-guide.pdf`), null);
  assert.equal(await storage.publicFileUrl(`leads/3/${stamp}-plan.pdf`), null);
  assert.equal(await storage.publicFileUrl(`library/${stamp}-not-copied-yet.jpg`), null, "a file that hasn't reached R2 is still served through the site");
});

test("public files are stored with a year-long cache note; private ones with none", () => {
  assert.equal(cacheNotes.get(`gid-media/library/${stamp}-hero.jpg`), "public, max-age=31536000, immutable");
  for (const key of [`store/files/7/${stamp}-guide.pdf`, `leads/3/${stamp}-plan.pdf`, `uploads-tmp/1/${stamp}/0`]) assert.equal(cacheNotes.get(`gid-private/${key}`), null, key);
});

test("photos go through Cloudflare's resizer only when it is switched on; nothing else ever does", async () => {
  const { env } = await import("../src/lib/env");
  const hero = `library/${stamp}-hero.jpg`; const guide = `library/${stamp}-guide.pdf`; const film = `library/${stamp}-film.mp4`;
  await storage.putObject(guide, Buffer.from("pdf")); await storage.putObject(film, Buffer.from("mp4"));
  assert.equal(env.r2.imageResize, false, "off unless asked for");
  assert.equal(await storage.publicImageUrl(hero), `https://media.example.com/${hero}`);
  env.r2.imageResize = true;
  try {
    assert.equal(await storage.publicImageUrl(hero), `https://media.example.com/cdn-cgi/image/width=2000,fit=scale-down,quality=82,format=auto,onerror=redirect/${hero}`);
    assert.equal(await storage.publicImageUrl(guide), `https://media.example.com/${guide}`);
    assert.equal(await storage.publicImageUrl(film), `https://media.example.com/${film}`);
    assert.equal(await storage.publicImageUrl(`leads/3/${stamp}-plan.pdf`), null, "client files never get a public address");
    assert.equal(await storage.publicImageUrl(`leads/photos/${stamp}.jpg`), null, "nor do consultation photos");
    assert.equal(await storage.publicImageUrl(`library/${stamp}-not-copied-yet.jpg`), null);
  } finally { env.r2.imageResize = false; }
});

test("a paid file gets a short-lived signed link to the private bucket, named for the buyer", () => {
  const url = new URL(storage.signedDownloadUrl(`store/files/7/${stamp}-guide.pdf`, "Bathroom Guide.pdf", 300)!);
  assert.equal(url.origin, HOST);
  assert.equal(url.pathname, `/gid-private/store/files/7/${stamp}-guide.pdf`);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  assert.match(url.searchParams.get("response-content-disposition") || "", /^attachment; filename="Bathroom Guide\.pdf"/);
  assert.equal(url.searchParams.get("response-content-type"), "application/pdf");
  assert.match(url.searchParams.get("X-Amz-Signature") || "", /^[0-9a-f]{64}$/);
});

test("a file still in the old store is served from there and carried across to R2", async () => {
  const key = `library/${stamp}-old.png`;
  fs.mkdirSync(path.join(localDir, "library"), { recursive: true });
  fs.writeFileSync(path.join(localDir, key), "from the old store");
  try {
    assert.equal((await storage.getObject(key))?.toString(), "from the old store");
    assert.equal(buckets.get(`gid-media/${key}`)?.toString(), "from the old store", "copied to R2 on the way out");
    assert.equal(await storage.copyLegacyToR2(key), "already there");
    assert.equal(await storage.copyLegacyToR2(`library/${stamp}-nowhere.png`), "missing");
    assert.ok((await storage.listLegacyKeys()).includes(key));
    await storage.deleteObject(key);
    assert.ok(!buckets.has(`gid-media/${key}`) && !fs.existsSync(path.join(localDir, key)), "deleting removes both copies, so the file can't come back");
  } finally { fs.rmSync(path.join(localDir, key), { force: true }); }
});

test("the move script corrects a public file stored without the cache note, once, without sending it again", async () => {
  const key = `library/${stamp}-early-copy.png`;
  buckets.set(`gid-media/${key}`, Buffer.from("already copied")); cacheNotes.set(`gid-media/${key}`, "no-cache");
  refuseCopies = true;
  await assert.rejects(storage.copyLegacyToR2(key), /relabel failed/, "a failure hidden in a 200 answer is still a failure");
  refuseCopies = false; copies.length = 0;
  assert.equal(await storage.copyLegacyToR2(key), "relabeled");
  assert.deepEqual(copies, [`/gid-media/${key}`], "copied onto itself inside R2");
  assert.equal(cacheNotes.get(`gid-media/${key}`), "public, max-age=31536000, immutable");
  assert.equal(buckets.get(`gid-media/${key}`)?.toString(), "already copied");
  assert.equal(await storage.copyLegacyToR2(key), "already there");
  assert.equal(await storage.copyLegacyToR2(`leads/3/${stamp}-plan.pdf`), "already there", "private files are left alone");
});

test("half-finished uploads are never copied across", async () => {
  const key = `uploads-tmp/9/${stamp}/0`;
  fs.mkdirSync(path.dirname(path.join(localDir, key)), { recursive: true });
  fs.writeFileSync(path.join(localDir, key), "piece");
  try { await storage.getObject(key); assert.ok(!buckets.has(`gid-private/${key}`)); }
  finally { fs.rmSync(path.join(localDir, "uploads-tmp", "9"), { recursive: true, force: true }); }
});
