/**
 * Etsy → our own shop: moves the links saved in an ALREADY-LIVE database. Publishing code changes the menu, footer and admin, but page
 * content lives in the database, so this finishes the job there.
 *
 *   npm run content:shop -- --dry-run     # print every change, write nothing
 *   npm run content:shop                  # make the changes
 *
 * What it changes (published content and unpublished drafts alike):
 *   - Healthy Home Resources, the Healthy Home Series card: "Shop the collection" → /shop, plus "Watch the video series" → the video page
 *   - the video page's header: a "SHOP THE HEALTHY HOME SERIES" button → /shop
 *   - any other link to Grace In Design's own Etsy SHOP, anywhere in a page, service, article or event → /shop (each old address is printed)
 * What it never changes: sentences, product records, leads, links to one particular Etsy listing (each needs its own
 * replacement), or links to other makers' Etsy shops.
 * Those are listed at the end with where to edit them. Safe to run repeatedly: a card or header that already has its new fields is left
 * as the admin set it.
 */
import "dotenv/config";
import { asc, eq } from "drizzle-orm";
import { db, pool } from "../src/lib/db";
import * as S from "../src/lib/db/schema";
import { moveBlock, moveShopLinks, etsyMentions, type Json } from "../src/lib/etsy-move";

const DRY = process.argv.slice(2).includes("--dry-run");
let count = 0;
const left: string[] = [];
async function write(label: string, fn: () => Promise<unknown>) { count++; console.log(`${DRY ? "[dry-run] " : ""}${label}`); if (!DRY) await fn(); }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const report = (value: unknown, where: string) => { for (const m of etsyMentions(value)) left.push(`${where}\n      “${m}”`); };

async function pagesAndBlocks() {
  const pages = await db.select().from(S.pages).orderBy(asc(S.pages.sort));
  const blocks = await db.select().from(S.pageBlocks).orderBy(asc(S.pageBlocks.pageId), asc(S.pageBlocks.sort));
  for (const page of pages) {
    for (const b of blocks.filter((x) => x.pageId === page.id)) {
      const live = moveBlock(page.key, b.type, b.content as Json); const draft = b.draftContent ? moveBlock(page.key, b.type, b.draftContent as Json) : null;
      const set: { content?: Record<string, unknown>; draftContent?: Record<string, unknown> } = {};
      if (!same(live.content, b.content)) set.content = live.content as Record<string, unknown>;
      if (draft && !same(draft.content, b.draftContent)) set.draftContent = draft.content as Record<string, unknown>;
      const notes = [...live.notes, ...(draft?.notes || []).map((n) => `${n} (unpublished draft)`)];
      if (Object.keys(set).length) await write(`${page.title} → ${b.type.replace(/_/g, " ")}:\n      ${notes.join("\n      ")}`, () => db.update(S.pageBlocks).set({ ...set, updatedAt: new Date() }).where(eq(S.pageBlocks.id, b.id)));
      const c = live.content as { showButton?: boolean; cards?: { title?: string; showSecondary?: boolean }[] };
      const off = page.key === "home-health" && b.type === "page_header" && c.showButton === false ? "its header button" : page.key === "hhr" && c.cards?.some((x) => /healthy home series/i.test(x.title || "") && x.showSecondary === false) ? "the Healthy Home Series card's second link" : "";
      if (off) console.log(`Left alone: on ${page.title}, ${off} is switched off in the admin. Switch it on there if that wasn't intended.`);
      const where = `Content → Pages → ${page.title} → ${b.type.replace(/_/g, " ")}`;
      report(live.content, where); if (draft && !same(draft.content, live.content)) report(draft.content, `${where} (unpublished draft)`);
    }
    report({ title: page.title, navLabel: page.navLabel, seoTitle: page.seoTitle, seoDescription: page.seoDescription }, `Content → Pages → ${page.title} → SEO & page settings`);
  }
  if (!pages.some((p) => p.key === "hhr") || !pages.some((p) => p.key === "home-health")) console.warn("Note: the Healthy Home Resources or video series page was not found in this database.");
}

/** Services, articles and events keep their text in ordinary columns: move the shop links inside them, and list whatever still says Etsy. */
async function rows(name: string, table: typeof S.services | typeof S.posts | typeof S.ccEvents, where: string) {
  const all = (await db.select().from(table as typeof S.posts)) as unknown as ({ id: number; title: string } & Record<string, unknown>)[];
  for (const row of all) {
    const next: Record<string, unknown> = {}; const old: string[] = [];
    for (const [k, v] of Object.entries(row)) {
      if (!(typeof v === "string" || (v && typeof v === "object" && !(v instanceof Date)))) continue;
      if (k === "sourceUrl" || k === "guid") continue; // where an imported article came from is a record, not a link of ours
      const moved = moveShopLinks(v as Json, old); if (!same(moved, v)) next[k] = moved;
      report(moved, `${where} → ${row.title} (${k})`);
    }
    if (Object.keys(next).length) await write(`${name} “${row.title}” (${Object.keys(next).join(", ")}): ${old.map((u) => `link ${u} → /shop`).join("; ")}`, () => db.update(table as typeof S.posts).set({ ...next, updatedAt: new Date() } as never).where(eq((table as typeof S.posts).id, row.id)));
  }
}

async function settingsAndForms() {
  for (const s of await db.select().from(S.siteSettings)) {
    if (s.key === "social_links") { report(s.value, "Content → Site settings → Social links & icons"); continue; }
    report(s.value, `Content → Site settings (${s.key.replace(/_/g, " ")})`);
  }
  for (const f of await db.select().from(S.formFields)) report({ label: f.label, options: f.options, placeholder: f.placeholder }, `Form builder → “${f.label}”`);
  // Other wording the team writes that visitors, clients or followers can see. Listed only: nothing in these is changed.
  const others: [string, () => Promise<object[]>][] = [
    ["Content → Testimonials", () => db.select().from(S.testimonials)], ["Content → About / team", () => db.select().from(S.teamMembers)], ["Content → AIP Partners", () => db.select().from(S.aipPartners)],
    ["Caribbean → Resources", () => db.select().from(S.ccResources)], ["Email sequences", () => db.select().from(S.emailSequenceSteps)], ["SMS templates", () => db.select().from(S.smsTemplates)],
    ["Social posts not sent yet", async () => (await db.select().from(S.socialPosts)).filter((p) => p.status !== "published")],
  ];
  for (const [where, read] of others) for (const row of await read()) { const r = row as { title?: string; name?: string; subject?: string }; report(JSON.parse(JSON.stringify(row)), `${where}${r.title || r.name || r.subject ? ` → ${r.title || r.name || r.subject}` : ""}`); }
}

async function products() {
  const old = (await db.select({ id: S.products.id, title: S.products.title, retailer: S.products.retailer, url: S.products.url }).from(S.products)).filter((p) => p.retailer === "etsy" || /(^|\.)etsy\.(com|me)/i.test(p.url.replace(/^https?:\/\//i, "").split("/")[0]));
  if (old.length) console.log(`\nKept as records, hidden from visitors (${old.length} Etsy product${old.length === 1 ? "" : "s"}): ${old.map((p) => p.title).join(" | ")}\n  To sell one on the site: Admin → Products → Sell a product here.`);
}

async function main() {
  console.log(DRY ? "Dry run: nothing will be written.\n" : "Moving Etsy shop links to /shop…\n");
  await pagesAndBlocks();
  await rows("Service", S.services, "Content → Services");
  await rows("Article", S.posts, "Content → News posts");
  await rows("Event", S.ccEvents, "Events");
  await settingsAndForms();
  console.log(`\n${count} change${count === 1 ? "" : "s"} ${DRY ? "would be made" : "made"}.`);
  await products();
  if (left.length) console.log(`\nStill mentions Etsy (wording is yours to edit in the admin; nothing here was changed):\n${left.map((l) => `  - ${l}`).join("\n")}`);
  else console.log("\nNothing else mentions Etsy.");
  await pool.end();
}
main().catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
