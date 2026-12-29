/**
 * AWS Signature Version 4 for S3-compatible storage (Cloudflare R2). Pure: only `crypto`, no network and
 * nothing from `next/*`, so `tsx --test tests/r2-sign.test.ts` can check it against AWS's published examples.
 *
 * Two ways to prove a request is ours. `signHeaders` stamps the request itself (the server uploading,
 * reading or deleting a file). `presignUrl` puts the stamp in the link, so a buyer's browser can fetch a
 * private file straight from Cloudflare for a few minutes without ever seeing a key: a ticket that
 * admits one named file until the time printed on it.
 */
import { createHash, createHmac } from "crypto";

export type S3Credentials = { accessKeyId: string; secretAccessKey: string };
export type S3Target = { host: string; region: string; service?: string };

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Uint8Array, data: string) => createHmac("sha256", key).update(data).digest();

export const EMPTY_SHA256 = sha256("");
export const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD";
export function payloadHash(body: Uint8Array | string) { return sha256(body); }

/** RFC 3986 encoding as S3 expects it: everything but A–Z a–z 0–9 - _ . ~ is escaped; `/` survives only in a path. */
export function uriEncode(value: string, keepSlash = false) {
  const out = encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return keepSlash ? out.replace(/%2F/g, "/") : out;
}

/** `/bucket/folder/file name.pdf` → `/bucket/folder/file%20name.pdf`. */
export function canonicalPath(path: string) { return uriEncode(path.startsWith("/") ? path : `/${path}`, true); }

export function canonicalQuery(query: Record<string, string>) {
  return Object.keys(query).sort().map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`).join("&");
}

/** 20130524T000000Z and 20130524 for a date. */
export function amzDates(now: Date) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return { stamp, day: stamp.slice(0, 8) };
}

function signature(creds: S3Credentials, target: S3Target, day: string, stamp: string, canonicalRequest: string) {
  const service = target.service || "s3";
  const scope = `${day}/${target.region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonicalRequest)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${creds.secretAccessKey}`, day), target.region), service), "aws4_request");
  return { scope, signature: createHmac("sha256", key).update(toSign).digest("hex") };
}

/**
 * Headers for a signed request. `headers` are extra headers to send and sign (content-type, range…);
 * `bodyHash` is the SHA-256 of the body (EMPTY_SHA256 for none, UNSIGNED_PAYLOAD to skip hashing).
 */
export function signHeaders(opts: { method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; bodyHash: string; creds: S3Credentials; target: S3Target; now?: Date }): Record<string, string> {
  const { stamp, day } = amzDates(opts.now ?? new Date());
  const all: Record<string, string> = { host: opts.target.host, "x-amz-content-sha256": opts.bodyHash, "x-amz-date": stamp };
  for (const [k, v] of Object.entries(opts.headers || {})) all[k.toLowerCase()] = v.trim().replace(/\s+/g, " ");
  const names = Object.keys(all).sort();
  const canonical = [opts.method.toUpperCase(), canonicalPath(opts.path), canonicalQuery(opts.query || {}), names.map((n) => `${n}:${all[n]}\n`).join(""), names.join(";"), opts.bodyHash].join("\n");
  const sig = signature(opts.creds, opts.target, day, stamp, canonical);
  const { host: _host, ...send } = all; void _host; // fetch sets Host itself
  return { ...send, authorization: `AWS4-HMAC-SHA256 Credential=${opts.creds.accessKeyId}/${sig.scope},SignedHeaders=${names.join(";")},Signature=${sig.signature}` };
}

/** A link that reads (or writes, with `method: "PUT"`) one object until it expires. `expires` is in seconds, at most 7 days. */
export function presignUrl(opts: { method?: string; path: string; query?: Record<string, string>; expires: number; creds: S3Credentials; target: S3Target; now?: Date }): string {
  const { stamp, day } = amzDates(opts.now ?? new Date());
  const service = opts.target.service || "s3";
  const expires = Math.max(1, Math.min(604800, Math.floor(opts.expires)));
  const query: Record<string, string> = {
    ...(opts.query || {}),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${opts.creds.accessKeyId}/${day}/${opts.target.region}/${service}/aws4_request`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": "host",
  };
  const path = canonicalPath(opts.path);
  const canonical = [(opts.method || "GET").toUpperCase(), path, canonicalQuery(query), `host:${opts.target.host}\n`, "host", UNSIGNED_PAYLOAD].join("\n");
  const sig = signature(opts.creds, opts.target, day, stamp, canonical);
  return `https://${opts.target.host}${path}?${canonicalQuery(query)}&X-Amz-Signature=${sig.signature}`;
}

/** `attachment; filename="guide.pdf"` with the name made safe for a header (quotes, slashes and control characters dropped). */
export function attachmentDisposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\/]/g, "_").trim() || "download";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${uriEncode(filename.replace(/[\\/]/g, "_"))}`;
}
