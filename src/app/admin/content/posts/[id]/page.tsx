import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requireArea } from "@/lib/auth/session";
import { db, posts } from "@/lib/db";
import { getMediaMap, resolveImg } from "@/lib/data/media";
import ImagePicker from "@/components/admin/ImagePicker";
import AdminShell from "@/components/admin/AdminShell";
import { Card } from "@/components/admin/ui";
import Toast from "@/components/admin/Toast";
import ContentTabs from "@/components/admin/ContentTabs";
import { savePost } from "@/lib/actions/content";
import { WELLNESS_CATEGORY } from "@/lib/wellness";
import { toPostInquiry, articleShowsInquiry } from "@/lib/product-inquiry";
import { getSetting } from "@/lib/server/settings";

export const dynamic = "force-dynamic";
const CATEGORIES = ["Healthy Home Resources", WELLNESS_CATEGORY, "Aging In Place", "Design", "Commercial", "Project Management", "Caribbean", "News", "Company"];

export default async function PostEdit({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("posts");
  const { id } = await params;
  const isNew = id === "new";
  const p = isNew ? null : await db.query.posts.findFirst({ where: eq(posts.id, Number(id)) });
  if (!isNew && !p) notFound();
  const [map, used, pi] = await Promise.all([getMediaMap(), db.selectDistinct({ category: posts.category }).from(posts), getSetting("product_inquiry")]);
  const inquiry = toPostInquiry(p?.inquiry);
  const showsNow = p ? articleShowsInquiry(p, pi) : false;
  const autoCats = pi.articleCategories.join(", ") || "no categories";
  // Suggestions: the usual categories plus any already in use, so a new one (typed once) is offered next time.
  const categories = Array.from(new Set([...CATEGORIES, ...used.map((r) => r.category)])).filter(Boolean);
  return (
    <AdminShell user={user} active="cms" title={isNew ? "Write a post" : p!.title} subtitle={isNew ? "Drafts are private until you publish" : p!.origin === "rss" ? `Imported from ${p!.sourceName}` : "Written post"} actions={<ContentTabs active="posts" />}>
      <Toast />
      <form action={savePost} encType="multipart/form-data" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.8fr) minmax(0, 1fr)", gap: 20, alignItems: "start" }} className="g2">
        {!isNew && <input type="hidden" name="postId" value={p!.id} />}
        <Card>
          <label className="label label-caps">Title<input name="title" defaultValue={p?.title || ""} className="admin-input" required /></label>
          <label className="label label-caps">Excerpt<textarea name="excerpt" rows={3} defaultValue={p?.excerpt || ""} className="admin-input" /></label>
          <label className="label label-caps">Body<span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, color: "#8c95a8" }}> · HTML allowed (&lt;p&gt;, &lt;h2&gt;, &lt;ul&gt;, &lt;a&gt;, &lt;img&gt;)</span><textarea name="body" rows={18} defaultValue={p?.body || ""} className="admin-input" style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }} /></label>
        </Card>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Card title="Publishing">
            <label className="label label-caps">Status<select name="status" defaultValue={p?.status || "draft"} className="admin-input admin-input-sm"><option value="draft">Draft</option><option value="published">Published</option></select></label>
            <label className="label label-caps">Section<select name="scope" defaultValue={p?.scope || "news"} className="admin-input admin-input-sm"><option value="news">News & Insights</option><option value="caribbean">Caribbean Blog</option></select></label>
            <label className="label label-caps">Category<input name="category" list="cats" defaultValue={p?.category || "Healthy Home Resources"} className="admin-input admin-input-sm" /><datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist><span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, fontSize: 11, color: "#8c95a8" }}>Use “{WELLNESS_CATEGORY}” to show the article on the WELLness Resources page and in its RSS feed.</span></label>
            <label className="label label-caps">Slug<input name="slug" defaultValue={p?.slug || ""} placeholder="auto from title" className="admin-input admin-input-sm" /></label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}><input type="checkbox" name="featured" defaultChecked={p?.featured} />Featured (pinned first on the homepage row)</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="submit" name="intent" value="save" className="btn btn-ghost btn-sm" style={{ borderRadius: 10 }}>Save</button>
              <button type="submit" name="intent" value="publish" className="btn btn-navy btn-sm" style={{ borderRadius: 10 }}>{p?.status === "published" ? "Save & re-publish" : "Publish now"}</button>
            </div>
            <Link href="/admin/content/posts" style={{ fontSize: 12, color: "#6b7486" }}>← Back to posts</Link>
          </Card>
          <Card title="Product & Design inquiry" sub="“Inspired by what you see?” at the bottom of the article, linking to the Product & Design form">
            <label className="label label-caps">Show the CTA<select name="inquiryShow" defaultValue={inquiry.show} className="admin-input admin-input-sm"><option value="auto">Automatic (on for {autoCats} articles)</option><option value="on">Always show on this article</option><option value="off">Hide on this article</option></select></label>
            <span style={{ fontSize: 11, color: "#8c95a8", lineHeight: 1.5 }}>{p ? (showsNow ? "Showing on this article now." : "Not showing on this article now.") : "Applies once the article is saved."} Works in either section, News & Insights or the Caribbean Blog.{pi.articlesOn ? "" : " The automatic setting is switched off site-wide in Form builder → Product & Design form."}</span>
            <label className="label label-caps">Headline<input name="inquiryHeading" defaultValue={inquiry.heading} placeholder={pi.heading} className="admin-input admin-input-sm" /></label>
            <label className="label label-caps">Button text<input name="inquiryButton" defaultValue={inquiry.button} placeholder={pi.button} className="admin-input admin-input-sm" /></label>
            <label className="label label-caps">Featured manufacturer<input name="inquiryManufacturer" defaultValue={inquiry.featuredManufacturer} placeholder="Optional — recorded on every inquiry from this article" className="admin-input admin-input-sm" /></label>
            <span style={{ fontSize: 11, color: "#8c95a8", lineHeight: 1.5 }}>Leave the headline and button blank to use the site-wide wording. Visitors never see the manufacturer; it is attached to their inquiry in Leads.</span>
          </Card>
          <Card title="Cover image">
            <ImagePicker name="imageUrl" fileName="image_file" defaultValue={p?.imageUrl || ""} preview={p?.imageUrl ? resolveImg(map, p.imageUrl) : undefined} showUrl layout="stack" width="100%" height={150} />
          </Card>
          {p?.origin === "rss" && <Card title="Source"><a href={p.sourceUrl || "#"} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: "#3f9ad9", wordBreak: "break-all" }}>{p.sourceUrl}</a><span style={{ fontSize: 12, color: "#6b7486" }}>RSS imports link out to the original article. Add a body to turn this into a full post.</span></Card>}
        </div>
      </form>
    </AdminShell>
  );
}
