"use client";
import { useState } from "react";

/** The product's pictures: one large image and a row of thumbnails to switch it. Arrow keys move between pictures. */
export default function ProductGallery({ images, title }: { images: string[]; title: string }) {
  const [at, setAt] = useState(0);
  const list = images.length ? images : [`/api/placeholder?label=${encodeURIComponent(title)}`];
  const i = Math.min(at, list.length - 1);
  const step = (d: number) => setAt((i + d + list.length) % list.length);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} onKeyDown={(e) => { if (list.length > 1 && e.key === "ArrowRight") step(1); if (list.length > 1 && e.key === "ArrowLeft") step(-1); }}>
      <div style={{ position: "relative", aspectRatio: "4/3", borderRadius: 18, overflow: "hidden", background: "#f7f8fa", border: "1px solid #e9ecf1" }}>
        <img src={list[i]} alt={list.length > 1 ? `${title}, preview ${i + 1} of ${list.length}` : title} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
      {list.length > 1 && (
        <div role="group" aria-label="Preview images" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {list.map((src, n) => (
            <button key={`${src}-${n}`} type="button" onClick={() => setAt(n)} aria-label={`Show preview ${n + 1}`} aria-pressed={n === i} style={{ width: 76, height: 58, padding: 0, borderRadius: 10, overflow: "hidden", background: "#f7f8fa", border: `2px solid ${n === i ? "#1a2238" : "#e3e6ec"}`, cursor: "pointer" }}>
              <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
