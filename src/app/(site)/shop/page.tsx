import type { Metadata } from "next";
import Link from "next/link";
import SiteFrame from "@/components/site/SiteFrame";
import ShopCard from "@/components/site/shop/ShopCard";
import { getShopProducts } from "@/lib/data/shop";
import { matchesSearch, SHOP_PATH } from "@/lib/store";
import { getSetting } from "@/lib/server/settings";
import { shopPageText } from "@/lib/site-labels";

export const dynamic = "force-dynamic";
/** The page's own wording is edited in Site settings → Shop page. */
export async function generateMetadata(): Promise<Metadata> {
  const t = shopPageText(await getSetting("shop_page"));
  return { title: t.seoTitle, description: t.seoDescription, alternates: { canonical: SHOP_PATH } };
}
type SP = { searchParams: Promise<{ q?: string; category?: string }> };

const href = (q: string, category: string) => { const p = new URLSearchParams(); if (q) p.set("q", q); if (category) p.set("category", category); const s = p.toString(); return s ? `${SHOP_PATH}?${s}` : SHOP_PATH; };

/** The storefront: search, category filter, a featured row, then everything. Filters live in the address (?q=&category=), so they work without JavaScript and can be shared. */
export default async function ShopIndex({ searchParams }: SP) {
  const sp = await searchParams;
  const q = (sp.q || "").trim().slice(0, 80);
  const [all, t] = [await getShopProducts(), shopPageText(await getSetting("shop_page"))];
  const categories = Array.from(new Set(all.map((p) => p.category))).filter(Boolean);
  const category = categories.includes(sp.category || "") ? sp.category! : "";
  const list = all.filter((p) => (!category || p.category === category) && matchesSearch(p, q));
  const browsing = !q && !category;
  const featured = browsing ? all.filter((p) => p.featured).slice(0, 3) : [];
  return (
    <SiteFrame label="Shop" active="shop">
      <section className="gx" style={{ paddingTop: 72, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 32 }}>
        <header style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 760 }}>
          <span className="eyebrow">{t.eyebrow}</span>
          <h1 className="h1" style={{ fontSize: 52 }}>{t.title}</h1>
          <p className="lede">{t.intro}</p>
        </header>
        {all.length === 0 ? (
          <p style={{ padding: "28px 32px", borderRadius: 16, border: "1px solid #e9ecf1", background: "#fff", fontSize: 15, color: "#4b5569", maxWidth: 640 }}>{t.emptyMessage}</p>
        ) : (<>
          <form action={SHOP_PATH} role="search" style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 560 }}>
            {category && <input type="hidden" name="category" value={category} />}
            <label style={{ flex: "1 1 240px" }}><span className="sr-only">Search the shop</span><input name="q" type="search" defaultValue={q} placeholder="Search guides and checklists" className="input input-lg" /></label>
            <button type="submit" className="btn btn-navy" style={{ height: 46 }}>Search</button>
          </form>
          {categories.length > 1 && (
            <nav aria-label="Filter by category" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {["", ...categories].map((c) => <Link key={c || "all"} href={href(q, c)} className={`pill${category === c ? " is-on" : ""}`} aria-current={category === c ? "true" : undefined}>{c || "All"}</Link>)}
            </nav>
          )}
          {featured.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h2 className="h3">Featured</h2>
              <div className="g3" style={{ gap: 24 }}>{featured.map((p) => <ShopCard key={p.id} p={p} />)}</div>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <h2 className="h3" aria-live="polite">{browsing ? "All products" : `${list.length} result${list.length === 1 ? "" : "s"}${q ? ` for “${q}”` : ""}${category ? ` in ${category}` : ""}`}</h2>
            {list.length === 0
              ? <p style={{ fontSize: 15, color: "#4b5569" }}>Nothing matches that. <Link href={SHOP_PATH} style={{ color: "#3f9ad9", fontWeight: 600 }}>See everything →</Link></p>
              : <div className="g4" style={{ gap: 24 }}>{list.map((p) => <ShopCard key={p.id} p={p} />)}</div>}
          </div>
          <p style={{ fontSize: 13.5, color: "#6b7486" }}>Already bought something and can&apos;t find the email? <Link href={`${SHOP_PATH}/downloads`} style={{ color: "#3f9ad9", fontWeight: 600 }}>Get your download links again →</Link></p>
        </>)}
      </section>
    </SiteFrame>
  );
}
