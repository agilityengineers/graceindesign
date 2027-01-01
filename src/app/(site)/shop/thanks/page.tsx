import type { Metadata } from "next";
import Link from "next/link";
import SiteFrame from "@/components/site/SiteFrame";
import { SHOP_PATH } from "@/lib/store";

export const metadata: Metadata = { title: "Thank you", robots: { index: false, follow: true } };

/** Where ThriveCart sends a buyer after paying (the product's "success URL"). The files themselves arrive by email, from the sale notification. */
export default function Thanks() {
  return (
    <SiteFrame label="Shop" active="shop">
      <section className="gx" style={{ paddingTop: 88, paddingBottom: 120, maxWidth: 720, display: "flex", flexDirection: "column", gap: 22 }}>
        <span className="eyebrow">Order complete</span>
        <h1 className="h2">Thank you. Your files are on their way.</h1>
        <p className="lede" style={{ fontSize: 16 }}>We&apos;ve emailed a download link to the address you used at checkout. It usually arrives within a couple of minutes; if you don&apos;t see it, check your spam folder.</p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href={SHOP_PATH} className="btn btn-navy">Back to the shop</Link>
          <Link href={`${SHOP_PATH}/downloads`} className="btn btn-outline">Didn&apos;t get the email?</Link>
        </div>
      </section>
    </SiteFrame>
  );
}
