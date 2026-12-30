/**
 * Signature V4 for Cloudflare R2, checked against the worked examples in AWS's S3 documentation
 * ("Signature Calculations for the Authorization Header" and "Authenticating Requests: Using Query
 * Parameters"). If these signatures match AWS's, R2 (which speaks the same protocol) accepts ours.
 * Run: npm run test:store
 */
import test from "node:test";
import assert from "node:assert/strict";
import { signHeaders, presignUrl, uriEncode, canonicalPath, attachmentDisposition, EMPTY_SHA256, amzDates } from "../src/lib/r2-sign";

const creds = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
const target = { host: "examplebucket.s3.amazonaws.com", region: "us-east-1" };
const now = new Date(Date.UTC(2013, 4, 24, 0, 0, 0));

test("dates are in AWS's compact form", () => {
  assert.deepEqual(amzDates(now), { stamp: "20130524T000000Z", day: "20130524" });
});

test("a signed GET matches AWS's published example", () => {
  const h = signHeaders({ method: "GET", path: "/test.txt", headers: { range: "bytes=0-9" }, bodyHash: EMPTY_SHA256, creds, target, now });
  assert.equal(h.authorization, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  assert.equal(h["x-amz-date"], "20130524T000000Z");
  assert.equal(h.host, undefined, "fetch sets Host itself");
});

test("a signed listing with query parameters matches AWS's published example", () => {
  const h = signHeaders({ method: "GET", path: "/", query: { "max-keys": "2", prefix: "J" }, bodyHash: EMPTY_SHA256, creds, target, now });
  assert.match(h.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
});

test("a presigned link matches AWS's published example", () => {
  const url = presignUrl({ path: "/test.txt", expires: 86400, creds, target, now });
  assert.equal(url, "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
});

test("a presigned link never lasts longer than seven days", () => {
  assert.match(presignUrl({ path: "/a", expires: 99999999, creds, target, now }), /X-Amz-Expires=604800&/);
});

test("names with spaces and symbols are escaped the way S3 expects", () => {
  assert.equal(uriEncode("a b/c(1)*.pdf"), "a%20b%2Fc%281%29%2A.pdf");
  assert.equal(canonicalPath("bucket/store files/guide (v2).pdf"), "/bucket/store%20files/guide%20%28v2%29.pdf");
});

test("a download name cannot break out of its header", () => {
  const d = attachmentDisposition('healthy "home"\r\n/guide.pdf');
  assert.ok(!/[\r\n]/.test(d));
  assert.match(d, /^attachment; filename="healthy _home____guide\.pdf"; filename\*=UTF-8''/);
});
