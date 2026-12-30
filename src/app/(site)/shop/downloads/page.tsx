import type { Metadata } from "next";
import Link from "next/link";
import SiteFrame from "@/components/site/SiteFrame";
import OrderLookup from "@/components/site/shop/OrderLookup";
import { SHOP_PATH } from "@/lib/store";

export const metadata: Metadata = { title: "Get your downloads again", robots: { index: false, follow: true } };

/** For a buyer who has lost the order email: type the address, get every download link sent to it again. */
export default function DownloadsLookup() {
  return (
    <SiteFrame label="Shop" active="none">
      <section className="gx" style={{ paddingTop: 72, paddingBottom: 104, maxWidth: 720, display: "flex", flexDirection: "column", gap: 22 }}>
        <span className="eyebrow">Shop</span>
        <h1 className="h2">Get your downloads again</h1>
        <p className="lede" style={{ fontSize: 16 }}>Lost the email with your files? Enter the address you used at checkout and we&apos;ll send your download links to it.</p>
        <OrderLookup />
        <p style={{ fontSize: 13.5, color: "#6b7486" }}><Link href={SHOP_PATH} style={{ color: "#3f9ad9", fontWeight: 600 }}>← Back to the shop</Link></p>
      </section>
    </SiteFrame>
  );
}
