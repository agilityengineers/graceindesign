import Link from "next/link";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { requireArea } from "@/lib/auth/session";
import { db, orders, orderItems, products, productReviews } from "@/lib/db";
import { env } from "@/lib/env";
import AdminShell from "@/components/admin/AdminShell";
import { Card, Stat, Empty } from "@/components/admin/ui";
import Toast from "@/components/admin/Toast";
import ConfirmButton from "@/components/admin/Confirm";
import { orderAction, reviewAction } from "@/lib/actions/store";
import { salesSummary, thrivecartConfigured } from "@/lib/server/store";
import { storageBackend, r2PublicReady } from "@/lib/server/storage";
import { formatCents, orderPath } from "@/lib/store";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Shop orders" };
export const dynamic = "force-dynamic";
const pill = (bg: string, fg: string) => ({ padding: "3px 9px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: bg, color: fg, whiteSpace: "nowrap" as const });
const th = { textAlign: "left" as const, padding: "8px 10px", fontSize: 11, fontWeight: 600, color: "#8c95a8", textTransform: "uppercase" as const, letterSpacing: ".06em", borderBottom: "1px solid #eef0f4" };
const td = { padding: "10px", fontSize: 13, borderBottom: "1px solid #f2f4f7", verticalAlign: "top" as const };

/** Sales reported by ThriveCart, what each buyer was sent, and buyers' reviews waiting for approval. */
export default async function OrdersAdmin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireArea("products");
  const tab = (await searchParams).tab === "reviews" ? "reviews" : "orders";
  const [summary, rows, reviews] = await Promise.all([
    salesSummary(),
    db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200),
    db.select({ r: productReviews, title: products.title, slug: products.slug }).from(productReviews).innerJoin(products, eq(products.id, productReviews.productId)).orderBy(sql`case ${productReviews.status} when 'pending' then 0 else 1 end`, desc(productReviews.createdAt)).limit(200),
  ]);
  const items = rows.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, rows.map((r) => r.id))) : [];
  const pending = reviews.filter((x) => x.r.status === "pending").length;
  const tcReady = thrivecartConfigured(); const backend = storageBackend();
  const hookUrl = `${env.baseUrl}/api/webhooks/thrivecart`;
  return (
    <AdminShell user={user} active="orders" title="Shop orders" subtitle={`${summary.orders} paid order${summary.orders === 1 ? "" : "s"} · ${pending} review${pending === 1 ? "" : "s"} to approve`} actions={<Link href="/admin/products" className="btn btn-ghost btn-sm" style={{ height: 40, borderRadius: 10 }}>Products →</Link>}>
      <Toast />
      <div role="status" style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", borderRadius: 10, fontSize: 12.5, lineHeight: 1.6, background: tcReady ? "#eaf6ee" : "#fff6e5", border: `1px solid ${tcReady ? "#cfe8d6" : "#f3dfb6"}` }}>
        {tcReady
          ? <span><strong>ThriveCart is connected.</strong> Sales arrive at <code>{hookUrl}</code>. Add that address in ThriveCart → Settings → API &amp; Webhooks → Webhooks if it isn&apos;t there yet.</span>
          : <span><strong>ThriveCart isn&apos;t connected yet,</strong> so sales can&apos;t reach the site. Put the account&apos;s secret word (ThriveCart → Settings → API &amp; Webhooks → ThriveCart order validation) in Replit Secrets as <code>THRIVECART_SECRET</code>, then add <code>{hookUrl}</code> under Webhooks.</span>}
        <span>Files are stored in <strong>{backend === "r2" ? "Cloudflare R2" : backend === "replit" ? "Replit Object Storage" : "this computer (development)"}</strong>{backend === "r2" ? (r2PublicReady() ? "; site images are served from Cloudflare, and downloads through five-minute Cloudflare links." : "; downloads go through five-minute Cloudflare links. Site images are still served through the site (no public bucket set).") : ". Downloads are streamed through the site until Cloudflare R2 is set up (docs/cloudflare-storage.md)."}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
        <Stat label="Today" value={formatCents(summary.today) || "$0"} />
        <Stat label="Last 30 days" value={formatCents(summary.days30) || "$0"} />
        <Stat label="All time" value={formatCents(summary.allTime) || "$0"} />
        <Stat label="Paid orders" value={summary.orders} delta={summary.refunded ? `${summary.refunded} refunded` : undefined} />
      </div>
      <span style={{ fontSize: 11, color: "#8c95a8" }}>Totals count paid, live orders. Refunded and test-mode orders are left out. Fees, taxes and affiliate payouts are in ThriveCart and Stripe.</span>

      <nav aria-label="Orders or reviews" style={{ display: "flex", gap: 8 }}>
        <Link href="/admin/orders" className={`pill${tab === "orders" ? " is-on" : ""}`}>Orders</Link>
        <Link href="/admin/orders?tab=reviews" className={`pill${tab === "reviews" ? " is-on" : ""}`}>Reviews{pending ? ` (${pending} to approve)` : ""}</Link>
      </nav>

      {tab === "orders" && (<>
        {summary.byProduct.length > 0 && (
          <Card title="Sales by product">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Product</th><th style={{ ...th, textAlign: "right" }}>Sold</th><th style={{ ...th, textAlign: "right" }}>Revenue</th></tr></thead>
              <tbody>{summary.byProduct.map((b, i) => <tr key={`${b.productId}-${i}`}><td style={td}>{b.productId ? <Link href={`/admin/products/${b.productId}`} style={{ color: "#1a2238", fontWeight: 600 }}>{b.title}</Link> : <>{b.title} <span style={pill("#fff4d6", "#7a5a00")}>not linked to a product</span></>}</td><td style={{ ...td, textAlign: "right" }}>{b.units}</td><td style={{ ...td, textAlign: "right" }}>{b.cents ? formatCents(b.cents) : "—"}</td></tr>)}</tbody>
            </table>
          </Card>
        )}
        <Card title="Orders" sub="Newest first, up to 200.">
          {rows.length === 0 ? <Empty>No orders yet. The first sale through ThriveCart will appear here within seconds.</Empty> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                <thead><tr><th style={th}>Order</th><th style={th}>Buyer</th><th style={th}>Bought</th><th style={{ ...th, textAlign: "right" }}>Total</th><th style={th}>Delivery</th><th style={th}></th></tr></thead>
                <tbody>{rows.map((o) => { const mine = items.filter((i) => i.orderId === o.id); const unlinked = mine.filter((i) => i.productId === null); const count = Object.values(o.downloads || {}).reduce((a, b) => a + b, 0); return (
                  <tr key={o.id}>
                    <td style={td}><strong>{o.externalId}</strong><br /><span style={{ fontSize: 11.5, color: "#6b7486" }}>{fmtDateTime(o.createdAt)}</span>{o.mode === "test" && <><br /><span style={pill("#e6f3fc", "#1a2238")}>test</span></>}</td>
                    <td style={td}>{o.name || "—"}<br /><span style={{ fontSize: 11.5, color: "#6b7486" }}>{o.email}</span></td>
                    <td style={td}>{mine.map((i) => <div key={i.id}>{i.name}{i.productId === null && <> <span style={pill("#fff4d6", "#7a5a00")} title="Type this code into the product's ThriveCart product ID field">{i.ref}</span></>}</div>)}{unlinked.length > 0 && <span style={{ fontSize: 11.5, color: "#7a5a00" }}>Not linked to a product yet: put the code on the product in Admin → Products and its files go out.</span>}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{formatCents(o.totalCents, o.currency) || "—"}</td>
                    <td style={td}>{o.status !== "paid" ? <span style={pill("#f2f4f7", "#6b7486")}>refunded · closed</span> : o.deliveredAt ? <span style={pill("#dcefe4", "#1f6b3f")}>emailed</span> : <span style={pill("#fff4d6", "#7a5a00")}>waiting</span>}<br /><span style={{ fontSize: 11.5, color: "#6b7486" }}>{count} download{count === 1 ? "" : "s"}</span></td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      <form action={orderAction} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                        <input type="hidden" name="orderId" value={o.id} />
                        <Link href={orderPath(o.token)} target="_blank" className="link-btn">Buyer&apos;s page ↗</Link>
                        {o.status === "paid" && <button type="submit" name="op" value="resend" className="link-btn">Send email again</button>}
                        {o.status === "paid" && count > 0 && <button type="submit" name="op" value="reset" className="link-btn">Reset download counts</button>}
                        {o.status === "paid" ? <ConfirmButton name="op" value="close" message="Close this order's downloads? The buyer's link will stop working. (Refund the money in ThriveCart; this only closes the files.)">Close downloads</ConfirmButton> : <button type="submit" name="op" value="reopen" className="link-btn">Reopen downloads</button>}
                      </form>
                    </td>
                  </tr>); })}</tbody>
              </table>
            </div>)}
        </Card>
      </>)}

      {tab === "reviews" && (
        <Card title="Reviews" sub="Every review comes from a buyer's order page. It shows on the product page once approved.">
          {reviews.length === 0 ? <Empty>No reviews yet. Buyers are invited a week after their purchase.</Empty> : reviews.map(({ r, title, slug }) => (
            <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "12px 14px", borderRadius: 10, border: "1px solid #eef0f4", background: r.status === "pending" ? "#fffdf5" : "#fff" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                <span style={{ color: "#e0a100", letterSpacing: 1 }} aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}<span style={{ color: "#d9dee7" }}>{"★".repeat(5 - r.rating)}</span></span>
                <strong>{slug ? <Link href={`/shop/${slug}`} target="_blank" style={{ color: "#1a2238" }}>{title}</Link> : title}</strong>
                <span style={{ color: "#6b7486" }}>{r.name || "No name given"} · {fmtDateTime(r.createdAt)}</span>
                <span style={r.status === "approved" ? pill("#dcefe4", "#1f6b3f") : r.status === "pending" ? pill("#fff4d6", "#7a5a00") : pill("#f2f4f7", "#6b7486")}>{r.status}</span>
              </div>
              {r.title && <span style={{ fontSize: 13.5, fontWeight: 600 }}>{r.title}</span>}
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-line" }}>{r.body}</p>
              <form action={reviewAction} style={{ display: "flex", gap: 14 }}>
                <input type="hidden" name="reviewId" value={r.id} />
                {r.status !== "approved" && <button type="submit" name="op" value="approve" className="link-btn">Approve</button>}
                {r.status !== "hidden" && <button type="submit" name="op" value="hide" className="link-btn link-muted">Hide</button>}
                <ConfirmButton name="op" value="delete" message="Delete this review for good?">Delete</ConfirmButton>
              </form>
            </div>))}
        </Card>
      )}
    </AdminShell>
  );
}
