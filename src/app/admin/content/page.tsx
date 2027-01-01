import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { requireArea } from "@/lib/auth/session";
import { db, pages, pageBlocks } from "@/lib/db";
import AdminShell from "@/components/admin/AdminShell";
import { Card } from "@/components/admin/ui";
import Toast from "@/components/admin/Toast";
import ConfirmButton from "@/components/admin/Confirm";
import Sortable from "@/components/admin/Sortable";
import ContentTabs from "@/components/admin/ContentTabs";
import BlockEditor from "@/components/admin/BlockEditor";
import { savePageSeo, blockAction, addBlock, reorderBlocks, publishPage, discardPageDraft, createPage, deletePage } from "@/lib/actions/content";
import { relativeDay } from "@/lib/utils";
import { SHELVES, SHELF_KEYS } from "@/lib/shelves";
import { DEFAULT_WELL_GROUPS, wellnessGroupsStarter } from "@/lib/wellness";
import { defaultEpisodes, defaultFeaturedEpisode, BLANK_CTA } from "@/lib/episodes";

const BLANK_EPISODE = { num: "", room: "", title: "", desc: "", len: "", date: "", img: "", video: "", ...BLANK_CTA };

export const metadata = { title: "Content" };
export const dynamic = "force-dynamic";
/** The "Add block" menu: block types with plain names, plus ready-made product sections (`product_shelf:<shelf>` arrives pre-filled for that shelf) and events sections (`events:<region>`). */
const BLOCK_OPTIONS: [string, string][] = [
  ["rich_text", "Rich text"], ["page_header", "Page header"], ["cta", "Call to action"], ["steps", "Steps"], ["news", "News & Insights row (optionally one category)"], ["news:wellness", "WELLness articles row (posts in the “WELLness” category)"],
  ["wellness_groups", "WELL concepts & resource cards (with checklist sidebar)"], ["guide_carousel", "WELLness guide carousel (cards from the WELL concepts block)"], ["featured_products", "Featured products (homepage row)"], ["consult_form", "Consultation form"], ["product_inquiry", "Product & Design inquiry CTA (blank wording = Form builder → Product & Design form)"], ["google_map", "Google map (set in Site settings → Google & SEO)"],
  ...SHELF_KEYS.map((k): [string, string] => [`product_shelf:${k}`, `${SHELVES[k].name} section`]),
  ["events:caribbean", "Caribbean events section"], ["events:us", "United States events section"], ["events", "Events (choose region, state or city)"],
  ["partner_directory", "AIP Partners directory (listings from Content → AIP Partners)"], ["product_shelf", "Product shelf (every product, or pick a shelf)"], ["product_grid", "Product grid with category filters"], ["service_list", "Service list"], ["contact_steps", "Contact steps"],
];
const CORE = ["home", "about", "services", "hhr", "caribbean", "news", "contact"];
const PAGE_HREF: Record<string, string> = { home: "/", about: "/about", services: "/services", hhr: "/healthy-home-resources", caribbean: "/caribbean-connection", news: "/news", contact: "/contact", "aip-products": "/healthy-home-resources/aip-products", "aip-partners": "/healthy-home-resources/aip-partners", wellness: "/healthy-home-resources/wellness", "home-health": "/healthy-home-resources/home-health-series", privacy: "/privacy", terms: "/terms", accessibility: "/accessibility" };
/**
 * Fields a block saved before they existed still gets in the editor, so admins can see and use them:
 * the second link on resource cards, the button on a page header, the WELL concepts (and the checklist's PDF and items) on `wellness_groups`, a category filter on post rows, a card limit on the guide carousel.
 */
function withEditableDefaults(type: string, c: Record<string, unknown>): Record<string, unknown> {
  if (type === "wellness_groups") { const s = wellnessGroupsStarter(); return { groups: Array.isArray(c.groups) ? c.groups : DEFAULT_WELL_GROUPS, ...c, leadMagnet: { ...s.leadMagnet, ...((c.leadMagnet as object) || {}) } }; }
  if ((type === "news" || type === "news_grid") && !("categories" in c)) return { ...c, categories: [] };
  if (type === "guide_carousel" && !("limit" in c)) return { ...c, limit: 6 };
  // Home Health Series: the starter episodes become editable (title, poster, video…) the first time the block is opened.
  if (type === "featured_episode") return { ...c, episode: { ...defaultFeaturedEpisode(), ...((c.episode as object) || {}) } };
  if (type === "episode_carousel") return { ...c, episodes: Array.isArray(c.episodes) ? (c.episodes as object[]).map((e) => ({ ...BLANK_EPISODE, ...e })) : defaultEpisodes() };
  // Resource cards: each card's optional second link. Page header: its optional button. Both stay off until switched on.
  if (type === "hhr_cards") return { ...c, cards: (Array.isArray(c.cards) ? (c.cards as object[]) : []).map(cardFields) };
  if (type === "page_header") { const { buttonLabel = "", buttonHref = "", showButton = false, ...rest } = c; return { ...rest, buttonLabel, buttonHref, showButton }; }
  return c;
}
/** A resource card's fields in reading order: text, first link, second link, then the photo and anything else. */
function cardFields(card: object) {
  const { kicker = "", title = "", body = "", cta = "", href = "", secondaryCta = "", secondaryHref = "", showSecondary = false, ...rest } = card as Record<string, unknown>;
  return { kicker, title, body, cta, href, secondaryCta, secondaryHref, showSecondary, ...rest };
}
const preview = (c: Record<string, unknown>) => { for (const k of ["title", "lead", "kicker", "eyebrow", "heading", "body"]) { const v = c[k]; if (typeof v === "string" && v) return v.replace(/<[^>]+>/g, "").slice(0, 90); } const first = Object.values(c).find((v) => typeof v === "string" && v); return typeof first === "string" ? first.slice(0, 90) : ""; };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ page?: string; block?: string }> }) {
  const user = await requireArea("pages");
  const sp = await searchParams;
  const pageRows = await db.select().from(pages).orderBy(asc(pages.sort));
  const cur = pageRows.find((p) => p.key === sp.page) || pageRows[0];
  const blocks = cur ? await db.select().from(pageBlocks).where(eq(pageBlocks.pageId, cur.id)).orderBy(asc(pageBlocks.sort), asc(pageBlocks.id)) : [];
  const back = `/admin/content?page=${cur?.key || ""}`;
  const href = cur ? PAGE_HREF[cur.key] || `/p/${cur.key}` : "/";
  const editing = Number(sp.block) || 0;
  return (
    <AdminShell user={user} active="cms" title="Content (CMS)" subtitle="Edit copy and images inline; every section is a block" actions={<ContentTabs active="pages" />}>
      <Toast />
      <div style={{ display: "grid", gridTemplateColumns: "250px minmax(0, 1fr)", gap: 20, alignItems: "start" }} className="g2">
        <Card title="Pages">
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {pageRows.map((p) => <Link key={p.id} href={`/admin/content?page=${p.key}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 10, background: cur?.id === p.id ? "#1a2238" : "transparent", color: cur?.id === p.id ? "#fff" : "#1a2238", fontSize: 13 }}><span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.title}</span><span style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: ".06em", opacity: .75 }}>{p.hasDraft ? "Draft" : p.status === "published" ? "Published" : "Unpublished"}</span></Link>)}
          </div>
          <details style={{ borderTop: "1px solid #eef0f4", paddingTop: 10 }}>
            <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer", color: "#3f9ad9" }}>+ New page</summary>
            <form action={createPage} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
              <input name="title" placeholder="Page title" className="admin-input admin-input-sm" required />
              <input name="key" placeholder="key (e.g. workshops)" className="admin-input admin-input-sm" />
              <button type="submit" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }}>Create draft page</button>
              <span style={{ fontSize: 11, color: "#8c95a8" }}>Custom pages publish at /p/&lt;key&gt;.</span>
            </form>
          </details>
        </Card>
        {cur && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <Card title={cur.title} sub={`${href} · ${cur.hasDraft ? "unpublished draft changes" : `published ${cur.publishedAt ? relativeDay(cur.publishedAt) : ""}`}`} action={
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Link href={`${href}?preview=1`} target="_blank" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }}>Preview</Link>
                {cur.hasDraft && <form action={discardPageDraft}><input type="hidden" name="pageId" value={cur.id} /><input type="hidden" name="_back" value={back} /><ConfirmButton message="Discard all unpublished changes on this page?" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }}>Discard draft</ConfirmButton></form>}
                <form action={publishPage}><input type="hidden" name="pageId" value={cur.id} /><input type="hidden" name="_back" value={back} /><button type="submit" className="btn btn-navy btn-xs" style={{ borderRadius: 8 }}>Publish</button></form>
              </div>}>
              <Sortable ids={blocks.map((b) => b.id)} onReorder={reorderBlocks.bind(null, cur.id)} handleTop>
                {blocks.map((b) => { const c = (b.draftContent || b.content) as Record<string, unknown>; const visible = b.draftVisible ?? b.visible; const changed = !!b.draftContent || b.draftVisible != null; return (
                  <div key={b.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 10, border: "1px solid #eef0f4", background: visible ? "#fff" : "#f7f9fc", opacity: visible ? 1 : .7 }}>
                      <span className="tag" style={{ flex: "none", background: "#e6f3fc", color: "#1a2238" }}>{b.type.replace(/_/g, " ")}</span>
                      <span style={{ flex: 1, fontSize: 13, color: "#4b5569", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{preview(c)}{changed && <span className="tag" style={{ marginLeft: 8, background: "#fff4d6", color: "#7a5a00" }}>draft</span>}</span>
                      <div style={{ display: "flex", gap: 12, flex: "none" }}>
                        <Link href={`/admin/content?page=${cur.key}&block=${editing === b.id ? "" : b.id}`} className="link-btn">{editing === b.id ? "Close" : "Edit"}</Link>
                        <form action={blockAction}><input type="hidden" name="blockId" value={b.id} /><input type="hidden" name="op" value="toggle" /><input type="hidden" name="_back" value={back} /><button type="submit" className="link-btn link-muted">{visible ? "Hide" : "Show"}</button></form>
                        <form action={blockAction}><input type="hidden" name="blockId" value={b.id} /><input type="hidden" name="op" value="duplicate" /><input type="hidden" name="_back" value={back} /><button type="submit" className="link-btn link-muted">Duplicate</button></form>
                        {changed && <form action={blockAction}><input type="hidden" name="blockId" value={b.id} /><input type="hidden" name="op" value="discard" /><input type="hidden" name="_back" value={back} /><button type="submit" className="link-btn link-muted">Revert</button></form>}
                        <form action={blockAction}><input type="hidden" name="blockId" value={b.id} /><input type="hidden" name="op" value="delete" /><input type="hidden" name="_back" value={back} /><ConfirmButton message="Delete this block? This takes effect immediately.">Delete</ConfirmButton></form>
                      </div>
                    </div>
                    {editing === b.id && <BlockEditor blockId={b.id} type={b.type} content={withEditableDefaults(b.type, c) as never} back={back} />}
                  </div>); })}
              </Sortable>
              <form action={addBlock} style={{ display: "flex", gap: 8, alignItems: "center", paddingTop: 10, borderTop: "1px solid #eef0f4" }}>
                <input type="hidden" name="pageId" value={cur.id} /><input type="hidden" name="_back" value={back} />
                <select name="type" className="admin-input admin-input-sm" style={{ width: 280 }} defaultValue="rich_text">{BLOCK_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
                <button type="submit" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }}>+ Add block</button>
                <span style={{ fontSize: 11, color: "#8c95a8" }}>New blocks appear at the bottom with starter copy; drag to move them. “{SHELVES.wellness.name} section” shows the products ticked for it in Admin → Products.</span>
              </form>
            </Card>
            <Card title="SEO & page settings">
              <form action={savePageSeo} className="g2" style={{ gap: 10 }}>
                <input type="hidden" name="pageId" value={cur.id} /><input type="hidden" name="_back" value={back} />
                <label className="label label-caps">Page title<input name="title" defaultValue={cur.title} className="admin-input admin-input-sm" /></label>
                <label className="label label-caps">Nav label / utility bar text<input name="navLabel" defaultValue={cur.navLabel || ""} className="admin-input admin-input-sm" /></label>
                <label className="label label-caps">URL slug<input name="slug" defaultValue={cur.slug.replace(/^\//, "")} className="admin-input admin-input-sm" disabled={CORE.includes(cur.key)} /></label>
                <label className="label label-caps">Status<select name="status" defaultValue={cur.status} className="admin-input admin-input-sm"><option value="published">Published</option><option value="draft">Unpublished (404 for visitors)</option></select></label>
                <label className="label label-caps">Meta title<input name="seoTitle" defaultValue={cur.seoTitle || ""} className="admin-input admin-input-sm" /></label>
                <label className="label label-caps" style={{ gridColumn: "1/-1" }}>Meta description<textarea name="seoDescription" rows={2} defaultValue={cur.seoDescription || ""} className="admin-input" /></label>
                <div style={{ gridColumn: "1/-1", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <button type="submit" className="btn btn-navy btn-xs" style={{ borderRadius: 8 }}>Save settings</button>
                </div>
              </form>
              {!CORE.includes(cur.key) && <form action={deletePage}><input type="hidden" name="pageId" value={cur.id} /><ConfirmButton message={`Delete the “${cur.title}” page and all its blocks?`}>Delete this page</ConfirmButton></form>}
            </Card>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
