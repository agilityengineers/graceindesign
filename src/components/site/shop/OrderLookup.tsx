"use client";
import { useState } from "react";

/** "Email me my downloads": the same answer whether or not the address has orders, so nobody can probe who has bought. */
export default function OrderLookup() {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") || "");
    setState("sending");
    await fetch("/api/shop/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => {});
    setState("done");
  }
  if (state === "done") return <p role="status" style={{ padding: "16px 20px", borderRadius: 12, background: "#eef6fc", border: "1px solid #cfe3f3", fontSize: 15, lineHeight: 1.6 }}>If that address has bought from us, an email with your download links is on its way. It can take a minute or two; check your spam folder if it doesn't arrive.</p>;
  return (
    <form onSubmit={submit} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
      <label className="label" style={{ flex: "1 1 260px" }}>The email address you bought with<input name="email" type="email" required autoComplete="email" className="input input-lg" /></label>
      <button type="submit" className="btn btn-navy" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Email me my downloads"}</button>
    </form>
  );
}
