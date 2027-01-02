import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteFrame from "@/components/site/SiteFrame";
import ShopCard from "@/components/site/shop/ShopCard";
import Stars from "@/components/site/shop/Stars";
import ProductGallery from "@/components/site/shop/ProductGallery";
import BuyButton from "@/components/site/shop/BuyButton";
import { getShopProduct, getShopProducts, getApprovedReviews, getIncludedFiles, type ShopProduct } from "@/lib/data/shop";
import { getCurrentUser, can } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { fmtDate } from "@/lib/utils";
import { relatedProducts, publicReviewerName, fileSizeLabel, shopPath, SHOP_PATH } from "@/lib/store";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params; const p = await getShopProduct(slug); if (!p) return {};
  const description = (p.description || p.longDescription).replace(/\s+/g, " ").trim().slice(0, 300);
  const images = p.img ? [p.img] : undefined;
  return { title: p.title, description, alternates: { canonical: shopPath(p.slug) }, openGraph: { type: "website", title: p.title, description, url: shopPath(p.slug), images }, twitter: { card: images ? "summary_large_image" : "summary", title: p.title, description, images } };
}

/** schema.org Product, so search results can show the price and star rating. */
function jsonLd(p: ShopProduct, pageUrl: string) {
  return {
    "@context": "https://schema.org", "@type": "Product", name: p.title, description: p.description || p.longDescription, category: p.category, url: pageUrl,
    ...(p.images.length ? { image: p.images.map((i) => new URL(i, pageUrl).href) } : {}),
    brand: { "@type": "Brand", name: "Grace In Design" },
    ...(p.priceCents != null ? { offers: { "@type": "Offer", url: pageUrl, price: (p.priceCents / 100).toFixed(2), priceCurrency: "USD", availability: p.buyUrl ? "https://schema.org/InStock" : "https://schema.org/PreOrder" } } : {}),
    ...(p.rating.count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating.average, reviewCount: p.rating.count } } : {}),
  };
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const p = await getShopProduct(slug, !!user && can(user, "products"));
  if (!p) notFound();
  const [all, reviews, files] = await Promise.all([getShopProducts(), getApprovedReviews(p.id), getIncludedFiles([p.id, ...p.bundleOf])]);
  const inside = p.bundleOf.map((id) => all.find((x) => x.id === id)).filter((x): x is ShopProduct => !!x);
  const related = relatedProducts(p, all.filter((x) => !p.bundleOf.includes(x.id)), 4);
  const pageUrl = `${env.baseUrl}${shopPath(p.slug)}`;
  const body = p.longDescription || p.description;
  return (
    <SiteFrame label="Shop" active="shop">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(p, pageUrl)).replace(/</g, "\\u003c") }} />
      <article className="gx" style={{ paddingTop: 56, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 56 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <Link href={SHOP_PATH} className="eyebrow">← Shop</Link>
          {p.hidden && <div role="status" style={{ padding: "12px 16px", borderRadius: 12, background: "#fff6e5", border: "1px solid #f3dfb6", fontSize: 13.5 }}>This product is hidden. Only signed-in team members can see this page until it is shown in Admin → Products.</div>}
          <div className="g2 g2-stack-md" style={{ gap: 48, alignItems: "start" }}>
            <ProductGallery images={p.images} title={p.title} />
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <span className="eyebrow">{p.category}</span>
              <h1 className="h2" style={{ fontSize: 40 }}>{p.title}</h1>
              {p.rating.count > 0 && <a href="#reviews" style={{ alignSelf: "flex-start" }}><Stars value={p.rating.average} count={p.rating.count} size={16} /></a>}
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 32, fontWeight: 700 }}>{p.price}</span>
                {p.compareAt && <s style={{ fontSize: 18, color: "#8c95a8" }}>{p.compareAt}</s>}
                {p.savings && <span style={{ padding: "4px 10px", borderRadius: 999, background: "#eaf6ee", color: "#1f6b3f", fontSize: 12.5, fontWeight: 700 }}>{p.savings}</span>}
              </div>
              {p.description && <p className="lede" style={{ fontSize: 16 }}>{p.description}</p>}
              {p.buyUrl
                ? <BuyButton href={p.buyUrl} title={p.title} id={p.id} priceCents={p.priceCents} />
                : <span className="btn btn-ghost btn-lg" aria-disabled="true" style={{ alignSelf: "flex-start" }}>Coming soon</span>}
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5, color: "#4b5569" }}>
                <li>✓ {p.type} · delivered to your email in minutes</li>
                <li>✓ Secure checkout · no account needed</li>
                <li>✓ Your download link keeps working, so you can come back to your files</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="g2 g2-stack-md" style={{ gap: 48, alignItems: "start" }}>
          <section aria-labelledby="about" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 id="about" className="h3">About this {inside.length ? "bundle" : "resource"}</h2>
            <div style={{ fontSize: 15.5, lineHeight: 1.75, color: "#2b3347", whiteSpace: "pre-line" }}>{body || "Details are on their way."}</div>
          </section>
          <section aria-labelledby="included" style={{ display: "flex", flexDirection: "column", gap: 14, padding: "24px 26px", borderRadius: 16, background: "#f7f8fa", border: "1px solid #e9ecf1" }}>
            <h2 id="included" className="h3" style={{ fontSize: 22 }}>What you get</h2>
            {inside.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 14.5 }}>{inside.map((x) => <li key={x.id}><Link href={x.href} style={{ color: "#1a2238", fontWeight: 600 }}>{x.title}</Link>{x.price && <span style={{ color: "#6b7486" }}> · {x.price} on its own</span>}</li>)}</ul>}
            {files.length > 0
              ? <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>{files.map((f) => <li key={f.id} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span style={{ overflowWrap: "anywhere" }}>{f.name}</span><span style={{ color: "#6b7486", whiteSpace: "nowrap" }}>{fileSizeLabel(f.size)}</span></li>)}</ul>
              : inside.length === 0 && <p style={{ fontSize: 14, color: "#6b7486" }}>The file list will appear here shortly.</p>}
          </section>
        </div>

        <section id="reviews" aria-labelledby="reviews-h" style={{ display: "flex", flexDirection: "column", gap: 18, scrollMarginTop: 96 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <h2 id="reviews-h" className="h3">Reviews</h2>
            {p.rating.count > 0 && <Stars value={p.rating.average} count={p.rating.count} size={16} />}
          </div>
          {reviews.length === 0
            ? <p style={{ fontSize: 14.5, color: "#6b7486" }}>No reviews yet. Buyers are invited to leave one a week after their purchase.</p>
            : <div className="g2" style={{ gap: 16 }}>{reviews.map((r) => (
                <figure key={r.id} style={{ margin: 0, padding: "20px 22px", borderRadius: 14, background: "#fff", border: "1px solid #e9ecf1", display: "flex", flexDirection: "column", gap: 10 }}>
                  <Stars value={r.rating} size={14} />
                  {r.title && <span style={{ fontSize: 15, fontWeight: 600 }}>{r.title}</span>}
                  <blockquote style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: "#2b3347", whiteSpace: "pre-line" }}>{r.body}</blockquote>
                  <figcaption style={{ fontSize: 12.5, color: "#6b7486" }}>{publicReviewerName(r.name)} · Verified buyer · {fmtDate(r.createdAt, { month: "short", year: "numeric" })}</figcaption>
                </figure>))}</div>}
        </section>

        {related.length > 0 && (
          <section aria-labelledby="related" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <h2 id="related" className="h3">You may also like</h2>
            <div className="g4" style={{ gap: 24 }}>{related.map((x) => <ShopCard key={x.id} p={x} />)}</div>
          </section>
        )}
      </article>
    </SiteFrame>
  );
}
