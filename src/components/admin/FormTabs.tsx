import Link from "next/link";

/** Form builder has two forms: the consultation wizard and the Product & Design master inquiry form. */
export default function FormTabs({ active }: { active: "consult" | "product" }) {
  return (
    <div className="seg" role="tablist" aria-label="Forms">
      <Link href="/admin/forms" role="tab" aria-selected={active === "consult"} className={active === "consult" ? "is-on" : ""}>Consultation form</Link>
      <Link href="/admin/forms/product-inquiry" role="tab" aria-selected={active === "product"} className={active === "product" ? "is-on" : ""}>Product &amp; Design form</Link>
    </div>
  );
}
