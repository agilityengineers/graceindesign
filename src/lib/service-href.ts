/**
 * The public address of a service page. Pure and import-free on purpose: the scheduled-job runner
 * (`npm run cron`, plain Node through tsx) reaches this by way of the consultation code, and anything
 * it imports must not pull in `server-only`, which only exists inside a Next.js build. Pages import it
 * from `@/lib/data/site`, which re-exports it. `tests/cron-runner.test.ts` guards the import chain.
 */
export function serviceHref(slug: string, parentSlug?: string | null) {
  if (slug === "general") return "/services/start";
  if (slug === "aip-partners") return "/healthy-home-resources/aip-partners";
  if (slug === "virtual-assessment") return "/services/aging-in-place/virtual";
  if (parentSlug) return `/services/${parentSlug}/${slug}`;
  if (slug === "design-refresh" || slug === "model-home") return `/services/residential/${slug}`;
  return `/services/${slug}`;
}
