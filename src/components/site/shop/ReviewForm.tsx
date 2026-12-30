"use client";
import { useState } from "react";

/** Leave a review from an order page. The order link proves the purchase; the review appears on the site once the team approves it. */
export default function ReviewForm({ token, productId, productTitle, defaultName }: { token: string; productId: number; productTitle: string; defaultName: string }) {
  const [rating, setRating] = useState(0);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!rating) { setError("Choose a star rating first"); return; }
    setError(""); setState("sending");
    try {
      const res = await fetch("/api/shop/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, productId, rating, title: f.get("title"), body: f.get("body"), name: f.get("name") }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Something went wrong. Please try again.");
      setState("done");
    } catch (err) { setError((err as Error).message); setState("idle"); }
  }
  if (state === "done") return <p role="status" style={{ padding: "14px 18px", borderRadius: 12, background: "#eaf6ee", border: "1px solid #cfe8d6", fontSize: 14, color: "#1f6b3f" }}>Thank you. Your review of {productTitle} will appear on the site once we've read it.</p>;
  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <legend className="label" style={{ marginBottom: 6 }}>Your rating of {productTitle}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} star${n === 1 ? "" : "s"}`} aria-pressed={rating === n} style={{ width: 40, height: 40, borderRadius: 10, border: "1px solid #e3e6ec", background: "#fff", fontSize: 22, lineHeight: 1, cursor: "pointer", color: n <= rating ? "#e0a100" : "#c6cbd6" }}>★</button>
        ))}
      </fieldset>
      <label className="label">Headline (optional)<input name="title" className="input" maxLength={120} /></label>
      <label className="label">Your review<textarea name="body" className="textarea" required minLength={10} maxLength={2000} rows={4} style={{ height: "auto", padding: 12 }} /></label>
      <label className="label">Name shown with your review<input name="name" className="input" maxLength={60} defaultValue={defaultName} /><span style={{ fontWeight: 400, color: "#8c95a8" }}>We show a first name and last initial only.</span></label>
      {error && <p role="alert" style={{ fontSize: 13, color: "#9a3c1e" }}>{error}</p>}
      <button type="submit" className="btn btn-navy" disabled={state === "sending"} style={{ alignSelf: "flex-start" }}>{state === "sending" ? "Sending…" : "Send review"}</button>
    </form>
  );
}
