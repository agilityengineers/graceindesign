/** Five stars filled to a rating, with the number read out for screen readers. Decorative-free: no client code. */
export default function Stars({ value, size = 14, count }: { value: number; size?: number; count?: number }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const row = (color: string) => <span aria-hidden style={{ color, letterSpacing: 1.5 }}>★★★★★</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: size, lineHeight: 1 }}>
      <span role="img" aria-label={`${value.toFixed(1)} out of 5 stars`} style={{ position: "relative", display: "inline-block" }}>
        {row("#d9dee7")}
        <span aria-hidden style={{ position: "absolute", inset: 0, width: `${pct}%`, overflow: "hidden", whiteSpace: "nowrap" }}>{row("#e0a100")}</span>
      </span>
      {count !== undefined && <span style={{ fontSize: Math.max(12, size - 1), color: "#6b7486" }}>{value.toFixed(1)} · {count} review{count === 1 ? "" : "s"}</span>}
    </span>
  );
}
