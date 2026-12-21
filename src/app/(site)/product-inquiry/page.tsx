import type { Metadata } from "next";
import Link from "next/link";
import SiteFrame from "@/components/site/SiteFrame";
import ProductInquiryForm from "@/components/site/ProductInquiryForm";
import { ArrowLeft } from "@/components/ui/Icons";
import { resolveInquirySource } from "@/lib/server/product-inquiry";
import { getSetting } from "@/lib/server/settings";
import { activeCategories, CONTACT_METHODS, episodeLabel } from "@/lib/product-inquiry";

export const dynamic = "force-dynamic";
// One central form reached from many CTAs: keep it out of search results; the videos and articles are what should rank.
export const metadata: Metadata = {
  title: "Request Product & Design Information",
  description: "Ask Grace In Design about the products and design solutions featured in our videos and articles.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/product-inquiry" },
};

/**
 * The master Product & Design inquiry form. Every "Inspired by what you see?" CTA links here with `?ref=` naming the
 * video, article, service page or page it sits under; the reference is looked up in the CMS (src/lib/server/product-inquiry.ts), so
 * the page can say what the visitor is asking about and offer a way straight back to it.
 */
export default async function ProductInquiryPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[] }> }) {
  const sp = await searchParams;
  const ref = typeof sp.ref === "string" ? sp.ref : null;
  const [source, s] = await Promise.all([resolveInquirySource(ref), getSetting("product_inquiry")]);
  const back = source ? { href: source.url, label: source.kind === "video" ? "Back to the video" : source.kind === "article" ? "Back to the article" : `Back to ${source.kind === "service" ? source.title : source.pageLabel}` } : null;
  const active = source?.kind === "video" ? "hbd" : source?.kind === "article" ? (source.pageLabel === "Caribbean Blog" ? "caribbean" : "news") : source?.kind === "service" ? "services" : "none";
  return (
    <SiteFrame label="Product & Design Information" active={active}>
      <section className="gx" style={{ paddingTop: 56, paddingBottom: 104 }}>
        <div style={{ maxWidth: 820, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>
          {back && <Link href={back.href} className="eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: 8, alignSelf: "flex-start" }}><ArrowLeft size={14} /> {back.label}</Link>}
          <header style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span className="eyebrow">Product &amp; Design Information</span>
            <h1 className="h1" style={{ fontSize: 52 }}>{s.heading}</h1>
            <p className="lede" style={{ maxWidth: 680 }}>{s.description}</p>
          </header>
          {source && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "16px 20px", borderRadius: 14, background: "#f2f8fd", border: "1px solid #e6f3fc" }}>
              <span className="label-caps">You&rsquo;re asking about</span>
              <span style={{ fontSize: 16, fontWeight: 600, color: "#1a2238", lineHeight: 1.4 }}>{source.title}</span>
              {(source.episode || source.pageLabel !== source.title) && <span style={{ fontSize: 13, color: "#6b7486" }}>{[source.pageLabel !== source.title && source.pageLabel, episodeLabel(source.episode)].filter(Boolean).join(" · ")}</span>}
            </div>
          )}
          <ProductInquiryForm
            inquiryRef={source?.ref ?? null}
            heading={s.formHeading}
            submitLabel={s.submitLabel || "Connect with GID"}
            categories={activeCategories(s)}
            contactMethods={[...CONTACT_METHODS]}
            confirmEmail={s.confirmVisitor}
            back={back}
          />
        </div>
      </section>
    </SiteFrame>
  );
}
