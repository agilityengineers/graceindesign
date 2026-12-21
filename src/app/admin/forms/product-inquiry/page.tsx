import Link from "next/link";
import { and, eq, isNotNull, ne, sql, desc } from "drizzle-orm";
import { requireArea } from "@/lib/auth/session";
import { db, leads } from "@/lib/db";
import { getSettings } from "@/lib/server/settings";
import AdminShell from "@/components/admin/AdminShell";
import { Card } from "@/components/admin/ui";
import Toast from "@/components/admin/Toast";
import FormTabs from "@/components/admin/FormTabs";
import InquiryCategoriesEditor from "@/components/admin/InquiryCategoriesEditor";
import { saveProductInquirySettings } from "@/lib/actions/forms";
import { PRODUCT_INQUIRY_KIND } from "@/lib/product-inquiry";
import { slackConfigured } from "@/lib/server/slack";

export const metadata = { title: "Product & Design form" };
export const dynamic = "force-dynamic";

const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, fontSize: 13 };
const hint: React.CSSProperties = { fontSize: 11, color: "#8c95a8", lineHeight: 1.5 };

/**
 * Admin for Product & Design inquiries (src/lib/product-inquiry.ts): the CTA wording, where the CTAs show, the master
 * form's categories and who hears about a new inquiry. Everything is editable here without a developer.
 */
export default async function ProductInquiryAdmin() {
  const user = await requireArea("forms");
  const { product_inquiry: s, notifications: n } = await getSettings(["product_inquiry", "notifications"]);
  // Which content brings in inquiries: the dashboard view of the source tracking.
  // Consultations count too when a video's CTA opened the consultation form (they carry the video as `source_title`).
  const [top, [total], [consults]] = await Promise.all([
    db.select({ title: leads.sourceTitle, label: leads.sourceLabel, kind: leads.kind, n: sql<number>`count(*)` }).from(leads).where(and(isNotNull(leads.sourceTitle), ne(leads.sourceTitle, ""))).groupBy(leads.sourceTitle, leads.sourceLabel, leads.kind).orderBy(desc(sql`count(*)`)).limit(10),
    db.select({ n: sql<number>`count(*)` }).from(leads).where(eq(leads.kind, PRODUCT_INQUIRY_KIND)),
    db.select({ n: sql<number>`count(*)` }).from(leads).where(and(ne(leads.kind, PRODUCT_INQUIRY_KIND), isNotNull(leads.sourceTitle), ne(leads.sourceTitle, ""))),
  ]);
  return (
    <AdminShell user={user} active="forms" title="Form builder" subtitle="The Product & Design inquiry CTA and its master form" actions={<FormTabs active="product" />}>
      <Toast />
      <form action={saveProductInquirySettings} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)", gap: 20, alignItems: "start" }} className="g2">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Card title="CTA wording" sub="Used under every video and article, and by every CTA block whose own wording is blank">
            <label className="label label-caps">Heading<input name="heading" defaultValue={s.heading} className="admin-input admin-input-sm" maxLength={160} /></label>
            <label className="label label-caps">Description<textarea name="description" rows={3} defaultValue={s.description} className="admin-input" maxLength={600} /></label>
            <label className="label label-caps">Button<input name="button" defaultValue={s.button} className="admin-input admin-input-sm" maxLength={80} /></label>
            <label className="label label-caps">Video CTA → product information form<input name="videoLink" defaultValue={s.videoLink} className="admin-input admin-input-sm" maxLength={80} /></label>
            <label className="label label-caps">Video CTA → GID consultation form<input name="videoConsultLink" defaultValue={s.videoConsultLink} className="admin-input admin-input-sm" maxLength={80} /></label>
            <span style={hint}>The button beside “Watch now” on each Home Health Series video. These are the defaults; any one video can have its own text.</span>
          </Card>
          <Card title="Master form" sub="One form for every CTA, at /product-inquiry">
            <label className="label label-caps">Question above the categories<input name="formHeading" defaultValue={s.formHeading} className="admin-input admin-input-sm" maxLength={160} /></label>
            <span className="label-caps">Categories (visitors can pick several)</span>
            <InquiryCategoriesEditor initial={s.categories} />
            <label className="label label-caps">Submit button<input name="submitLabel" defaultValue={s.submitLabel} className="admin-input admin-input-sm" maxLength={60} /></label>
            <span style={hint}>The form also asks for name and email (required), phone (optional, required if they prefer a call or text), city and state/country, preferred method of contact and any additional information.</span>
            <Link href="/product-inquiry" target="_blank" className="link-btn" style={{ fontSize: 12 }}>Open the live form →</Link>
          </Card>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Card title="Where the CTA shows">
            <label style={row}>CTA beside every Home Health Series video<input type="checkbox" name="videoLinksOn" defaultChecked={s.videoLinksOn} /></label>
            <span style={hint}>Each video&rsquo;s CTA is managed on its own in <Link href="/admin/content?page=home-health" className="link-btn">Content → Home Health Series</Link> (Featured episode and Episode carousel blocks): <strong>CTA text</strong>, <strong>CTA leads to</strong> (product information form, GID consultation form, or another page or website), <strong>CTA link</strong>, <strong>Hide the CTA on this video</strong> and <strong>Featured manufacturer</strong>. Every lead from a video records its title, episode number and featured manufacturer, whichever form it reaches.</span>
            <label style={row}>CTA at the bottom of articles in these categories<input type="checkbox" name="articlesOn" defaultChecked={s.articlesOn} /></label>
            <input name="articleCategories" defaultValue={s.articleCategories.join(", ")} placeholder="e.g. WELLness, Aging In Place" className="admin-input admin-input-sm" aria-label="Article categories that show the CTA automatically" />
            <span style={hint}>Comma-separated; works in News &amp; Insights and the Caribbean Blog. Any other article can switch it on (or off), change its headline and button, and set a featured manufacturer in <Link href="/admin/content/posts" className="link-btn">Content → Posts</Link>.</span>
            <span style={{ ...hint, color: "#4b5569" }}><strong>It can go anywhere:</strong></span>
            <span style={hint}>• <strong>Any page</strong> (Home, Healthy Home Resources, Caribbean Connection, AIP Products, custom pages…): add a “Product &amp; Design inquiry CTA” block in <Link href="/admin/content" className="link-btn">Content → Pages</Link>; Show/Hide switches it on or off.</span>
            <span style={hint}>• <strong>Any service page</strong>: switch it on in <Link href="/admin/content/services" className="link-btn">Content → Services</Link> → the service → Product &amp; Design inquiry. It sits just above the consultation form.</span>
          </Card>
          <Card title="Notifications" sub="Who hears about a new inquiry">
            <label style={row}>Email the sales inbox<input type="checkbox" name="emailTeam" defaultChecked={s.emailTeam} /></label>
            <span style={hint}>Goes to <strong>{n.salesEmail}</strong> (change it in <Link href="/admin/forms" className="link-btn">Consultation form → Notifications</Link>).</span>
            <label style={row}>Post to Slack{slackConfigured() ? "" : " (SLACK_WEBHOOK_URL not set — logged only)"}<input type="checkbox" name="slackTeam" defaultChecked={s.slackTeam} /></label>
            <label style={row}>Text Grace<input type="checkbox" name="smsTeam" defaultChecked={s.smsTeam} /></label>
            <label style={row}>Email the visitor an acknowledgement<input type="checkbox" name="confirmVisitor" defaultChecked={s.confirmVisitor} /></label>
            <span style={hint}>A short thank-you from consultation@ listing what they asked about. It doesn&rsquo;t promise a response time.</span>
          </Card>
          <Card title="Inquiries so far" sub={`${Number(total?.n || 0)} Product & Design inquir${Number(total?.n || 0) === 1 ? "y" : "ies"} · ${Number(consults?.n || 0)} consultation${Number(consults?.n || 0) === 1 ? "" : "s"} from videos`}>
            {top.length ? top.map((t) => <div key={`${t.title}-${t.label}-${t.kind}`} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}><span style={{ minWidth: 0 }}><strong style={{ fontWeight: 600 }}>{t.title}</strong><span style={{ color: "#8c95a8" }}> · {t.label}</span>{t.kind !== PRODUCT_INQUIRY_KIND && <span className="tag" style={{ marginLeft: 6, background: "#e6f3fc", color: "#1f6fa8" }}>Consultation</span>}</span><span style={{ fontWeight: 600 }}>{Number(t.n)}</span></div>) : <span style={{ fontSize: 13, color: "#8c95a8" }}>No inquiries yet. Each one will show the video or article it came from.</span>}
            <Link href="/admin/leads?type=product_inquiry" className="link-btn" style={{ fontSize: 12 }}>View in Leads →</Link>
          </Card>
          <button type="submit" className="btn btn-navy btn-sm" style={{ borderRadius: 10, alignSelf: "flex-start" }}>Save Product &amp; Design form</button>
        </div>
      </form>
    </AdminShell>
  );
}
