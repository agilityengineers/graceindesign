/**
 * Moves every stored file from Replit Object Storage to Cloudflare R2, once. Run it in the Replit shell
 * (where both stores are reachable) after the R2_* secrets are set:
 *
 *   npm run media:to-r2 -- --dry-run     # list what would be copied
 *   npm run media:to-r2                  # copy
 *
 * Site images and video go to the public bucket, client files and paid downloads to the private one
 * (the same rule new uploads follow). Files already in R2 are not sent again (one that lacks the
 * year-long browser cache note has it corrected in place), so it is safe to run again, and nothing is
 * deleted from Replit Object Storage. The site keeps working throughout: a file that hasn't been copied
 * yet is read from the old store. See docs/cloudflare-storage.md.
 */
import "dotenv/config";
import { listLegacyKeys, copyLegacyToR2, r2Ready, r2PublicReady, r2BucketFor } from "../src/lib/server/storage";

async function main() {
  const dry = process.argv.includes("--dry-run");
  if (!r2Ready()) { console.error("Cloudflare R2 is not set up. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET first."); process.exit(1); }
  if (!r2PublicReady()) console.warn("No public bucket set (R2_PUBLIC_BUCKET + R2_PUBLIC_URL): site images will go to the private bucket and keep being served through the site.\n");
  const keys = (await listLegacyKeys()).filter((k) => !k.startsWith("uploads-tmp/"));
  console.log(`${keys.length} file${keys.length === 1 ? "" : "s"} in the old store${dry ? " (dry run: nothing is copied)" : ""}.`);
  const tally: Record<string, number> = { copied: 0, relabeled: 0, "already there": 0, missing: 0, failed: 0 };
  for (const key of keys) {
    if (dry) { console.log(`  would copy  ${key}  →  ${r2BucketFor(key)}`); continue; }
    try { const r = await copyLegacyToR2(key); tally[r]++; if (r !== "already there") console.log(`  ${r.padEnd(9)}  ${key}  →  ${r2BucketFor(key)}`); }
    catch (e) { tally.failed++; console.error(`  FAILED    ${key}: ${(e as Error).message}`); }
  }
  if (!dry) console.log(`\nDone: ${tally.copied} copied, ${tally.relabeled} relabeled for browser caching, ${tally["already there"]} already in R2, ${tally.missing} missing, ${tally.failed} failed.`);
  if (tally.failed) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
