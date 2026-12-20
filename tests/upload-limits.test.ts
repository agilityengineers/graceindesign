import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mediaUploadError, uploadPartCount, uploadPartKey, isUploadId, isUploadPartIndex, UPLOAD_PART_BYTES, UPLOAD_MAX_PARTS } from "../src/lib/upload-limits";

const mb = 1024 * 1024;
test("PDFs accept larger documents through 100 MB inclusive", () => {
  for (const size of [16 * mb, 50 * mb, 100 * mb]) {
    assert.equal(mediaUploadError({ name: "guide.pdf", type: "application/pdf", size }), null);
  }
  assert.equal(mediaUploadError({ name: "guide.pdf", type: "application/pdf", size: 100 * mb + 1 }), "File is larger than 100 MB");
});
test("PDF extension supports browsers without a MIME type", () => {
  assert.equal(mediaUploadError({ name: "GUIDE.PDF", type: "", size: 100 * mb }), null);
});
test("other files retain the 15 MB limit and empty files fail", () => {
  assert.equal(mediaUploadError({ name: "photo.jpg", type: "image/jpeg", size: 15 * mb }), null);
  assert.equal(mediaUploadError({ name: "photo.jpg", type: "image/jpeg", size: 15 * mb + 1 }), "File is larger than 15 MB");
  assert.equal(mediaUploadError({ name: "guide.pdf", type: "application/pdf", size: 0 }), "Choose a file first");
});

test("videos get 100 MB, recognised by type or by extension", () => {
  assert.equal(mediaUploadError({ name: "episode.mp4", type: "video/mp4", size: 100 * mb }), null);
  assert.equal(mediaUploadError({ name: "EPISODE.MOV", type: "", size: 60 * mb }), null);
  assert.equal(mediaUploadError({ name: "episode.mp4", type: "video/mp4", size: 100 * mb + 1 }), "File is larger than 100 MB");
});
test("large files are cut into pieces small enough to pass the host's request cap", () => {
  assert.ok(UPLOAD_PART_BYTES < 32 * mb);
  assert.equal(uploadPartCount(1), 1);
  assert.equal(uploadPartCount(UPLOAD_PART_BYTES), 1);
  assert.equal(uploadPartCount(UPLOAD_PART_BYTES + 1), 2);
  assert.ok(uploadPartCount(100 * mb) <= UPLOAD_MAX_PARTS);
});
test("upload ids and piece numbers can't steer the storage key", () => {
  assert.equal(isUploadId("0b7c2f9e-3d4a-4c1b-9e2f-1a2b3c4d5e6f"), true);
  for (const bad of ["../x", "0B7C2F9E-3D4A-4C1B-9E2F-1A2B3C4D5E6F", "abc", "", null, 7]) assert.equal(isUploadId(bad), false, String(bad));
  assert.equal(isUploadPartIndex(0), true);
  for (const bad of [-1, 1.5, NaN, UPLOAD_MAX_PARTS]) assert.equal(isUploadPartIndex(bad), false, String(bad));
  assert.equal(uploadPartKey(3, "0b7c2f9e-3d4a-4c1b-9e2f-1a2b3c4d5e6f", 2), "uploads-tmp/3/0b7c2f9e-3d4a-4c1b-9e2f-1a2b3c4d5e6f/2");
});
