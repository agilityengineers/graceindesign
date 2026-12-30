/** Shared by upload validation and admin upload guidance. */
export const PDF_UPLOAD_MAX_MB = 100;
export const VIDEO_UPLOAD_MAX_MB = 100;
export const MEDIA_UPLOAD_MAX_MB = 15;
export const UPLOAD_LIMIT_HINT = `PDFs: up to ${PDF_UPLOAD_MAX_MB} MB each. Photos: up to ${MEDIA_UPLOAD_MAX_MB} MB each.`;

const MB = 1024 * 1024;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm)$/i;

export function isVideoUpload(file: { name: string; type: string }) {
  return file.type.startsWith("video/") || VIDEO_EXT.test(file.name);
}

/** The size cap for one file: videos and PDFs get 100 MB, everything else (photos) 15 MB. */
export function uploadMaxBytes(file: { name: string; type: string }) {
  if (isVideoUpload(file)) return VIDEO_UPLOAD_MAX_MB * MB;
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  return (isPdf ? PDF_UPLOAD_MAX_MB : MEDIA_UPLOAD_MAX_MB) * MB;
}

/** The files buyers pay for (src/lib/store.ts): any type, up to the same 100 MB the piece-by-piece upload is sized for. */
export const PRODUCT_FILE_UPLOAD_MAX_MB = 100;
export function productFileUploadError(file: { size: number }): string | null {
  if (!file.size) return "Choose a file first";
  return file.size > PRODUCT_FILE_UPLOAD_MAX_MB * MB ? `File is larger than ${PRODUCT_FILE_UPLOAD_MAX_MB} MB` : null;
}

export function mediaUploadError(file: { name: string; type: string; size: number }): string | null {
  if (!file.size) return "Choose a file first";
  const max = uploadMaxBytes(file);
  return file.size > max ? `File is larger than ${max / MB} MB` : null;
}

/**
 * Large files travel in pieces. The host in front of the site refuses any single request over about
 * 32 MB, so a 100 MB video can never arrive in one go — like a sofa that won't fit through the door
 * whole, it goes through as sections and is put back together inside. Each piece is its own small
 * request; a final request names the file and asks the server to join the pieces.
 */
export const UPLOAD_PART_BYTES = 8 * MB;
/** Enough parts for the largest allowed file, with a little headroom. */
export const UPLOAD_MAX_PARTS = Math.ceil((Math.max(PDF_UPLOAD_MAX_MB, VIDEO_UPLOAD_MAX_MB, PRODUCT_FILE_UPLOAD_MAX_MB) * MB) / UPLOAD_PART_BYTES) + 1;
/** Storage folder for pieces awaiting assembly. Never served: see classifyMediaKey in media-access.ts. */
export const UPLOAD_PARTS_ROOT = "uploads-tmp";

export function uploadPartCount(size: number) {
  return Math.max(1, Math.ceil(size / UPLOAD_PART_BYTES));
}

/** The browser picks the upload id (crypto.randomUUID); anything else is refused so it can't steer the storage key. */
export function isUploadId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
}

export function isUploadPartIndex(index: unknown): index is number {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index < UPLOAD_MAX_PARTS;
}

/** Where one piece waits. The user id is part of the key, so one person can never complete another's upload. */
export function uploadPartKey(userId: number, id: string, index: number) {
  return `${UPLOAD_PARTS_ROOT}/${userId}/${id}/${index}`;
}
