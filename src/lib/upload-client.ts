import { mediaUploadError, productFileUploadError, uploadPartCount, UPLOAD_PART_BYTES } from "@/lib/upload-limits";

export type UploadMeta = { slot?: string; alt?: string; /** Replace the file behind this media library entry. */ mediaId?: number; /** File it as a paid download of this shop product instead of in the media library (any file type, private). */ productId?: number };
export type UploadResult = { url: string; id: number };

const HEADERS = { "x-gid-upload": "1" };

async function errorOf(res: Response) {
  if (res.status === 413) return "The file was too large for the server to accept";
  if (res.status === 401 || res.status === 403) return (await res.json().catch(() => null))?.error || "You've been signed out — sign in again and retry";
  return (await res.json().catch(() => null))?.error || `Upload failed (${res.status})`;
}

/** One piece, tried up to three times: a dropped connection halfway through a long upload shouldn't lose the whole file. */
async function sendPart(id: string, index: number, blob: Blob) {
  let last = "Upload failed";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`/api/admin/upload?id=${id}&index=${index}`, { method: "PUT", headers: { ...HEADERS, "content-type": "application/octet-stream" }, body: blob });
      if (res.ok) return;
      last = await errorOf(res);
      if (res.status < 500) break;
    } catch { last = "The connection dropped during the upload"; }
  }
  throw new Error(last);
}

/**
 * Send a file from the admin to the media library in pieces (see UPLOAD_PART_BYTES for why), reporting
 * progress as a fraction from 0 to 1. Resolves with the file's link once the server has joined the pieces.
 */
export async function uploadFile(file: File, meta: UploadMeta = {}, onProgress?: (fraction: number) => void): Promise<UploadResult> {
  const problem = meta.productId ? productFileUploadError(file) : mediaUploadError(file);
  if (problem) throw new Error(`${file.name}: ${problem.replace(/^F/, "f")}`);
  const id = crypto.randomUUID();
  const parts = uploadPartCount(file.size);
  onProgress?.(0);
  for (let i = 0; i < parts; i++) {
    await sendPart(id, i, file.slice(i * UPLOAD_PART_BYTES, (i + 1) * UPLOAD_PART_BYTES));
    // The last few percent are the server joining the pieces, so don't show 100% until it answers.
    onProgress?.(((i + 1) / parts) * 0.95);
  }
  const res = await fetch("/api/admin/upload", { method: "POST", headers: { ...HEADERS, "content-type": "application/json" }, body: JSON.stringify({ id, name: file.name, type: file.type, size: file.size, parts, ...meta }) });
  if (!res.ok) throw new Error(await errorOf(res));
  onProgress?.(1);
  return res.json();
}
