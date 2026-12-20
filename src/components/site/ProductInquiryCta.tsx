import Link from "next/link";
import { ArrowRight } from "@/components/ui/Icons";
import { inquiryHref, type InquiryRef } from "@/lib/product-inquiry";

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

/** The one-line link directly under a Home Health Series video. */
export function InquiryVideoLink({ label, inquiryRef, title }: { label: string; inquiryRef: InquiryRef; title: string }) {
  return (
    <Link href={inquiryHref(inquiryRef)} className="inquiry-link" prefetch={false} aria-label={title ? `${label}: ${title}` : label}>
      {label} <ArrowRight size={13} />
    </Link>
  );
}
