"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check } from "@/components/ui/Icons";

/**
 * The master Product & Design inquiry form (/product-inquiry). Categories and wording come from the admin
 * (Form builder → Product & Design form); the server re-checks every value (src/lib/server/product-inquiry.ts).
 */
export default function ProductInquiryForm({ inquiryRef, heading, submitLabel, categories, contactMethods, confirmEmail, back }: {
  inquiryRef: string | null; heading: string; submitLabel: string; categories: string[]; contactMethods: string[]; confirmEmail: boolean;
  back: { href: string; label: string } | null;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [pref, setPref] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const doneRef = useRef<HTMLDivElement>(null);
  const toggle = (c: string) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const needPhone = pref === "Phone call" || pref === "Text message";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!picked.length) { setErr("Please choose at least one topic you'd like information on."); return; }
    const fd = new FormData(e.currentTarget);
    const utm = Object.fromEntries(Array.from(new URLSearchParams(window.location.search).entries()).filter(([k]) => k.startsWith("utm_")));
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/product-inquiry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        ref: inquiryRef, categories: picked, contactPref: pref, utm,
        name: fd.get("name"), email: fd.get("email"), phone: fd.get("phone"), location: fd.get("location"), details: fd.get("details"), website: fd.get("website"),
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.error || "Something went wrong. Please try again or call (770) 691-1600.");
      setDone(true);
      setTimeout(() => { doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); doneRef.current?.focus(); }, 30);
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  }

  if (done) return (
    <div ref={doneRef} tabIndex={-1} role="status" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "48px 28px", borderRadius: 20, border: "1px solid #e9ecf1", background: "#fff", textAlign: "center", outline: "none" }}>
      <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#e6f3fc", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={26} /></div>
      <h2 className="h2" style={{ fontSize: 36 }}>Thank you, we&rsquo;ve received your request.</h2>
      <p style={{ fontSize: 15, lineHeight: 1.7, color: "#4b5569", maxWidth: 520 }}>{confirmEmail ? "We've emailed you a confirmation. " : ""}A member of the Grace In Design team will be in touch about the products and design solutions you&rsquo;re interested in.</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center", marginTop: 8 }}>
        {back ? <Link href={back.href} className="btn btn-navy"><ArrowLeft size={14} /> {back.label}</Link> : <Link href="/healthy-home-resources" className="btn btn-navy">Explore Healthy Home Resources <ArrowRight size={14} /></Link>}
      </div>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="inquiry-form" style={{ display: "flex", flexDirection: "column", gap: 28, padding: "32px clamp(20px, 4vw, 40px)", borderRadius: 20, border: "1px solid #e9ecf1", background: "#fff", boxShadow: "0 12px 34px rgba(26,34,56,.06)" }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
        <legend className="display" style={{ fontSize: 30, fontWeight: 500, lineHeight: 1.15, color: "#1a2238", marginBottom: 6, padding: 0 }}>{heading}</legend>
        <span style={{ fontSize: 13, color: "#6b7486", marginTop: -8 }}>Choose all that apply.</span>
        <div className="inquiry-cats">
          {categories.map((c) => { const on = picked.includes(c); return (
            <label key={c} className={`inquiry-cat${on ? " is-on" : ""}`}><input type="checkbox" name="categories" value={c} checked={on} onChange={() => toggle(c)} />{c}</label>
          ); })}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <legend className="display" style={{ fontSize: 26, fontWeight: 500, color: "#1a2238", marginBottom: 6, padding: 0 }}>Your details</legend>
        <div className="g2 g2-stack-sm" style={{ gap: 14 }}>
          <label className="label"><span>Name <span className="req">*</span></span><input name="name" required autoComplete="name" className="input" /></label>
          <label className="label"><span>Email address <span className="req">*</span></span><input name="email" type="email" required autoComplete="email" inputMode="email" className="input" /></label>
          <label className="label"><span>Phone number {needPhone ? <span className="req">*</span> : <span style={{ fontWeight: 400, color: "#8c95a8" }}>(optional)</span>}</span><input name="phone" type="tel" autoComplete="tel" inputMode="tel" required={needPhone} className="input" /></label>
          <label className="label">City and State/Country<input name="location" autoComplete="address-level2" placeholder="e.g. Atlanta, GA" className="input" /></label>
        </div>
        <div className="label" role="radiogroup" aria-label="Preferred method of contact">
          <span>Preferred method of contact</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {contactMethods.map((m) => <button key={m} type="button" role="radio" aria-checked={pref === m} className={`pill${pref === m ? " is-on" : ""}`} style={{ height: 40 }} onClick={() => setPref(pref === m ? "" : m)}>{m}</button>)}
          </div>
        </div>
        <label className="label">Additional information or specific product interests<textarea name="details" rows={4} className="textarea" placeholder="Tell us what caught your eye, the room you're working on, or anything else that would help." /></label>
      </fieldset>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999, opacity: 0 }} />
      {err && <div role="alert" style={{ color: "#9a3c1e", fontSize: 14, fontWeight: 500 }}>{err}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <button type="submit" disabled={busy} className="btn btn-navy btn-lg" style={{ fontWeight: 700 }}>{busy ? "Sending…" : submitLabel} {!busy && <ArrowRight size={16} />}</button>
        <span style={{ fontSize: 12, lineHeight: 1.5, color: "#6b7486", flex: "1 1 240px" }}>By submitting, you agree that Grace In Design may contact you about your request. See our <Link href="/privacy" style={{ color: "#3f9ad9", fontWeight: 600 }}>Privacy Policy</Link>.</span>
      </div>
    </form>
  );
}
