import { downloadForOrder } from "@/lib/server/store";
import { attachmentDisposition } from "@/lib/r2-sign";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const closed = { "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" };

/**
 * One file from a buyer's order page. The order token in the address is the proof of purchase; the
 * file must belong to that order. With Cloudflare R2 the answer is a redirect to a link that works for
 * five minutes, so the file itself travels from Cloudflare; without R2 it is streamed from here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; fileId: string }> }) {
  const { token, fileId } = await params;
  const id = Number(fileId);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404, headers: closed });
  const r = await downloadForOrder(token, id);
  if (!r.ok) return new Response(r.message, { status: r.status, headers: { ...closed, "content-type": "text/plain; charset=utf-8" } });
  if ("redirect" in r) return new Response(null, { status: 302, headers: { ...closed, location: r.redirect } });
  return new Response(new Uint8Array(r.bytes), { headers: { ...closed, "content-type": r.mime, "content-length": String(r.bytes.length), "content-disposition": attachmentDisposition(r.name), "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
}
