import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCtaHref } from "../src/lib/cta-href";

test("empty or /contact links keep opening the consultation form", () => {
  for (const v of [undefined, null, "", "   ", "/contact", "/contact?from=home", "/contact#form"]) {
    assert.deepEqual(resolveCtaHref(v), { kind: "consult" }, String(v));
  }
});
test("a bare domain is treated as an external https link, not a relative path", () => {
  assert.deepEqual(resolveCtaHref("etsy.com/listing/4548113647/gid-home-readiness-assessment-aging-in"),
    { kind: "external", href: "https://etsy.com/listing/4548113647/gid-home-readiness-assessment-aging-in", newTab: true });
  assert.deepEqual(resolveCtaHref(" www.etsy.com/shop/x "), { kind: "external", href: "https://www.etsy.com/shop/x", newTab: true });
});
test("full URLs open in a new tab; mailto/tel open in place", () => {
  assert.deepEqual(resolveCtaHref("https://www.etsy.com/listing/1"), { kind: "external", href: "https://www.etsy.com/listing/1", newTab: true });
  assert.deepEqual(resolveCtaHref("//etsy.com/x"), { kind: "external", href: "https://etsy.com/x", newTab: true });
  assert.deepEqual(resolveCtaHref("mailto:hi@example.com"), { kind: "external", href: "mailto:hi@example.com", newTab: false });
});
test("site paths and anchors are internal links", () => {
  assert.deepEqual(resolveCtaHref("/healthy-home-resources/wellness"), { kind: "internal", href: "/healthy-home-resources/wellness" });
  assert.deepEqual(resolveCtaHref("#shop"), { kind: "internal", href: "#shop" });
  assert.deepEqual(resolveCtaHref("/contactless-tips"), { kind: "internal", href: "/contactless-tips" });
});
test("unsafe or non-URL values fall back to the consultation form", () => {
  for (const v of ["javascript:alert(1)", "Get your checklist", "etsy"]) assert.deepEqual(resolveCtaHref(v), { kind: "consult" }, v);
});
