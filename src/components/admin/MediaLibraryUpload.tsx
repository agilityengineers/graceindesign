"use client";
import { useState } from "react";
import { uploadFile } from "@/lib/upload-client";
import UploadButton from "./UploadButton";

const done = (msg: string) => { window.location.href = `/admin/content/media?ok=${encodeURIComponent(msg)}`; };

/** The media library's Upload card: files go up one at a time, in pieces, with progress for each. */
export function MediaLibraryUpload({ slots, hint }: { slots: string[]; hint: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [slot, setSlot] = useState(""); const [alt, setAlt] = useState("");
  const [status, setStatus] = useState(""); const [error, setError] = useState("");
  const busy = !!status;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!files.length) { setError("Choose at least one file"); return; }
    setError("");
    try {
      for (const [i, f] of files.entries()) {
        const label = files.length > 1 ? `${f.name} (${i + 1} of ${files.length})` : f.name;
        await uploadFile(f, { slot: i === 0 ? slot : undefined, alt }, (p) => setStatus(`Uploading ${label}… ${Math.round(p * 100)}%`));
      }
      done(files.length > 1 ? `${files.length} files uploaded to the media library` : "Uploaded to the media library");
    } catch (err) { setError((err as Error).message); setStatus(""); }
  };
  return (
    <form onSubmit={send} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      <label className="label label-caps" style={{ gridColumn: "1/-1" }}>Files<input type="file" multiple disabled={busy} onChange={(e) => setFiles(Array.from(e.target.files || []))} accept="image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm,.pdf" className="admin-input admin-input-sm" style={{ paddingTop: 6 }} /><span style={{ fontSize: 11, color: "#8c95a8", textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>{hint}</span></label>
      <label className="label label-caps">Replace slot (optional)<input value={slot} onChange={(e) => setSlot(e.target.value)} disabled={busy} list="slots" className="admin-input admin-input-sm" placeholder="e.g. int.kitchen-windows" /><datalist id="slots">{slots.map((s) => <option key={s} value={s} />)}</datalist></label>
      <label className="label label-caps">Alt text<input value={alt} onChange={(e) => setAlt(e.target.value)} disabled={busy} className="admin-input admin-input-sm" /></label>
      <div style={{ gridColumn: "1/-1", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button type="submit" disabled={busy} className="btn btn-navy btn-xs" style={{ borderRadius: 8 }}>{busy ? "Uploading…" : "Upload"}</button>
        {status && <span role="status" style={{ fontSize: 12, color: "#4b5569" }}>{status}</span>}
        {error && <span role="alert" style={{ fontSize: 12, color: "#9a3c1e" }}>{error}</span>}
      </div>
    </form>
  );
}

/** "Replace" on a library card: swaps the file behind this entry everywhere it's used. */
export function MediaReplaceButton({ mediaId, accept }: { mediaId: number; accept: string }) {
  return <UploadButton label="Replace…" accept={accept} meta={{ mediaId }} className="link-btn" onUploaded={() => done("File replaced everywhere it's used")} />;
}
