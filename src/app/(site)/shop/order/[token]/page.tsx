import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteFrame from "@/components/site/SiteFrame";
import ReviewForm from "@/components/site/shop/ReviewForm";
import { getOrderByToken, orderFiles } from "@/lib/server/store";
import { getMediaMap, resolveImg } from "@/lib/data/media";
import { fmtDate } from "@/lib/utils";
import { fileSizeLabel, downloadLimitReached, publicReviewerName, shopPath, SHOP_PATH } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your downloads", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A buyer's own page: the files they bought and a place to review them. The token in the address is the key, so the page is never indexed and sends no referrer. */
export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const order = await getOrderByToken(token);
  if (!order) notFound();
  const [groups, map] = await Promise.all([orderFiles(order.id), getMediaMap()]);
  const refunded = order.status !== "paid";
  const ready = groups.filter((g) => g.files.length > 0);
  return (
    <SiteFrame label="Shop" active="shop" privatePage>
      <section className="gx" style={{ paddingTop: 72, paddingBottom: 104, maxWidth: 860, display: "flex", flexDirection: "column", gap: 28 }}>
        <header style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span className="eyebrow">Order {order.externalId} · {fmtDate(order.createdAt, { month: "long", day: "numeric", year: "numeric" })}</span>
          <h1 className="h2">{refunded ? "This order was refunded" : "Your downloads"}</h1>
          <p className="lede" style={{ fontSize: 16 }}>{refunded ? "Its downloads are closed. If that's a mistake, reply to your order email and we'll put it right." : "Thank you for your purchase. Bookmark this page or keep your order email: this link is how you come back to your files."}</p>
        </header>
        {order.mode === "test" && <div role="status" style={{ padding: "12px 16px", borderRadius: 12, background: "#fff6e5", border: "1px solid #f3dfb6", fontSize: 13.5 }}>This is a test order (ThriveCart test mode).</div>}
        {!refunded && ready.length === 0 && <div role="status" style={{ padding: "20px 24px", borderRadius: 14, background: "#eef6fc", border: "1px solid #cfe3f3", fontSize: 15, lineHeight: 1.6 }}>We&apos;re getting your files ready. You&apos;ll receive an email as soon as they are here; there is nothing more you need to do.</div>}
        {!refunded && ready.map((g) => (
          <article key={g.product.id} style={{ display: "flex", flexDirection: "column", gap: 16, padding: "22px 24px", borderRadius: 16, background: "#fff", border: "1px solid #e9ecf1" }}>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              {g.product.imageUrl && <img src={resolveImg(map, g.product.imageUrl)} alt="" style={{ width: 72, height: 54, borderRadius: 10, objectFit: "cover", flex: "none", background: "#f7f8fa" }} />}
              <h2 style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.3 }}>{g.product.slug ? <Link href={shopPath(g.product.slug)} style={{ color: "inherit" }}>{g.product.title}</Link> : g.product.title}</h2>
            </div>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {g.files.map((f) => { const spent = downloadLimitReached(order.downloads, f.id); return (
                <li key={f.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", padding: "12px 14px", borderRadius: 12, background: "#f7f8fa" }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ fontSize: 14.5, fontWeight: 600, overflowWrap: "anywhere" }}>{f.name}</span><span style={{ fontSize: 12.5, color: "#6b7486" }}>{fileSizeLabel(f.size)}</span></span>
                  {spent
                    ? <span style={{ fontSize: 12.5, color: "#9a3c1e", maxWidth: 260 }}>Download limit reached. Reply to your order email for help.</span>
                    : <a href={`/api/shop/download/${order.token}/${f.id}`} className="btn btn-navy" style={{ height: 42 }} download>Download</a>}
                </li>); })}
            </ul>
          </article>
        ))}
        {!refunded && groups.some((g) => g.bought) && (
          <section id="review" aria-labelledby="review-h" style={{ display: "flex", flexDirection: "column", gap: 20, paddingTop: 12, scrollMarginTop: 96 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <h2 id="review-h" className="h3">Leave a review</h2>
              <p style={{ fontSize: 14.5, color: "#4b5569" }}>Tell other families what you thought. Your email address is never shown.</p>
            </div>
            {groups.filter((g) => g.bought).map((g) => (
              <div key={g.product.id} style={{ padding: "22px 24px", borderRadius: 16, background: "#fff", border: "1px solid #e9ecf1" }}>
                <ReviewForm token={order.token} productId={g.product.id} productTitle={g.product.title} defaultName={publicReviewerName(order.name) === "Verified buyer" ? "" : order.name || ""} />
              </div>
            ))}
          </section>
        )}
        <p style={{ fontSize: 13.5, color: "#6b7486" }}><Link href={SHOP_PATH} style={{ color: "#3f9ad9", fontWeight: 600 }}>← Back to the shop</Link></p>
      </section>
    </SiteFrame>
  );
}
