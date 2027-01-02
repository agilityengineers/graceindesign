/** Replit Scheduled Deployment entrypoint: `npm run cron -- reminders` (or rss, listings, social, drips, webhooks, outbox, hubspot, all). */
import "dotenv/config";
const name = process.argv[2] || "all";
async function main() {
  const { runJob, jobNamed, JOBS } = await import("../src/lib/server/cron");
  const job = jobNamed(name);
  if (!job) { console.error(`Unknown job "${name}". One of: ${JOBS.join(", ")}`); process.exit(1); }
  const result = await runJob(job);
  console.log(JSON.stringify({ job, result }, null, 2));
  const { pool } = await import("../src/lib/db"); await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
