import { NextResponse } from "next/server";
import { handleThrivecart, thrivecartConfigured } from "@/lib/server/store";
import { parseBracketForm } from "@/lib/store";
export const dynamic = "force-dynamic";

/**
 * ThriveCart → site. Add this address under ThriveCart → Settings → API & Webhooks → Webhooks; it
 * then receives every sale, refund and subscription event for the account (docs/store.md).
 *
 * ThriveCart checks the address with a HEAD request before it accepts it, and posts form fields with
 * PHP-style names (`customer[email]`). Each notification carries the account's secret word, which is
 * how we know it is ThriveCart calling: anything without it is refused before it is read further.
 */
export async function HEAD() { return new Response(null, { status: 200 }); }
export async function GET() { return NextResponse.json({ ok: true, ready: thrivecartConfigured() }); }

export async function POST(req: Request) {
  let payload: Record<string, unknown>;
  try {
    if ((req.headers.get("content-type") || "").includes("application/json")) payload = await req.json();
    else payload = parseBracketForm(new URLSearchParams(await req.text()).entries());
  } catch { return NextResponse.json({ error: "unreadable body" }, { status: 400 }); }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return NextResponse.json({ error: "unreadable body" }, { status: 400 });
  const result = await handleThrivecart(payload);
  if (result.status === "unauthorized") return NextResponse.json({ error: "invalid secret" }, { status: 401 });
  // A failure answers 500 so ThriveCart sends the notification again; everything else is a 200, duplicates included.
  return NextResponse.json({ ok: result.status !== "failed", ...result }, { status: result.status === "failed" ? 500 : 200 });
}
