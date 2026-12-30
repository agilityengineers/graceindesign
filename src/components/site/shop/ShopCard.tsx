import Link from "next/link";
import type { ShopProduct } from "@/lib/data/shop";
import Stars from "./Stars";

const placeholder = (label: string) => `/api/placeholder?label=${encodeURIComponent(label)}`;

/** One product in a shop grid. The whole card leads to the product page; the price sits where the eye lands after the title. */
export default function ShopCard({ p }: { p: ShopProduct }) {
  return (
    <article className="card-hover" style={{ display: "flex", flexDirection: "column", background: "#fff", borderRadius: 14, overflow: "hidden", border: "1px solid #e9ecf1", color: "#1a2238" }}>
      <Link href={p.href} style={{ position: "relative", display: "block", aspectRatio: "4/3", background: "#f7f8fa" }} aria-label={p.title}>
        <img src={p.img || placeholder(p.title)} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
        {(p.tag || p.savings) && <span style={{ position: "absolute", top: 12, left: 12, padding: "5px 10px", borderRadius: 999, background: "#fff", fontSize: 11, fontWeight: 600 }}>{p.tag || p.savings}</span>}
      </Link>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "16px 18px 18px", flex: 1 }}>
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "#3f9ad9" }}>{p.category}</span>
        <Link href={p.href} style={{ fontSize: 15.5, fontWeight: 600, lineHeight: 1.35, color: "inherit" }}>{p.title}</Link>
        {p.description && <span style={{ fontSize: 13, lineHeight: 1.55, color: "#6b7486", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.description}</span>}
        {p.rating.count > 0 && <Stars value={p.rating.average} count={p.rating.count} size={13} />}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: "auto", paddingTop: 8 }}>
          <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}><span style={{ fontSize: 19, fontWeight: 700 }}>{p.price}</span>{p.compareAt && <s style={{ fontSize: 13, color: "#8c95a8" }}>{p.compareAt}</s>}</span>
          <Link href={p.href} className="btn btn-navy" style={{ height: 38, padding: "0 16px", fontSize: 12.5 }}>View details</Link>
        </div>
      </div>
    </article>
  );
}
