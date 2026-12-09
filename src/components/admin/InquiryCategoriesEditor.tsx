"use client";
import { useState } from "react";

type Cat = { label: string; active: boolean };

/**
 * The Product & Design form's category list: rename, reorder, hide or remove a choice, or add a new one. The whole list
 * travels to the server as JSON in one hidden field and is cleaned there (cleanCategories in src/lib/product-inquiry.ts).
 * Hiding keeps a category off the form while older leads keep it; removing only takes it off the list.
 */
export default function InquiryCategoriesEditor({ initial, name = "categories" }: { initial: Cat[]; name?: string }) {
  const [list, setList] = useState<Cat[]>(initial);
  const [draft, setDraft] = useState("");
  const set = (i: number, patch: Partial<Cat>) => setList((l) => l.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: -1 | 1) => setList((l) => { const j = i + d; if (j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const add = () => { const label = draft.trim(); if (!label) return; setList((l) => [...l, { label, active: true }]); setDraft(""); };
  const btn: React.CSSProperties = { width: 28, height: 28, borderRadius: 6, border: "1px solid #e3e6ec", background: "#fff", cursor: "pointer", fontSize: 12, color: "#4b5569" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <input type="hidden" name={name} value={JSON.stringify(list)} />
      {list.map((c, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto auto", gap: 8, alignItems: "center", padding: "6px 8px", borderRadius: 10, border: "1px solid #eef0f4", background: c.active ? "#fff" : "#f7f9fc", opacity: c.active ? 1 : 0.75 }}>
          <span style={{ display: "flex", gap: 4 }}>
            <button type="button" style={btn} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move “${c.label}” up`}>↑</button>
            <button type="button" style={btn} onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move “${c.label}” down`}>↓</button>
          </span>
          <input value={c.label} onChange={(e) => set(i, { label: e.target.value })} className="admin-input admin-input-sm" aria-label="Category label" />
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, whiteSpace: "nowrap" }}><input type="checkbox" checked={c.active} onChange={(e) => set(i, { active: e.target.checked })} />Shown</label>
          <button type="button" className="link-btn link-danger" onClick={() => { if (window.confirm(`Remove “${c.label}” from the form? Leads that chose it keep it.`)) setList((l) => l.filter((_, k) => k !== i)); }}>Remove</button>
        </div>
      ))}
      {!list.length && <span style={{ fontSize: 13, color: "#9a3c1e" }}>Add at least one category: visitors must pick one to submit the form.</span>}
      <div style={{ display: "flex", gap: 8 }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="New category, e.g. Outdoor living and patios" className="admin-input admin-input-sm" style={{ flex: 1 }} />
        <button type="button" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }} onClick={add}>+ Add category</button>
      </div>
    </div>
  );
}
