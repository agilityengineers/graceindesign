"use client";

/** "Buy now": opens the ThriveCart checkout. Tells Google Analytics a checkout began, when analytics is on. */
export default function BuyButton({ href, title, id, priceCents, label = "Buy now" }: { href: string; title: string; id: number; priceCents: number | null; label?: string }) {
  const track = () => {
    const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
    if (typeof gtag === "function") gtag("event", "begin_checkout", { currency: "USD", value: (priceCents || 0) / 100, items: [{ item_id: String(id), item_name: title, price: (priceCents || 0) / 100, quantity: 1 }] });
  };
  return <a href={href} onClick={track} className="btn btn-navy btn-lg" style={{ alignSelf: "flex-start", minWidth: 220 }}>{label}</a>;
}
