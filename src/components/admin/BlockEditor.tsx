"use client";
import { useState } from "react";
import { saveBlock } from "@/lib/actions/content";
import ImagePicker from "./ImagePicker";
import { SHELVES, SHELF_KEYS } from "@/lib/shelves";
import { EVENT_REGIONS, US_STATES } from "@/lib/events";
import { PDF_UPLOAD_MAX_MB, VIDEO_UPLOAD_MAX_MB } from "@/lib/upload-limits";
import UploadButton from "./UploadButton";
import { VIDEO_CTA_DESTINATIONS, toVideoCtaDestination } from "@/lib/product-inquiry";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
const isVideoKey = (k: string) => /^video$/i.test(k);
const isImageKey = (k: string) => /img|photo|image|logo|avatar|thumb|poster/i.test(k);
const isImageVal = (v: unknown) => typeof v === "string" && (/^media:\/\//.test(v) || /^\/api\/media\//.test(v) || /^\/(media|assets)\//.test(v) || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(v));
const isLong = (k: string, v: string) => v.length > 80 || /\n|<p>|<br/.test(v) || /^(body|text|intro|sub|blurb|description|quote|summary|note|html|line)$/i.test(k);
/**
 * Plain labels for fields whose key alone doesn't say enough: a Home Health Series episode's video CTA (src/lib/episodes.ts), a resource
 * card's links, a page header's button. "cards.cta" names a field only inside a list called `cards`.
 */
const LABELS: Record<string, string> = {
  hideProductLink: "Hide the CTA on this video",
  ctaText: "CTA text (blank = site-wide wording)",
  ctaLink: "CTA link (only for “Another page or website”)",
  secondaryCta: "Secondary CTA label",
  secondaryHref: "Secondary CTA destination",
  showSecondary: "Show secondary CTA",
  buttonLabel: "Button label",
  buttonHref: "Button destination",
  showButton: "Show button",
  "cards.cta": "Primary CTA label",
  "cards.href": "Primary CTA destination (a page, a website, or an uploaded PDF)",
  featuredManufacturer: "Featured manufacturer (recorded on leads, never shown)",
};
/** The help line under a link field that isn't an upload field. */
const LINK_HINTS: Record<string, string> = {
  secondaryHref: "A site page (/shop) or a website (https://…). The card shows this link only when it is switched on and has both a label and a destination. With it showing, the two links work separately and the card itself is no longer clickable.",
  buttonHref: "A site page (/shop), a website (https://…), or /contact to open the consultation form. The button shows only when it is switched on and has both a label and a destination.",
};
const human = (k: string) => LABELS[k] || k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const setAt = (obj: Json, path: (string | number)[], value: Json): Json => {
  if (!path.length) return value;
  const [h, ...rest] = path;
  if (Array.isArray(obj)) { const n = [...obj]; n[h as number] = setAt(n[h as number] ?? null, rest, value); return n; }
  const o = { ...((obj as Record<string, Json>) || {}) }; o[h as string] = setAt(o[h as string] ?? null, rest, value); return o;
};
/** Shape of a new item for lists that can be empty (an empty list has no item to copy), keyed by field name. */
const TEMPLATES: Record<string, Record<string, Json>> = {
  resources: { kind: "Guide", title: "", desc: "", img: "", href: "" },
  groups: { letter: "", title: "", sub: "", resources: [] },
};
/** Link fields that may point at an uploaded document (a PDF guide, a checklist) as well as a page. */
const isFileKey = (k: string) => /^(href|pdf|download|file)$/i.test(k);
const blank = (v: Json): Json => (typeof v === "string" ? "" : typeof v === "number" ? 0 : typeof v === "boolean" ? false : Array.isArray(v) ? v.map(blank) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)])) : null);

/** Generic editor for a block's JSON content: strings, numbers, booleans, string lists, tuple rows, object lists and nested objects. */
export default function BlockEditor({ blockId, type, content, back, onClose }: { blockId: number; type: string; content: Record<string, Json>; back: string; onClose?: () => void }) {
  const [state, setState] = useState<Json>(content);
  const update = (path: (string | number)[], value: Json) => setState((s) => setAt(s, path, value));
  return (
    <form action={saveBlock} encType="multipart/form-data" style={{ display: "flex", flexDirection: "column", gap: 14, padding: 16, borderRadius: 12, background: "#f7f9fc", border: "1px solid #e3e6ec" }}>
      <input type="hidden" name="blockId" value={blockId} /><input type="hidden" name="_back" value={back} /><input type="hidden" name="content" value={JSON.stringify(state)} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontSize: 13, fontWeight: 700 }}>Edit {human(type)} block</span><span style={{ fontSize: 11, color: "#8c95a8" }}>Saved as a draft until you publish the page</span></div>
      <Fields value={state as Record<string, Json>} path={[]} update={update} />
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>{onClose && <button type="button" className="btn btn-ghost btn-xs" style={{ borderRadius: 8 }} onClick={onClose}>Cancel</button>}<button type="submit" className="btn btn-navy btn-xs" style={{ borderRadius: 8 }}>Save draft</button></div>
    </form>
  );
}

function Fields({ value, path, update }: { value: Record<string, Json>; path: (string | number)[]; update: (p: (string | number)[], v: Json) => void }) {
  return <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{Object.entries(value || {}).map(([k, v]) => <Field key={k} k={k} v={v} path={[...path, k]} update={update} />)}</div>;
}

function Field({ k, v, path, update }: { k: string; v: Json; path: (string | number)[]; update: (p: (string | number)[], v: Json) => void }) {
  const list = path.length > 2 && typeof path[path.length - 2] === "number" ? String(path[path.length - 3]) : "";
  const own = LABELS[`${list}.${k}`]; const label = own || human(String(k)); const name = path.join(".");
  const full: React.CSSProperties = { gridColumn: "1/-1" };
  if (typeof v === "boolean") return <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, height: 40 }}><input type="checkbox" checked={v} onChange={(e) => update(path, e.target.checked)} />{label}</label>;
  if (typeof v === "number") return <label className="label label-caps">{label}<input type="number" value={v} onChange={(e) => update(path, Number(e.target.value))} className="admin-input admin-input-sm" /></label>;
  if (v === null || typeof v === "string") {
    const s = v ?? "";
    // `shelf` on a product block: which products it shows (a named shelf from Admin → Products, or every visible product).
    if (String(k) === "shelf") return <label className="label label-caps">Which products<select value={s} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm"><option value="">Every visible product</option>{SHELF_KEYS.map((key) => <option key={key} value={key}>{SHELVES[key].name} (ticked for it in Admin → Products)</option>)}</select></label>;
    // An events block's filter: Region (blank = all), and for the United States a State dropdown (blank = every state). City stays a text box.
    if (String(k) === "region") return <label className="label label-caps">Region (which events show)<select value={s} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm"><option value="">All regions</option>{EVENT_REGIONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>;
    if (String(k) === "state") return <label className="label label-caps">State (United States events only)<select value={s} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm"><option value="">Every state</option>{US_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>;
    // A Home Health Series episode's CTA: where it leads, its wording and, for "Another page or website", the link.
    if (String(k) === "ctaDestination") return <label className="label label-caps">CTA leads to<select value={toVideoCtaDestination(s)} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm">{VIDEO_CTA_DESTINATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>;
    if (String(k) === "ctaText") return <label className="label label-caps">{label}<input value={s} maxLength={80} placeholder="e.g. Consult With GID" onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /></label>;
    if (String(k) === "ctaLink") return <label className="label label-caps" style={full}>{label}<input value={s} placeholder="A site page (/services/aging-in-place) or a website (https://…)" onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /><span style={{ fontSize: 11, color: "#8c95a8", textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>Websites open in a new tab and are tagged as coming from this episode. Left blank, the CTA goes to the product information form.</span></label>;
    if (LINK_HINTS[String(k)]) return <label className="label label-caps" style={full}>{label}<input value={s} placeholder="e.g. /shop" onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /><span style={{ fontSize: 11, color: "#8c95a8", textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>{LINK_HINTS[String(k)]}</span></label>;
    if (String(k) === "city") return <label className="label label-caps">City (United States events only; blank = every city)<input value={s} placeholder="e.g. Atlanta" onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /></label>;
    if (isFileKey(String(k))) return (
      <div style={{ ...full, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "end" }}>
        <label className="label label-caps">{own ? own : String(k).toLowerCase() === "href" ? "Link (a page, a website, or an uploaded PDF)" : String(k).toLowerCase() === "pdf" ? "Your own PDF (optional; replaces the generated one once the page is published)" : `${label} (PDF)`}<input value={s} placeholder={String(k).toLowerCase() === "href" ? "e.g. /news/my-article or upload a PDF →" : "Upload a PDF →"} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /></label>
        <UploadButton label={`Upload PDF (max ${PDF_UPLOAD_MAX_MB} MB)`} accept=".pdf,application/pdf" onUploaded={(r) => update(path, r.url)} />
        {s && /\.pdf(\?|#|$)/i.test(s) && <a href={s} target="_blank" rel="noreferrer" style={{ gridColumn: "1/-1", fontSize: 11 }}>Open current PDF ↗</a>}
      </div>);
    // An episode's video: paste a link from the media library, or upload an MP4 here (it's saved to the library too).
    if (isVideoKey(String(k))) return (
      <div style={{ ...full, display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "end", padding: 8, borderRadius: 10, background: "#fff", border: "1px solid #eef0f4" }}>
        <label className="label label-caps">{label} (MP4 up to {VIDEO_UPLOAD_MAX_MB} MB; leave blank to show the poster only)<input value={s} placeholder="Paste a video link from the media library, or upload →" onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /></label>
        <UploadButton label="Upload video" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" onUploaded={(r) => update(path, r.url)} />
        {s && <span style={{ gridColumn: "1/-1", fontSize: 11, color: "#8c95a8" }}>Uploaded videos go into the media library straight away; click Save draft to put this one on the page.</span>}
        {s && <video src={`${s}#t=0.5`} preload="metadata" muted playsInline controls style={{ gridColumn: "1/-1", width: 240, aspectRatio: "16/9", borderRadius: 8, background: "#1a2238", objectFit: "cover" }} />}
      </div>);
    if (isImageKey(String(k)) || isImageVal(s)) return (
      <div style={{ ...full, padding: 8, borderRadius: 10, background: "#fff", border: "1px solid #eef0f4" }}>
        <ImagePicker label={label} fileName={`file::${name}`} value={s} onChange={(next) => update(path, next)} showUrl width={96} height={64} />
      </div>);
    if (isLong(String(k), s)) return <label className="label label-caps" style={full}>{label}<textarea value={s} rows={Math.min(10, Math.max(2, Math.ceil(s.length / 90)))} onChange={(e) => update(path, e.target.value)} className="admin-input" /></label>;
    return <label className="label label-caps">{label}<input value={s} onChange={(e) => update(path, e.target.value)} className="admin-input admin-input-sm" /></label>;
  }
  if (Array.isArray(v)) {
    const tpl = TEMPLATES[String(k)];
    if (tpl && v.length === 0) return (
      <div style={{ ...full, display: "flex", flexDirection: "column", gap: 8 }}><span className="label-caps">{label} (0)</span>
        <button type="button" className="link-btn" style={{ alignSelf: "flex-start" }} onClick={() => update(path, [blank(tpl)])}>+ Add {label.toLowerCase().replace(/s$/, "")}</button>
      </div>);
    if (v.every((x) => typeof x === "string")) {
      if (isImageKey(String(k))) return <div style={full}><span className="label-caps">{label}</span><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>{v.map((x, i) => <Field key={i} k={`${k} ${i + 1}`} v={x} path={[...path, i]} update={update} />)}</div></div>;
      return <label className="label label-caps" style={full}>{label} (one per line)<textarea value={(v as string[]).join("\n")} rows={Math.min(8, v.length + 1)} onChange={(e) => update(path, e.target.value.split("\n"))} className="admin-input" /></label>;
    }
    if (v.length && v.every((x) => Array.isArray(x) && x.every((y) => typeof y === "string"))) {
      const rows = v as string[][]; const cols = Math.max(...rows.map((r) => r.length));
      return (
        <div style={{ ...full, display: "flex", flexDirection: "column", gap: 6 }}><span className="label-caps">{label}</span>
          {rows.map((r, i) => <div key={i} style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr) auto`, gap: 6 }}>{Array.from({ length: cols }, (_, c) => <input key={c} value={r[c] ?? ""} onChange={(e) => update([...path, i, c], e.target.value)} className="admin-input admin-input-sm" />)}<button type="button" className="link-btn link-danger" onClick={() => update(path, rows.filter((_, j) => j !== i))}>×</button></div>)}
          <button type="button" className="link-btn" style={{ alignSelf: "flex-start" }} onClick={() => update(path, [...rows, Array(cols).fill("")])}>+ Add row</button>
        </div>);
    }
    if (v.length && v.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
      const items = v as Record<string, Json>[];
      return (
        <div style={{ ...full, display: "flex", flexDirection: "column", gap: 8 }}><span className="label-caps">{label} ({items.length})</span>
          {items.map((it, i) => <div key={i} style={{ padding: 10, borderRadius: 10, border: "1px solid #e3e6ec", background: "#fff", display: "flex", flexDirection: "column", gap: 8 }}><div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#8c95a8" }}><span>{label} {i + 1}</span><span style={{ display: "flex", gap: 10 }}>{i > 0 && <button type="button" className="link-btn link-muted" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; update(path, n); }}>↑</button>}{i < items.length - 1 && <button type="button" className="link-btn link-muted" onClick={() => { const n = [...items]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; update(path, n); }}>↓</button>}<button type="button" className="link-btn link-danger" onClick={() => update(path, items.filter((_, j) => j !== i))}>Remove</button></span></div><Fields value={it} path={[...path, i]} update={update} /></div>)}
          <button type="button" className="link-btn" style={{ alignSelf: "flex-start" }} onClick={() => update(path, [...items, blank(tpl || items[items.length - 1]) as Record<string, Json>])}>+ Add {label.toLowerCase().replace(/s$/, "")}</button>
        </div>);
    }
    return <label className="label label-caps" style={full}>{label} (JSON)<textarea defaultValue={JSON.stringify(v, null, 2)} rows={4} onChange={(e) => { try { update(path, JSON.parse(e.target.value)); } catch { /* keep typing */ } }} className="admin-input" style={{ fontFamily: "monospace", fontSize: 12 }} /></label>;
  }
  if (v && typeof v === "object") return <div style={{ ...full, padding: 10, borderRadius: 10, border: "1px solid #e3e6ec", background: "#fff", display: "flex", flexDirection: "column", gap: 8 }}><span className="label-caps">{label}</span><Fields value={v as Record<string, Json>} path={path} update={update} /></div>;
  return null;
}
