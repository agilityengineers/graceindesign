"use client";
import { useState } from "react";
import UploadButton from "./UploadButton";

/**
 * The extra preview pictures on a shop product's page (the main photo is set separately). Each picture
 * is uploaded straight to the media library and submitted with the form as an `images` field; "←" moves
 * one earlier, "Remove" takes it off the product (the file stays in the library).
 */
export default function GalleryEditor({ initial, max = 12 }: { initial: { ref: string; preview: string }[]; max?: number }) {
  const [items, setItems] = useState(initial);
  const move = (i: number) => setItems((list) => { if (i === 0) return list; const next = [...list]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; return next; });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map((it) => <input key={it.ref} type="hidden" name="images" value={it.ref} />)}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
        {items.map((it, i) => (
          <div key={it.ref} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
            <img src={it.preview} alt={`Preview ${i + 1}`} style={{ width: 104, height: 78, objectFit: "cover", borderRadius: 8, border: "1px solid #e3e6ec", background: "#f7f8fa" }} />
            <span style={{ display: "flex", gap: 10 }}>
              {i > 0 && <button type="button" className="link-btn" onClick={() => move(i)} aria-label={`Move preview ${i + 1} earlier`}>← Earlier</button>}
              <button type="button" className="link-btn link-danger" onClick={() => setItems((list) => list.filter((x) => x.ref !== it.ref))}>Remove</button>
            </span>
          </div>
        ))}
        {items.length === 0 && <span style={{ fontSize: 12, color: "#8c95a8" }}>No extra pictures yet. Add page previews, a cover close-up or a sample spread.</span>}
      </div>
      {items.length < max && <span style={{ alignSelf: "flex-start" }}><UploadButton label="Add a preview picture" accept="image/jpeg,image/png,image/webp,image/avif" onUploaded={(r) => setItems((list) => (list.some((x) => x.ref === r.url) ? list : [...list, { ref: r.url, preview: r.url }]))} /></span>}
      <span style={{ fontSize: 11, color: "#8c95a8" }}>Pictures are kept when you press Save product below.</span>
    </div>
  );
}
