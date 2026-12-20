"use client";
import { useRef, useState } from "react";
import { uploadFile, type UploadMeta, type UploadResult } from "@/lib/upload-client";

/**
 * A button that uploads the chosen file straight away, in pieces, showing progress and any error in
 * place. Used for videos and PDFs, which can be far larger than one request may carry.
 */
export default function UploadButton({ label, accept, meta, onUploaded, className = "btn btn-ghost btn-xs" }: { label: string; accept: string; meta?: UploadMeta; onUploaded: (r: UploadResult, file: File) => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(""); setProgress(0);
    try { onUploaded(await uploadFile(file, meta, setProgress), file); }
    catch (e) { setError((e as Error).message); }
    finally { setProgress(null); if (input.current) input.current.value = ""; }
  };
  const busy = progress !== null;
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
      <label className={className} style={{ borderRadius: 8, cursor: busy ? "progress" : "pointer", whiteSpace: "nowrap", opacity: busy ? 0.7 : 1 }} aria-busy={busy}>
        {busy ? `Uploading… ${Math.round(progress * 100)}%` : label}
        <input ref={input} type="file" accept={accept} hidden disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      {busy && <span role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} style={{ width: 120, height: 4, borderRadius: 2, background: "#e3e6ec", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${progress * 100}%`, background: "#1a2238", transition: "width .2s" }} /></span>}
      {error && <span role="alert" style={{ fontSize: 11, color: "#9a3c1e", maxWidth: 260, textAlign: "right" }}>{error}</span>}
    </span>
  );
}
