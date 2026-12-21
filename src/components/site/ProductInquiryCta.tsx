import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "@/components/ui/Icons";
import { inquiryHref, type InquiryRef, type VideoCta } from "@/lib/product-inquiry";
import { ConsultButton } from "./ConsultContext";

/**
 * "Inspired by what you see?" — the Product & Design inquiry call to action. Every one links to the master form at
 * /product-inquiry with a reference to the content it sits under (src/lib/product-inquiry.ts). It complements the
 * "Book a consultation" panel rather than replacing it, so it is styled quieter: white card, outlined button.
 *
 * `section` sits on a page like any other block; `article` is the discreet version at the bottom of an article.
 */
export function InquiryCta({ heading, description, button, inquiryRef, variant = "section" }: { heading: string; description: string; button: string; inquiryRef: InquiryRef | null; variant?: "section" | "article" }) {
  return (
    <aside className={`inquiry-cta${variant === "article" ? " inquiry-cta-article" : " mx-gx"}`} aria-label={heading || "Request product and design information"}>
      <div className="inquiry-copy">
        {heading && <h2>{heading}</h2>}
        {description && <p>{description}</p>}
      </div>
      <Link href={inquiryHref(inquiryRef)} className="btn btn-outline" style={{ fontWeight: 700 }} prefetch={false}>{button} <ArrowRight size={16} /></Link>
    </aside>
  );
}

/**
 * The secondary call to action beside a Home Health Series video (`videoCta`, src/lib/product-inquiry.ts). It sits next
 * to "Watch now" as the quieter, outlined partner. Its text and destination are set per episode: the product information
 * form, the GID consultation form (the same pop-up as every "Book a consultation" button, told which video it came from)
 * or any page or website. `size="card"` is the compact version at the foot of a carousel card.
 */
export function VideoCtaButton({ cta, title, sourceKey, size = "feature" }: { cta: VideoCta; title: string; sourceKey: string; size?: "feature" | "card" }) {
  const cls = `btn btn-outline video-cta${size === "card" ? " video-cta-card" : ""}`;
  // Screen readers hear which video the CTA belongs to; carousels repeat the same wording on every card.
  const aria = title ? `${cta.label}: ${title}` : cta.label;
  if (cta.kind === "consultation") return <ConsultButton sourceKey={sourceKey} inquiryRef={cta.ref} className={cls} ariaLabel={aria}>{cta.label} <ArrowRight size={15} /></ConsultButton>;
  if (cta.kind === "link" && cta.external) return <a href={cta.href} className={cls} aria-label={cta.newTab ? `${aria} (opens in a new tab)` : aria} {...(cta.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{cta.label} <ArrowUpRight size={15} /></a>;
  return <Link href={cta.href} className={cls} prefetch={false} aria-label={aria}>{cta.label} <ArrowRight size={15} /></Link>;
}
