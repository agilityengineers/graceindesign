/**
 * The scheduled-job runner (`npm run cron -- <job>`, scripts/cron.ts) is plain Node through tsx, not a
 * Next.js build. Anything it imports, however indirectly, must load there. The usual way to break it is
 * a module on its import chain gaining `import "server-only"` (a package that only exists inside a Next
 * build): the runner then dies with "Cannot find module 'server-only'" before any job starts, and
 * reminders, email retries and the rest silently stop. This loads the runner the same way the command
 * does, so that mistake fails here instead of in production. Run: npm run test:cron
 */
import test from "node:test";
import assert from "node:assert/strict";

test("the scheduled-job runner loads outside Next.js", async () => {
  let mod: typeof import("../src/lib/server/cron");
  try { mod = await import("../src/lib/server/cron"); }
  catch (e) {
    const err = e as Error & { requireStack?: string[] };
    const chain = (err.requireStack || []).map((f) => f.replace(process.cwd() + "/", "")).join("\n    ← ");
    assert.fail(`npm run cron would crash: ${err.message.split("\n")[0]}${chain ? `\n  imported by:\n    ${chain}\n  Move what the runner needs into a module without "server-only" (see src/lib/service-href.ts).` : ""}`);
  }
  assert.equal(typeof mod.runJob, "function");
  for (const job of ["reminders", "outbox", "drips", "webhooks", "listings", "store", "all"] as const) assert.ok((mod.JOBS as readonly string[]).includes(job), `job "${job}" is registered`);
  // The job that refreshes Amazon prices and photos was called "etsy": a schedule still using that name must keep working.
  assert.equal(mod.jobNamed("etsy"), "listings"); assert.equal(mod.jobNamed("listings"), "listings");
  for (const bad of ["nope", "", "constructor"]) assert.equal(mod.jobNamed(bad), null);
});

test("the service address helper the runner depends on is unchanged", async () => {
  const { serviceHref } = await import("../src/lib/service-href");
  assert.equal(serviceHref("general"), "/services/start");
  assert.equal(serviceHref("aip-partners"), "/healthy-home-resources/aip-partners");
  assert.equal(serviceHref("virtual-assessment"), "/services/aging-in-place/virtual");
  assert.equal(serviceHref("kitchens", "residential"), "/services/residential/kitchens");
  assert.equal(serviceHref("model-home"), "/services/residential/model-home");
  assert.equal(serviceHref("commercial"), "/services/commercial");
});
