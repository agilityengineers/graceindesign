import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import CineHero, { type Scene } from "./CineHero";
import { HomeClassicHero } from "./ClassicHero";
import Carousel from "./Carousel";
import Reveal from "./Reveal";
import { ConsultButton } from "./ConsultContext";
import { resolveCtaHref, headerButton, secondaryLink, ctaText, resolveLinkHref, type CtaTarget } from "@/lib/cta-href";
import { navLabels } from "@/lib/site-labels";
import { ResourcePanelProvider, ResourceCardLink, type PanelGroup } from "./ResourcePanel";
import { ArrowRight, ArrowUpRight, Heart, Rss, Play, Globe, Check } from "@/components/ui/Icons";
import { getProducts, getPublishedPosts, getFounder, getServiceList, getCaribbeanData, getAipPartners } from "@/lib/data/site";
import { getMediaMap, resolveDeep, type MediaMap } from "@/lib/data/media";
import { featuredEpisodeOf, carouselEpisodesOf } from "@/lib/episodes";
import { videoAnchor, videoCta } from "@/lib/product-inquiry";
import { InquiryCta, VideoCtaButton } from "./ProductInquiryCta";
import { wellGroupsOf, isDownload, type WellGroup } from "@/lib/wellness";
import { fmtDate, slugify } from "@/lib/utils";
import { retailerLabel, asinFromUrl, amazonCartUrl, withAssociateTag } from "@/lib/retailers";
import { onShelf } from "@/lib/shelves";
import { getAmazonShop, type AmazonShop } from "@/lib/server/amazon";
import { getSetting } from "@/lib/server/settings";
import { safeMapEmbedUrl } from "@/lib/google";

type ProductRow = Awaited<ReturnType<typeof getProducts>>[number];
/** Only the listings on a named shelf when the block names one (`shelf: "aip" | "wellness"`); the whole catalog otherwise. */
function shelfOnly(rows: ProductRow[], shelf: unknown): ProductRow[] { return typeof shelf === "string" && shelf ? rows.filter((p) => onShelf(p.shelves, shelf)) : rows; }
/** Public-facing link fields for a product: the store link with the tracking id and, for Amazon items with an ASIN, the add-to-cart link. */
function shopFields(p: ProductRow, shop: AmazonShop) {
  const asin = p.retailer === "amazon" ? asinFromUrl(p.url) : null;
  return { url: withAssociateTag(p.url, shop.tag), asin, cartUrl: asin && shop.tag && shop.cartButtons ? amazonCartUrl([asin], shop.tag, shop.marketplace) : "" };
}
/** The WELL resources for the pop-open resource panel (ResourcePanel.tsx): a stable `?guide=` slug from the title (duplicates get -2, -3…), the image resolved to a URL and the concept named. */
function panelGroupsOf(groups: WellGroup[], map: MediaMap): PanelGroup[] {
  const seen = new Map<string, number>();
  return groups.map((g) => ({ ...g, resources: g.resources.map((r) => { const base = slugify(r.title) || "guide"; const n = (seen.get(base) || 0) + 1; seen.set(base, n); return { ...r, slug: n > 1 ? `${base}-${n}` : base, img: r.img ? resolveDeep(map, r.img) : "", concept: g.title }; }) }));
}
/** How many cards a `guide_carousel` block shows (`limit`, default 6). */
const carouselLimit = (v: unknown) => (Number(v) > 0 ? Number(v) : 6);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** A call to action that goes where the editor pointed it: a site page, another website, or the consultation form. */
function CtaLink({ target: t, sourceKey, className, style, children }: { target: CtaTarget; sourceKey: string; className: string; style?: CSSProperties; children: ReactNode }) {
  if (t.kind === "external") return <a href={t.href} className={className} style={style} {...(t.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>;
  if (t.kind === "internal") return <Link href={t.href} className={className} style={style}>{children}</Link>;
  return <ConsultButton sourceKey={sourceKey} className={className} style={style}>{children}</ConsultButton>;
}
import CaribbeanForms, { NewsletterForm, SuggestResourceForm, LeadMagnetForm } from "./CaribbeanForms";
import EventsSection from "./EventsSection";
import dynamic from "next/dynamic";

const ConsultForm = dynamic(() => import("./ConsultForm"));
export type Block = { id: number; type: string; content: Record<string, any> };

/** `category` is the `?category=` filter on the page URL (News & Insights archive view). */
export type BlockCtx = { pageKey: string; heroStyle: "classic" | "cinematic"; sourceKey: string; category?: string };
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

export async function RenderBlocks({ blocks, ctx }: { blocks: Block[]; ctx: BlockCtx }) {
  // The guide carousel shows the cards from this page's WELL concepts block, so the two never drift apart.
  const panelGroups = panelGroupsOf(wellGroupsOf(blocks.find((b) => b.type === "wellness_groups")?.content), await getMediaMap());
  const carousel = blocks.find((b) => b.type === "guide_carousel");
  const featured = carousel ? panelGroups.flatMap((g) => g.resources).slice(0, carouselLimit(carousel.content.limit)).map((r) => r.slug) : [];
  const body = (<>
    {blocks.map((b) => <BlockView key={b.id} block={b} ctx={ctx} panelGroups={panelGroups} />)}
    <Reveal />
  </>);
  // A page with WELL resource cards gets the pop-open resource panel the cards open into; every other page renders as before.
  return blocks.some((b) => b.type === "wellness_groups" || b.type === "guide_carousel") ? <ResourcePanelProvider groups={panelGroups} featured={featured}>{body}</ResourcePanelProvider> : body;
}

async function BlockView({ block: b, ctx, panelGroups }: { block: Block; ctx: BlockCtx; panelGroups: PanelGroup[] }) {
  const c = b.content;
  switch (b.type) {
    case "hero": {
      if (ctx.heroStyle === "classic") return <HomeClassicHero kicker={c.kicker} title={c.classic.title} sub={c.classic.sub} cta={c.cta} source={ctx.sourceKey} secondary={c.secondary} secondaryHref={c.secondaryHref} img={c.classic.img} imgAlt={c.classic.imgAlt} stats={c.classic.stats} badgeTitle={c.classic.badgeTitle} badgeSub={c.classic.badgeSub} />;
      return <CineHero kicker={c.kicker} lead={c.lead} tail={c.tail} scenes={c.scenes as Scene[]} scenesLabel={c.scenesLabel} cta={c.cta} ctaSource={ctx.sourceKey} secondary={c.secondary} secondaryHref={c.secondaryHref} slideSeconds={c.slideSeconds} hoverSelects />;
    }
    case "cine_hero": return <CineHero kicker={c.kicker} lead={c.lead} tail={c.tail} scenes={c.scenes as Scene[]} scenesLabel={c.scenesLabel} cta={c.cta} ctaHref={c.ctaHref} ctaSource={c.ctaHref?.startsWith("/contact") ? ctx.sourceKey : undefined} secondary={c.secondary} secondaryHref={c.secondaryHref} sub={c.sub} height={720} hoverSelects={!!c.hoverSelects} wordOnly={!!c.wordOnly} slideSeconds={c.slideSeconds} />;
    case "steps": return (
      <section className="gx g3" style={{ paddingTop: 56, paddingBottom: 56, borderBottom: "1px solid #eef0f4", gap: 0 }}>
        {(c.items as [string, string][]).map(([t, d], k) => <div key={t} className="step-cell" style={{ display: "flex", gap: 18, padding: k === 0 ? "0 40px 0 0" : k === 1 ? "0 40px" : "0 0 0 40px", borderLeft: k ? "1px solid #eef0f4" : 0 }}><span className="display" style={{ fontSize: 44, fontWeight: 500, color: "#6cb6e6", lineHeight: 1 }}>{k + 1}</span><div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={{ fontSize: 16, fontWeight: 600 }}>{t}</span><span style={{ fontSize: 14, lineHeight: 1.6, color: "#6b7486" }}>{d}</span></div></div>)}
      </section>);
    case "services_grid": return (
      <section className="gx" style={{ paddingTop: 104, paddingBottom: 112, display: "flex", flexDirection: "column", gap: 56 }}>
        <div className="g2 g2-stack-sm" style={{ alignItems: "flex-end", gap: 40 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 620 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2" style={{ fontSize: 50, lineHeight: 1.08 }}>{c.title}</h2></div>
          <p style={{ maxWidth: 380, fontSize: 15, lineHeight: 1.7, color: "#6b7486", justifySelf: "end" }}>{c.intro}</p>
        </div>
        <div className="svc-grid" style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 24 }}>
          {(c.cards as any[]).map((s, k) => (
            <article key={s.title} className="card-hover card-lift" style={{ gridColumn: `span ${k < 4 ? 3 : 4}`, display: "flex", flexDirection: "column", background: "#fff", border: "1px solid #e9ecf1", borderRadius: 18, overflow: "hidden" }}>
              <div style={{ position: "relative", height: 230 }}><img src={s.img} alt={s.imgAlt || s.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "26px 26px 28px", flex: 1 }}>
                <span className="eyebrow eyebrow-sm">{s.kicker}</span>
                <h3 style={{ fontSize: 21, fontWeight: 600, lineHeight: 1.25 }}>{s.title}</h3>
                <p style={{ fontSize: 14.5, lineHeight: 1.65, color: "#6b7486", flex: 1, textWrap: "pretty" }}>{s.blurb}</p>
                <Link href={s.href} className="btn btn-outline" style={{ height: 42, padding: "0 20px", fontSize: 13, alignSelf: "flex-start", marginTop: 8 }}>Learn More <ArrowRight /></Link>
              </div>
            </article>))}
        </div>
      </section>);
    case "why_band": return (
      <section className="gx g2 g2-stack-md" style={{ position: "relative", background: "#1a2238", color: "#fff", paddingTop: 96, paddingBottom: 96, gap: 80, alignItems: "center", overflow: "hidden" }}>
        <div style={{ position: "absolute", right: -120, top: -120, width: 420, height: 420, borderRadius: "50%", background: "#6cb6e6", opacity: .12 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 22, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}><img src={c.founderPhoto} alt={c.founderPhotoAlt || "Grace A. Williams, Principal"} style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover", objectPosition: "center 30%", border: "2px solid #6cb6e6" }} /><div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{c.founderName}</span><span style={{ fontSize: 12, color: "#c6cbd6" }}>{c.founderCreds}</span></div></div>
          <span className="eyebrow eyebrow-sky">{c.eyebrow}</span>
          <h2 className="h2" style={{ fontSize: 48, color: "#fff" }}>{c.title}</h2>
          <p style={{ fontSize: 16, lineHeight: 1.75, color: "#c6cbd6", maxWidth: 520 }}>{c.body}</p>
          <ConsultButton sourceKey={ctx.sourceKey} className="btn btn-sky" style={{ height: 54, padding: "0 28px", alignSelf: "flex-start", marginTop: 8, boxShadow: "none" }}>{c.cta}</ConsultButton>
        </div>
        <div className="g2" style={{ gap: 20, position: "relative" }}>
          {(c.cards as [string, string][]).map(([t, d]) => <div key={t} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 28, borderRadius: 16, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)" }}><span className="display" style={{ fontSize: 22, fontWeight: 600 }}>{t}</span><span style={{ fontSize: 13.5, lineHeight: 1.6, color: "#c6cbd6" }}>{d}</span></div>)}
        </div>
      </section>);
    case "product_shelf": {
      const shop = await getAmazonShop();
      let all = await getProducts(!!c.featuredOnly);
      all = shelfOnly(all, c.shelf); // a named shelf (e.g. "wellness"): only the listings the admin put on it
      const cats: string[] = Array.isArray(c.categories) ? c.categories.filter(Boolean) : [];
      if (cats.length) all = all.filter((p) => cats.includes(p.category));
      if (Number(c.limit) > 0) all = all.slice(0, Number(c.limit));
      if (all.length === 0) return null;
      const cards = all.map((p) => ({ ...p, ...shopFields(p, shop) }));
      const asins = cards.map((p) => p.asin).filter((a): a is string => !!a);
      const cartAll = c.cartAll !== false && shop.cartButtons && shop.tag && asins.length > 1 ? amazonCartUrl(asins, shop.tag, shop.marketplace) : "";
      return (
      <section id={typeof c.shelf === "string" && c.shelf ? c.shelf : undefined} className="gx" style={{ paddingTop: 96, paddingBottom: 96, background: c.tone === "white" ? "#fff" : "#f7f8fa", display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 40, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 640 }}>{c.eyebrow && <span className="eyebrow">{c.eyebrow}</span>}<h2 className="h2">{c.title}</h2>{c.body && <p style={{ fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>{c.body}</p>}</div>
          <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
            {cartAll && <a href={cartAll} target="_blank" rel="noreferrer sponsored" className="btn btn-navy">{c.cartAllLabel || "Add all to your Amazon cart"}</a>}
            {c.linkHref && c.linkLabel && <Link href={c.linkHref} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, borderBottom: "1.5px solid #1a2238", paddingBottom: 2 }}>{c.linkLabel} <ArrowUpRight /></Link>}
          </div>
        </div>
        <div className="g4" style={{ gap: 24 }}>{cards.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        {c.disclosure && <p style={{ maxWidth: 760, fontSize: 12.5, lineHeight: 1.65, color: "#8c95a8" }}>{c.disclosure}</p>}
      </section>); }
    case "featured_products": { const shop = await getAmazonShop(); const products = (await getProducts(true)).slice(0, c.count || 4).map((p) => ({ ...p, ...shopFields(p, shop) })); if (products.length === 0) return null; return (
      <section className="gx" style={{ paddingTop: 104, paddingBottom: 104, background: "#f7f8fa", display: "flex", flexDirection: "column", gap: 48 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 40, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 600 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2">{c.title}</h2></div>
          <Link href={c.linkHref} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, borderBottom: "1.5px solid #1a2238", paddingBottom: 2 }}>{c.linkLabel} <ArrowUpRight /></Link>
        </div>
        <div className="g4" style={{ gap: 24 }}>{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      </section>); }
    // `categories` (optional) limits the row to those post categories, e.g. ["WELLness"] on the WELLness Resources page.
    case "news": { const posts = (await getPublishedPosts("news", c.count || 3, strList(c.categories))).slice(0, c.count || 3); if (posts.length === 0) return null; return (
      <section className="gx" style={{ paddingTop: 104, paddingBottom: 112, display: "flex", flexDirection: "column", gap: 48 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 40, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 600 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2">{c.title}</h2></div>
          {c.linkHref && c.linkLabel && <Link href={c.linkHref} style={{ fontSize: 14, fontWeight: 600, borderBottom: "1.5px solid #1a2238", paddingBottom: 2 }}>{c.linkLabel}</Link>}
        </div>
        <div className="g3" style={{ gap: 32 }}>{posts.map((a) => <PostCard key={a.id} post={a} height={260} />)}</div>
      </section>); }
    case "cta": return (
      <section className="mx-gx panel" style={{ marginBottom: 104, padding: "72px 80px", borderRadius: 24, background: "#e6f3fc", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 640 }}><h2 className="h2" style={{ fontSize: 44 }}>{c.title}</h2><p style={{ fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>{c.body}</p></div>
        {(() => {
          // Honour the editor's CTA HREF: external links (e.g. a partner's website) and site pages
          // navigate; empty or /contact… keeps opening the consultation form as before.
          return <CtaLink target={resolveCtaHref(c.ctaHref)} sourceKey={ctx.sourceKey} className="btn btn-navy btn-lg" style={{ fontWeight: 700 }}>{c.cta} <ArrowRight size={18} color="#fff" width={2} /></CtaLink>;
        })()}
      </section>);
    case "about_hero": return (
      <section className="hero-classic" style={{ minHeight: 600 }}>
        <div className="hero-copy" style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "88px 64px 88px var(--gutter)", gap: 24, minWidth: 0 }}>
          <span className="eyebrow">{c.eyebrow}</span><h1 className="h1">{c.title}</h1><p className="lede" style={{ maxWidth: 540 }}>{c.body}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>{(c.chips as string[]).map((ch) => <span key={ch} className="pill" style={{ cursor: "default" }}>{ch}</span>)}</div>
        </div>
        <div className="hero-photo-wrap" style={{ position: "relative", minWidth: 0, minHeight: 0 }}><div className="hero-photo"><img src={c.img} alt={c.imgAlt || "Grace In Design studio"} /></div></div>
      </section>);
    case "about_intro": return (
      <section className="gx section" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", gap: 72, alignItems: "start" }} data-stack>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2" style={{ fontSize: 44 }}>{c.title}</h2></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22, paddingTop: 34 }}>
          <p style={{ fontSize: 16, lineHeight: 1.75, color: "#4b5569" }}>{c.p1}</p><p style={{ fontSize: 16, lineHeight: 1.75, color: "#4b5569" }}>{c.p2}</p>
          <div className="g4" style={{ gap: 14, marginTop: 8 }}>{(c.areas as [string, string][]).map(([t, d]) => <div key={t} style={{ display: "flex", flexDirection: "column", gap: 6, padding: 18, borderRadius: 14, background: "#f7f8fa" }}><span style={{ fontSize: 14, fontWeight: 600 }}>{t}</span><span style={{ fontSize: 12.5, lineHeight: 1.5, color: "#6b7486" }}>{d}</span></div>)}</div>
        </div>
      </section>);
    case "founder": { const f = await getFounder(); if (!f) return null; return (
      <section className="mx-gx founder-grid panel" style={{ marginBottom: 104, padding: "64px 72px", borderRadius: 24, background: "#f7f8fa", display: "grid", gridTemplateColumns: "260px minmax(0,1fr)", gap: 56, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, position: "sticky", top: 24 }}>
          <div className="founder-photo" style={{ position: "relative", width: 220, aspectRatio: "625/991", borderRadius: 16, overflow: "hidden" }}><img src={f.photoUrl || "/assets/grace-headshot-bw.jpg"} alt={f.name} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} /></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 18, fontWeight: 600 }}>{f.name}</span><span style={{ fontSize: 12.5, lineHeight: 1.5, color: "#6b7486" }}>{f.credentials}</span><span style={{ fontSize: 12.5, color: "#6b7486" }}>{f.title}</span></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span className="eyebrow">{c.eyebrow}</span>
          <blockquote className="display t-display-lg" style={{ margin: 0, fontSize: 34, fontWeight: 500, lineHeight: 1.2, textWrap: "pretty" }}>“{f.quote}”</blockquote>
          <p style={{ fontSize: 16, lineHeight: 1.75, color: "#4b5569" }}>{f.bio}</p>
          {f.bio2 && <p style={{ fontSize: 16, lineHeight: 1.75, color: "#4b5569" }}>{f.bio2}</p>}
          <div className="g2 g2-stack-sm" style={{ gap: 14, marginTop: 4 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 20, borderRadius: 14, background: "#fff", border: "1px solid #e9ecf1" }}><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".14em" }}>Education</span>{f.education.map((e) => <span key={e} style={{ fontSize: 14, lineHeight: 1.6 }}>{e}</span>)}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 20, borderRadius: 14, background: "#fff", border: "1px solid #e9ecf1" }}><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".14em" }}>Credentials</span>{f.credentialList.map((e) => <span key={e} style={{ fontSize: 14, lineHeight: 1.6 }}>{e}</span>)}</div>
          </div>
          <ConsultButton sourceKey={ctx.sourceKey} className="btn btn-navy" style={{ height: 50, padding: "0 26px", alignSelf: "flex-start", marginTop: 6 }}>{c.cta}</ConsultButton>
        </div>
      </section>); }
    case "service_list": { const list = await getServiceList(); return (
      <section className="gx" style={{ paddingTop: 80, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 40 }}>
        {list.map((s, k) => (
          <article key={s.slug} className="reveal g2 g2-stack-sm" style={{ gap: 64, alignItems: "center", padding: "40px 0", borderBottom: "1px solid #eef0f4" }}>
            <div className="media-tall" style={{ position: "relative", height: 360, borderRadius: 18, overflow: "hidden", order: k % 2 ? 2 : 0 }}><img src={s.img} alt={s.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <span className="display" style={{ fontSize: 40, color: "#6cb6e6", lineHeight: 1 }}>{String(k + 1).padStart(2, "0")}</span>
              <h2 className="h2" style={{ fontSize: 42 }}>{s.title}</h2>
              <p style={{ fontSize: 16, lineHeight: 1.7, color: "#4b5569", textWrap: "pretty" }}>{s.sub}</p>
              <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 8, flexWrap: "wrap" }}>
                <Link href={`/services/${s.slug}`} className="btn btn-navy">Learn More <ArrowRight /></Link>
                {s.children.map((ch) => <Link key={ch.slug} href={ch.slug === "virtual-assessment" ? "/services/aging-in-place/virtual" : `/services/${s.slug}/${ch.slug}`} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, color: "#3f9ad9" }}>{ch.title} <ArrowRight size={12} width={2.4} /></Link>)}
              </div>
            </div>
          </article>))}
      </section>); }
    // One link: the whole card is the link. A second link (`showSecondary`, edited per card) turns the card into a plain box with two
    // separate links. The three parts of every card share the row's tracks (.res-card), so the first links line up across a row.
    case "hhr_cards": return (
      <section className="gx g4" style={{ paddingTop: 104, paddingBottom: 104, gap: 24 }}>
        {(c.cards as any[]).map((card, i) => {
          const second = secondaryLink(card); const first = `${ctaText(card.cta)} →`;
          const top = (<>
            <div style={{ position: "relative", height: 220 }}><img src={card.img} alt={card.imgAlt || card.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "28px 28px 0" }}><span className="eyebrow eyebrow-sm">{card.kicker}</span><h2 className="h3">{card.title}</h2><p style={{ fontSize: 14.5, lineHeight: 1.65, color: "#6b7486" }}>{card.body}</p></div>
          </>);
          if (!second) return <Link key={`${card.title}-${i}`} href={card.href || ""} className="reveal card-hover res-card">{top}<div className="res-card-links"><span>{first}</span></div></Link>;
          const target = resolveLinkHref(card.href);
          return (
            <div key={`${card.title}-${i}`} className="reveal res-card">{top}
              <div className="res-card-links">
                {target && ctaText(card.cta) && <CtaLink target={target} sourceKey={ctx.sourceKey} className="res-card-link">{first}</CtaLink>}
                <CtaLink target={second.target} sourceKey={ctx.sourceKey} className="res-card-link">{second.label} →</CtaLink>
              </div>
            </div>);
        })}
      </section>);
    case "assessment_cta": return (
      <section className="reveal mx-gx panel" style={{ marginBottom: 104, padding: "64px 80px", borderRadius: 24, background: "#1a2238", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 640 }}><h2 className="h2" style={{ fontSize: 40, color: "#fff" }}>{c.title}</h2><p style={{ fontSize: 15, lineHeight: 1.7, color: "#c6cbd6" }}>{c.body}</p></div>
        <ConsultButton sourceKey="aging-in-place" className="btn btn-sky btn-md" style={{ boxShadow: "none" }}>{c.cta}</ConsultButton>
      </section>);
    case "page_header": { const button = headerButton(c); const nProducts = c.badgeCount === "products" ? (await getProducts()).filter((p) => onShelf(p.shelves, "aip")).length : 0; return ( // the badge counts the AIP Products shelf (the page this header sits on)
      <section className="gx" style={{ padding: c.compact ? "88px var(--gutter) 64px" : "88px var(--gutter) 56px", background: "#f7f8fa", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 40, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 860 }}>
          {c.crumb ? <Link href={c.crumbHref || "#"} className="eyebrow">{c.crumb}</Link> : <span className="eyebrow">{c.eyebrow}</span>}
          <h1 className="h1" style={{ fontSize: 60 }}>{c.title}</h1>
          {c.body && <p style={{ maxWidth: 620, fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>{c.body}</p>}
          {button && <CtaLink target={button.target} sourceKey={ctx.sourceKey} className="btn btn-navy btn-wrap" style={{ alignSelf: "flex-start", marginTop: 8 }}>{button.label} <ArrowRight /></CtaLink>}
        </div>
        {c.badge && <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderRadius: 12, background: "#fff", border: "1px solid #e9ecf1", fontSize: 13, color: "#6b7486", whiteSpace: "nowrap" }} className="badge-box">{c.badgeRss ? <Rss /> : <span style={{ width: 8, height: 8, borderRadius: "50%", background: c.badgeDot || "#6cb6e6" }} />}{c.badge}{nProducts > 0 && <> · <strong style={{ color: "#1a2238" }}>{nProducts} {nProducts === 1 ? "listing" : "listings"}</strong></>}</div>}
      </section>); }
    case "product_carousel": { const shop = await getAmazonShop(); const all = shelfOnly(await getProducts(), c.shelf); if (all.length === 0) return null; return <Carousel eyebrow={c.eyebrow} title={c.title} cardWidth={306} count={all.length}>{all.map((p) => <ProductCard key={p.id} p={{ ...p, ...shopFields(p, shop) }} compact />)}</Carousel>; }
    case "product_grid": { const shop = await getAmazonShop(); const all = shelfOnly(await getProducts(), c.shelf); const ProductGrid = (await import("./ProductGrid")).default; return <ProductGrid title={c.title} categories={c.categories} disclosure={c.disclosure} shop={shop} products={all.map((p) => { const f = shopFields(p, shop); return { id: p.id, title: p.title, description: p.description || "", category: p.category, price: p.price, reviews: p.reviews, synced: !!p.lastSyncedAt, type: p.type, tag: p.tag || "", img: p.imageUrl || "", url: f.url, asin: f.asin, cartUrl: f.cartUrl, retailer: p.retailer, retailerLabel: retailerLabel(p.retailer) }; })} />; }
    // Cards come from this page's WELL concepts block (see RenderBlocks); `limit` caps how many (default 6). Each card opens the resource panel.
    case "guide_carousel": { const items = panelGroups.flatMap((g) => g.resources).slice(0, carouselLimit(c.limit)); if (items.length === 0) return null; return (
      <Carousel eyebrow={c.eyebrow} title={c.title} cardWidth={416} count={items.length}>{items.map((r) => (
        <ResourceCardLink key={r.slug} slug={r.slug} className="card-hover" style={{ display: "flex", flexDirection: "column", borderRadius: 16, overflow: "hidden", border: "1px solid #e9ecf1", color: "#1a2238" }}>
          <div style={{ position: "relative", height: 240, background: "#e6f3fc" }}>{r.img && <img src={r.img} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />}<span style={{ position: "absolute", top: 12, left: 12, padding: "5px 10px", borderRadius: 999, background: "#fff", fontSize: 11, fontWeight: 600 }}>{r.kind}</span></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "20px 22px 22px" }}><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".14em" }}>{r.concept}</span><span style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.3 }}>{r.title}</span><span style={{ fontSize: 13.5, lineHeight: 1.55, color: "#6b7486" }}>{r.desc}</span></div>
        </ResourceCardLink>))}</Carousel>); }
    // `groups` = the WELL concepts and their resource cards (edited in Admin → Content). Concepts with no resources yet are hidden.
    case "wellness_groups": { const lm = c.leadMagnet || {}; const groups = panelGroupsOf(wellGroupsOf(c), await getMediaMap()).filter((g) => g.resources.length > 0); return (
      <section id="guides" className="gx wellness-grid" style={{ paddingTop: 80, paddingBottom: 104, display: "grid", gridTemplateColumns: "minmax(0,1fr) 360px", gap: 64, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 56 }}>
          {groups.map((g, gi) => (
            <div key={`${g.title}-${gi}`} className="reveal" style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}><span className="display" style={{ width: 52, height: 52, borderRadius: 14, background: "#e6f3fc", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, fontWeight: 600, color: "#3f9ad9" }}>{g.letter}</span><div style={{ display: "flex", flexDirection: "column", gap: 2 }}><h2 className="display t-display-lg" style={{ fontSize: 34, fontWeight: 600 }}>{g.title}</h2><span style={{ fontSize: 14, color: "#6b7486" }}>{g.sub}</span></div></div>
              <div className="g2 g2-stack-sm" style={{ gap: 16 }}>
                {g.resources.map(({ kind, title, desc, img, href, slug }, ri) => <ResourceCardLink key={`${title}-${ri}`} slug={slug} className="card-hover" style={{ display: "flex", gap: 16, padding: 20, borderRadius: 14, border: "1px solid #e9ecf1", color: "#1a2238" }}><div style={{ width: 96, height: 96, flex: "none", borderRadius: 10, overflow: "hidden", position: "relative", background: "#e6f3fc" }}>{img && <img src={img} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />}</div><div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".14em" }}>{kind}{isDownload(href) ? " · PDF" : ""}</span><span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{title}</span><span style={{ fontSize: 13, lineHeight: 1.55, color: "#6b7486" }}>{desc}</span></div></ResourceCardLink>)}
              </div>
            </div>))}
        </div>
        <aside style={{ position: "sticky", top: 24, display: "flex", flexDirection: "column", gap: 20, padding: 32, borderRadius: 18, background: "#1a2238", color: "#fff" }}>
          <span className="eyebrow eyebrow-sky" style={{ letterSpacing: ".16em" }}>{lm.eyebrow}</span>
          <h3 className="display" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.15 }}>{lm.title}</h3>
          <p style={{ fontSize: 14, lineHeight: 1.65, color: "#c6cbd6" }}>{lm.body}</p>
          <LeadMagnetForm cta={lm.cta} />
          {lm.linkHref && lm.link && <Link href={lm.linkHref} style={{ fontSize: 13, color: "#c6cbd6", textAlign: "center" }}>{lm.link}</Link>}
        </aside>
      </section>); }
    case "featured_episode": { const [map, pi] = await Promise.all([getMediaMap(), getSetting("product_inquiry")]); const ep = featuredEpisodeOf(c); const poster = ep.img ? resolveDeep(map, ep.img) : ""; const cta = videoCta(ep, pi, { type: "video", blockId: b.id, index: null }); return (
      <section id={videoAnchor(b.id, null)} className="reveal gx g2 g2-stack-sm" style={{ paddingTop: 72, gap: 48, alignItems: "center", gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <div style={{ position: "relative", aspectRatio: "16/9", borderRadius: 20, overflow: "hidden", background: "#1a2238" }}>{ep.video ? <EpisodeVideo src={resolveDeep(map, ep.video)} poster={poster} title={ep.title} /> : <><img src={poster} alt={ep.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /><div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}><span style={{ width: 84, height: 84, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 18px 44px rgba(26,34,56,.3)" }}><Play size={30} color="#1a2238" /></span></div></>}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span className="eyebrow">Latest episode{ep.num ? ` · ${ep.num}` : ""}</span>
          <h2 className="h2" style={{ fontSize: 40 }}>{ep.title}</h2>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: "#4b5569" }}>{ep.desc}</p>
          {(ep.len || ep.date) && <div style={{ display: "flex", gap: 14, alignItems: "center", fontSize: 13, color: "#6b7486" }}>{ep.len && <span>{ep.len}</span>}{ep.len && ep.date && <span style={{ width: 3, height: 3, borderRadius: "50%", background: "#c6cbd6" }} />}{ep.date && <span>{ep.date}</span>}</div>}
          {/* "Watch now" stays the main action; the episode's CTA (product information, consultation or a link) sits beside it. */}
          <div className="video-actions">
            <a href={ep.video ? "#featured-episode" : "#episodes"} className="btn btn-navy">{ep.video ? "Watch now" : "See all episodes"}</a>
            {cta && <VideoCtaButton cta={cta} title={ep.title} sourceKey={ctx.sourceKey} />}
          </div>
        </div>
      </section>); }
    case "episode_carousel": { const [map, pi] = await Promise.all([getMediaMap(), getSetting("product_inquiry")]); const eps = carouselEpisodesOf(c); if (eps.length === 0) return null; return (<div id="episodes"><Carousel eyebrow={c.eyebrow} title={c.title} cardWidth={416} count={eps.length}>{eps.map((e, i) => { const poster = e.img ? resolveDeep(map, e.img) : ""; const cta = videoCta(e, pi, { type: "video", blockId: b.id, index: i }); return (
      <div key={`${e.num}-${i}`} id={videoAnchor(b.id, i)} style={{ display: "flex", flexDirection: "column", gap: 14, height: "100%", color: "#1a2238" }}>
        <div style={{ position: "relative", aspectRatio: "16/10", borderRadius: 14, overflow: "hidden", background: "#1a2238" }}>{e.video ? <EpisodeVideo src={resolveDeep(map, e.video)} poster={poster} title={e.title} /> : <><img src={poster} alt={e.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />{e.len && <span style={{ position: "absolute", bottom: 10, right: 10, padding: "4px 8px", borderRadius: 6, background: "rgba(26,34,56,.85)", color: "#fff", fontSize: 11, fontWeight: 600 }}>{e.len}</span>}<span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}><span style={{ width: 56, height: 56, borderRadius: "50%", background: "rgba(255,255,255,.92)", display: "flex", alignItems: "center", justifyContent: "center" }}><Play size={20} color="#1a2238" /></span></span></>}</div>
        <span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".14em" }}>{[e.num && `Episode ${e.num}`, e.room, e.video && e.len].filter(Boolean).join(" · ")}</span>
        <h3 className="display" style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.2 }}>{e.title}</h3>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: "#6b7486" }}>{e.desc}</p>
        {/* Pinned to the foot of the card so the CTAs line up across a row of cards with different description lengths. */}
        {cta && <VideoCtaButton cta={cta} title={e.title} sourceKey={ctx.sourceKey} size="card" />}
      </div>); })}</Carousel><div style={{ height: 104 }} /></div>); }
    // Product & Design inquiry CTA: blank wording falls back to Form builder → Product & Design form, so one change updates every block.
    case "product_inquiry": { const pi = await getSetting("product_inquiry"); return <InquiryCta heading={text(c.heading) || pi.heading} description={text(c.description) || pi.description} button={text(c.button) || pi.button} inquiryRef={{ type: "block", blockId: b.id }} />; }
    // The block's own `categories`, else the page's `?category=` filter (e.g. /news?category=WELLness).
    case "news_grid": { const cats = strList(c.categories).length ? strList(c.categories) : ctx.category ? [ctx.category] : []; const all = await getPublishedPosts("news", (c.count || 6) + 1, cats); const [feat, ...rest] = all; const filter = ctx.category && !strList(c.categories).length ? <div className="gx" style={{ paddingTop: 40, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 14, color: "#4b5569" }}><span>Showing <strong style={{ color: "#1a2238" }}>{ctx.category}</strong> articles</span><Link href="/news" style={{ fontWeight: 600, borderBottom: "1.5px solid #1a2238", paddingBottom: 2, color: "#1a2238" }}>All articles</Link><a href={`/news/rss.xml?category=${encodeURIComponent(ctx.category)}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#6b7486" }}><Rss /> RSS feed</a></div> : null; if (all.length === 0) return (<>{filter}
      <section className="gx" style={{ paddingTop: 72, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 18, maxWidth: 720 }}>
        <h2 className="h2" style={{ fontSize: 36 }}>New articles are on the way.</h2>
        <p style={{ fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>We're preparing our first pieces on healthy, accessible homes. In the meantime, explore our guides and the {navLabels(await getSetting("nav_labels")).homeHealth}.</p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}><Link href="/healthy-home-resources" className="btn btn-navy">Healthy Home Resources</Link><Link href="/caribbean-connection#blog" className="btn btn-ghost">Caribbean Connection</Link></div>
      </section></>); return (<>{filter}
      <section className="gx" style={{ paddingTop: 72, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 56 }}>
        {feat && <Link href={`/news/${feat.slug}`} className="g2 g2-stack-sm" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", gap: 48, alignItems: "center", color: "#1a2238" }}>
          <div className="media-tall" style={{ position: "relative", height: 460, borderRadius: 20, overflow: "hidden" }}><img src={feat.imageUrl || ""} alt={feat.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}><PostMeta post={feat} /><h2 className="display t-display-lg" style={{ fontSize: 44, fontWeight: 600, lineHeight: 1.1, textWrap: "pretty" }}>{feat.title}</h2><p style={{ fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>{feat.excerpt}</p><span style={{ fontSize: 14, fontWeight: 600 }}>Read article →</span></div>
        </Link>}
        <div className="g3" style={{ gap: 32 }}>{rest.slice(0, c.count || 6).map((p) => <PostCard key={p.id} post={p} height={240} />)}</div>
      </section></>); }
    case "contact_header": return (
      <section className="gx" style={{ padding: "72px var(--gutter) 32px", background: "#f7f8fa", display: "flex", flexDirection: "column", gap: 14 }}>
        <span className="eyebrow">{c.eyebrow}</span><h1 className="h1" style={{ fontSize: 56, maxWidth: 800 }}>{c.title}</h1><p style={{ maxWidth: 600, fontSize: 16, lineHeight: 1.7, color: "#4b5569" }}>{c.body}</p>
      </section>);
    case "consult_form": return <section className="gx" style={{ padding: "0 var(--gutter) 104px", background: "#f7f8fa" }}><ConsultForm sourcePage={ctx.sourceKey} /></section>;
    case "contact_steps": return (
      <section className="gx g3" style={{ paddingTop: 80, paddingBottom: 80, gap: 28 }}>
        {(c.items as [string, string][]).map(([t, d], k) => <div key={t} style={{ display: "flex", flexDirection: "column", gap: 10 }}><span className="display" style={{ fontSize: 40, color: "#6cb6e6", lineHeight: 1 }}>{String(k + 1).padStart(2, "0")}</span><span style={{ fontSize: 16, fontWeight: 600 }}>{t}</span><span style={{ fontSize: 14, lineHeight: 1.65, color: "#6b7486" }}>{d}</span></div>)}
      </section>);
    case "google_map": { // map from Admin → Site settings → Google & SEO; renders nothing until one is set
      const src = safeMapEmbedUrl((await getSetting("google")).mapEmbedUrl); if (!src) return null;
      const height = Math.min(Math.max(Number(c.height) || 420, 240), 720);
      return (
        <section className="gx section" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {(c.eyebrow || c.title) && <div>{c.eyebrow && <span className="eyebrow">{c.eyebrow}</span>}{c.title && <h2 className="h2" style={{ marginTop: 8 }}>{c.title}</h2>}</div>}
          <iframe src={src} title={c.title || "Map showing Grace In Design's location"} style={{ width: "100%", height, border: 0, borderRadius: 16 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
        </section>
      );
    }
    case "rich_text": return <section className="gx section" style={{ maxWidth: 860 }}><h1 className="h1" style={{ marginBottom: 28 }}>{c.title}</h1><div className="prose" style={{ fontSize: 16, lineHeight: 1.75, color: "#4b5569" }} dangerouslySetInnerHTML={{ __html: c.body }} /></section>;
    case "cc_why": { const { countries } = await getCaribbeanData(); return (
      <section className="gx section g2 g2-stack-md" style={{ gap: 80, alignItems: "start" }}>
        <div className="sticky-md-off" style={{ display: "flex", flexDirection: "column", gap: 18, position: "sticky", top: 24 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2">{c.title}</h2></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, paddingTop: 40 }}>
          <p style={{ fontSize: 17, lineHeight: 1.7, color: "#4b5569" }}>{c.body}</p>
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", padding: "24px 28px", borderRadius: 16, background: "#e6f3fc" }}><div style={{ width: 40, height: 40, flex: "none", borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Globe /></div><p style={{ fontSize: 15, lineHeight: 1.65 }}><strong>{c.calloutBold}</strong> {c.callout}</p></div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{countries.map((k) => { const live = k.status === "live"; return <span key={k.id} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 14px", borderRadius: 999, border: `1px solid ${live ? "#1a2238" : "#e3e6ec"}`, background: live ? "#1a2238" : "#fff", fontSize: 12, fontWeight: 600, color: live ? "#fff" : "#1a2238" }}><span style={{ width: 7, height: 7, borderRadius: "50%", background: live ? "#6cb6e6" : "#c6cbd6" }} />{k.name}<span style={{ fontWeight: 500, color: "#8c95a8" }}>{live ? "Launch" : k.status === "next" ? "Next" : "Planned"}</span></span>; })}</div>
        </div>
      </section>); }
    case "cc_pillars": return (
      <section className="gx g4" style={{ paddingBottom: 104, gap: 24 }}>
        {(c.pillars as any[]).map((p) => <a key={p.title} href={p.href} className="reveal card-hover" style={{ display: "flex", flexDirection: "column", border: "1px solid #e9ecf1", borderRadius: 18, overflow: "hidden", color: "#1a2238" }}><div style={{ position: "relative", height: 200 }}><img src={p.img} alt={p.imgAlt || p.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div><div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 26 }}><span className="eyebrow eyebrow-sm">{p.kicker}</span><h2 className="h3">{p.title}</h2><p style={{ fontSize: 14, lineHeight: 1.65, color: "#6b7486" }}>{p.desc}</p><span style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{p.cta} →</span></div></a>)}
      </section>);
    case "cc_blog": { const { gidPosts, regional, feeds } = await getCaribbeanData(); const [feat, ...more] = gidPosts; const lastSync = feeds.map((f) => f.lastSyncedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0]; return (
      <section id="blog" className="gx" style={{ paddingTop: 96, paddingBottom: 96, background: "#f7f8fa", display: "flex", flexDirection: "column", gap: 40 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 40, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 640 }}><span className="eyebrow">{c.eyebrow}</span><h2 className="h2">{c.title}</h2></div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderRadius: 12, background: "#fff", border: "1px solid #e9ecf1", fontSize: 13, color: "#6b7486", whiteSpace: "nowrap" }} className="badge-box"><Rss />{c.badge}</div>
        </div>
        <div className="g2 g2-stack-md" style={{ gridTemplateColumns: "minmax(0,1.25fr) minmax(0,1fr)", gap: 40, alignItems: "start" }}>
          {/* While only the "on the way" card shows, it follows the reader down beside the regional list (like the "Why this exists" title). Once real articles fill the column it scrolls normally, so nothing taller than the screen gets pinned. */}
          <div className={gidPosts.length === 0 ? "sticky-md-off" : undefined} style={{ display: "flex", flexDirection: "column", gap: 28, ...(gidPosts.length === 0 ? { position: "sticky" as const, top: 24 } : {}) }}>
            {gidPosts.length === 0 && <div style={{ padding: "28px 32px", borderRadius: 16, border: "1px solid #e9ecf1", background: "#fff", display: "flex", flexDirection: "column", gap: 8 }}><span style={{ fontSize: 17, fontWeight: 600 }}>Our first Caribbean Connection articles are on the way.</span><span style={{ fontSize: 14, lineHeight: 1.65, color: "#6b7486" }}>Subscribe to the newsletter below and we'll send them to you as they're published.</span></div>}
            {feat && <Link href={`/news/${feat.slug}`} style={{ display: "flex", flexDirection: "column", gap: 16, color: "#1a2238" }}>
              <div className="media-tall" style={{ position: "relative", height: 380, borderRadius: 18, overflow: "hidden" }}><img src={feat.imageUrl || ""} alt={feat.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} /><span style={{ position: "absolute", top: 16, left: 16, padding: "6px 12px", borderRadius: 999, background: "#1a2238", color: "#fff", fontSize: 11, fontWeight: 600, letterSpacing: ".1em", textTransform: "uppercase" }}>GID Article</span></div>
              <PostMeta post={feat} /><h3 className="display t-display-lg" style={{ fontSize: 36, fontWeight: 600, lineHeight: 1.15, textWrap: "pretty" }}>{feat.title}</h3><p style={{ fontSize: 15, lineHeight: 1.7, color: "#4b5569" }}>{feat.excerpt}</p>
            </Link>}
            <div className="g2 g2-stack-sm" style={{ gap: 24 }}>{more.map((g) => <Link key={g.id} href={`/news/${g.slug}`} style={{ display: "flex", flexDirection: "column", gap: 12, color: "#1a2238" }}><div style={{ position: "relative", height: 180, borderRadius: 14, overflow: "hidden" }}><img src={g.imageUrl || ""} alt={g.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".1em" }}>{g.category} · {fmtDate(g.publishedAt, { month: "short", day: "numeric", year: "numeric" })}</span><h3 className="display" style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.2 }}>{g.title}</h3><p style={{ fontSize: 13.5, lineHeight: 1.6, color: "#6b7486" }}>{g.excerpt}</p></Link>)}</div>
          </div>
          <aside className="sticky-md-off" style={{ display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span className="eyebrow eyebrow-sm" style={{ color: "#6b7486" }}>{c.regionalLabel}</span>{lastSync && <span style={{ fontSize: 11, color: "#8c95a8" }}>Updated {fmtDate(lastSync, { month: "short", day: "numeric" })}</span>}</div>
            {regional.length === 0 && <span style={{ fontSize: 14, color: "#6b7486", lineHeight: 1.6 }}>Regional headlines will appear here as our curated sources are confirmed.</span>}
            {regional.map((r) => <a key={r.id} href={r.sourceUrl && r.sourceUrl !== "#" ? r.sourceUrl : `/news/${r.slug}`} target={r.sourceUrl && r.sourceUrl !== "#" ? "_blank" : undefined} rel="noreferrer" style={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: 14, padding: 14, borderRadius: 14, background: "#fff", border: "1px solid #e9ecf1", color: "#1a2238" }}><div style={{ position: "relative", width: 72, height: 60, borderRadius: 8, overflow: "hidden" }}><img src={r.imageUrl || ""} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></div><div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}><span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{r.title}</span><span style={{ fontSize: 11, color: "#6b7486" }}>{r.sourceName} · {fmtDate(r.publishedAt)}</span></div></a>)}
            <span style={{ fontSize: 12, color: "#8c95a8", lineHeight: 1.6 }}>{c.regionalNote}</span>
          </aside>
        </div>
      </section>); }
    // AIP Partners: the directory from Admin → Content → AIP Partners (shown partners only), with the independence note under it.
    case "partner_directory": { const { partners, categories } = await getAipPartners(); const Dir = (await import("./PartnerDirectory")).default; return (
      <section id="directory" className="gx" style={{ paddingTop: 72, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 28, scrollMarginTop: 24 }}>
        {(c.eyebrow || c.title) && <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 720 }}>{c.eyebrow && <span className="eyebrow">{c.eyebrow}</span>}{c.title && <h2 className="h2">{c.title}</h2>}{c.body && <p style={{ fontSize: 15, lineHeight: 1.7, color: "#6b7486" }}>{c.body}</p>}</div>}
        {partners.length ? <Dir categories={categories} partners={partners} /> : <p style={{ color: "#6b7486", fontSize: 15, lineHeight: 1.6 }}>{c.empty || "Our partner directory is being put together. Check back soon."}</p>}
        {c.note && partners.length > 0 && <p style={{ fontSize: 13, lineHeight: 1.65, color: "#6b7486", maxWidth: 860, padding: "18px 22px", borderRadius: 14, background: "#f7f8fa", border: "1px solid #e9ecf1" }}>{c.note}</p>}
      </section>); }
    case "cc_directory": { const { resources } = await getCaribbeanData(); const Dir = (await import("./CaribbeanDirectory")).default; return (
      <section id="directory" className="gx" style={{ paddingTop: 104, paddingBottom: 104, display: "flex", flexDirection: "column", gap: 40 }}>
        <Dir eyebrow={c.eyebrow} title={c.title} categories={c.categories} resources={resources.map((r) => ({ id: r.id, name: r.name, category: r.category, where: r.area ? `${r.country} · ${r.area}`.replace(/ · National$/, "") : r.country, type: r.type || "", description: r.description, url: r.url || "" }))} />
        <div id="suggest-resource" className="g2 g2-stack-md panel" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.3fr)", gap: 40, alignItems: "start", padding: "36px 40px", borderRadius: 20, background: "#f7f8fa", border: "1px solid #e9ecf1" }}>
          <div className="sticky-md-off" style={{ display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 24 }}>
            <span className="eyebrow">{c.formEyebrow}</span><h3 className="display" style={{ fontSize: 32, fontWeight: 500, lineHeight: 1.1 }}>{c.formTitle}</h3><p style={{ fontSize: 14, lineHeight: 1.65, color: "#4b5569" }}>{c.formBody}</p>
            {(c.bullets as string[])?.length > 0 && <ul style={{ listStyle: "none", margin: "6px 0 0", padding: "6px 20px", display: "flex", flexDirection: "column", borderRadius: 14, background: "#fff", border: "1px solid #e9ecf1" }}>{(c.bullets as string[]).map((b, k) => <li key={b} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 0", borderTop: k ? "1px solid #eef0f4" : 0, fontSize: 13.5, color: "#4b5569" }}><span style={{ width: 28, height: 28, flex: "none", borderRadius: "50%", background: "#e6f3fc", color: "#1a2238", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={14} /></span>{b}</li>)}</ul>}
          </div>
          <SuggestResourceForm />
        </div>
      </section>); }
    // The Caribbean page's original events block: the shared events section fixed to the Caribbean, keeping its #events anchor.
    case "cc_events": return <EventsSection c={c} filter={{ region: "caribbean" }} anchor="events" />;
    // Events on any page: the block picks the region (and for the United States, optionally a state and city).
    case "events": return <EventsSection c={c} filter={{ region: c.region, state: c.state, city: c.city }} />;
    case "cc_newsletter": return (
      <section id="newsletter" className="mx-gx g2 g2-stack-md panel" style={{ marginBottom: 104, padding: "72px 80px", borderRadius: 24, background: "#1a2238", color: "#fff", gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", gap: 64, alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span className="eyebrow eyebrow-sky">{c.eyebrow}</span><h2 className="h2" style={{ fontSize: 44, color: "#fff" }}>{c.title}</h2><p style={{ fontSize: 15, lineHeight: 1.7, color: "#c6cbd6", maxWidth: 520 }}>{c.body}</p>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", fontSize: 12, color: "#c6cbd6" }}>{(c.bullets as string[]).map((b) => <span key={b} style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 6, height: 6, borderRadius: "50%", background: "#6cb6e6" }} />{b}</span>)}</div>
        </div>
        <NewsletterForm />
      </section>);
    default: return <CaribbeanForms kind={b.type} />;
  }
}

/** A product card: photo and title link to the store; "Add to Amazon cart" appears for Amazon items when the tracking id is set. */
export function ProductCard({ p, compact }: { p: { id: number; title: string; price: string; reviews: string; type: string; tag: string | null; imageUrl: string | null; url: string; retailer: string; cartUrl?: string; lastSyncedAt?: Date | null }; compact?: boolean }) {
  const amazon = p.retailer === "amazon"; const own = p.retailer === "own"; const hasPrice = !!p.price && p.price !== "$—"; const rel = own ? undefined : amazon ? "noreferrer sponsored" : "noreferrer"; const target = own ? undefined : "_blank"; const on = retailerLabel(p.retailer);
  return (
    <article className="card-hover" style={{ display: "flex", flexDirection: "column", background: "#fff", borderRadius: 14, overflow: "hidden", border: "1px solid #e9ecf1", color: "#1a2238" }}>
      <a href={p.url} target={target} rel={rel} style={{ position: "relative", display: "block", aspectRatio: "1/1", background: "#f7f8fa" }} aria-label={`${p.title} on ${on}`}>
        <img src={p.imageUrl || `/api/placeholder?label=${encodeURIComponent(p.title)}`} alt={p.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: amazon ? "contain" : "cover", padding: amazon ? 18 : 0 }} loading="lazy" />
        {p.tag && <span style={{ position: "absolute", top: 12, left: 12, padding: "5px 10px", borderRadius: 999, background: "#fff", fontSize: 11, fontWeight: 600 }}>{p.tag}</span>}
        {!compact && <span style={{ position: "absolute", top: 10, right: 10, width: 34, height: 34, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Heart /></span>}
      </a>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "16px 18px 18px", flex: 1 }}>
        <a href={p.url} target={target} rel={rel} style={{ fontSize: 14.5, fontWeight: 500, lineHeight: 1.4 }}>{p.title}</a>
        {p.lastSyncedAt && p.reviews && p.reviews !== "(0)" && <span style={{ fontSize: 12, color: "#6b7486" }}>{p.reviews.replace(/[()]/g, "")} reviews on {on}</span>}
        {(hasPrice || p.type) && <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginTop: 2 }}><span style={{ fontSize: 18, fontWeight: 700 }}>{hasPrice ? p.price : ""}</span><span style={{ fontSize: 11, fontWeight: 600, color: "#3f9ad9", textAlign: "right" }}>{p.type}</span></div>}
        <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 6 }}>
          {p.cartUrl
            ? <><a href={p.cartUrl} target="_blank" rel={rel} className="btn btn-navy" style={{ flex: 1, height: 38, padding: "0 14px", fontSize: 12.5 }}>Add to Amazon cart</a><a href={p.url} target="_blank" rel={rel} className="btn btn-outline" style={{ height: 38, padding: "0 14px", fontSize: 12.5 }} aria-label={`View on ${on}`}>View <ArrowUpRight size={12} /></a></>
            : own ? <a href={p.url} className="btn btn-navy" style={{ flex: 1, height: 38, fontSize: 12.5 }}>View details</a>
            : <a href={p.url} target="_blank" rel={rel} className="btn btn-outline" style={{ flex: 1, height: 38, fontSize: 12.5 }}>View on {on} <ArrowUpRight size={12} /></a>}
        </div>
      </div>
    </article>
  );
}

export function PostMeta({ post }: { post: { category: string; publishedAt: Date | null; origin?: string; sourceName?: string | null } }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, color: "#6b7486", flexWrap: "wrap" }}><span className="eyebrow eyebrow-sm" style={{ letterSpacing: ".1em" }}>{post.category}</span><span style={{ width: 3, height: 3, borderRadius: "50%", background: "#c6cbd6" }} /><span>{fmtDate(post.publishedAt, { month: "short", day: "numeric", year: "numeric" })}</span>{post.origin === "rss" && post.sourceName && <><span style={{ width: 3, height: 3, borderRadius: "50%", background: "#c6cbd6" }} /><span>via {post.sourceName}</span></>}</div>;
}

export function PostCard({ post, height }: { post: { slug: string; title: string; excerpt: string | null; imageUrl: string | null; category: string; publishedAt: Date | null; origin?: string; sourceName?: string | null }; height: number }) {
  return (
    <article style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Link href={`/news/${post.slug}`} style={{ position: "relative", height, borderRadius: 16, overflow: "hidden", display: "block" }}><img src={post.imageUrl || ""} alt={post.title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" /></Link>
      <PostMeta post={post} />
      <h3 className="display" style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.2, textWrap: "pretty" }}><Link href={`/news/${post.slug}`}>{post.title}</Link></h3>
      <p style={{ fontSize: 14.5, lineHeight: 1.65, color: "#6b7486", textWrap: "pretty" }}>{post.excerpt}</p>
      <Link href={`/news/${post.slug}`} style={{ fontSize: 13, fontWeight: 600, display: "inline-flex", gap: 8, alignItems: "center" }}>Read article <ArrowRight /></Link>
    </article>
  );
}

/**
 * An episode's video player. With no poster chosen, "#t=0.5" has the browser show a frame from half a second
 * in, so the card never sits blank. `preload="metadata"` fetches only enough to show that frame and the length.
 */
function EpisodeVideo({ src, poster, title }: { src: string; poster: string; title: string }) {
  return <video src={poster ? src : `${src}#t=0.5`} poster={poster || undefined} controls playsInline preload="metadata" aria-label={title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", background: "#1a2238" }} />;
}
