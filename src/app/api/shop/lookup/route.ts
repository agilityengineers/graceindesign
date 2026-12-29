import { NextResponse } from "next/server";
import { emailOrderLinks } from "@/lib/server/store";
export const dynamic = "force-dynamic";

/** "Email me my downloads". Always answers the same way, so it can't be used to find out who has bought something. */
export async function POST(req: Request) {
  let email = "";
  try { email = String((await req.json()).email || ""); } catch { /* fall through to the same answer */ }
  if (email.length <= 254) await emailOrderLinks(email).catch((e) => console.error("[shop] order lookup failed:", (e as Error).message));
  return NextResponse.json({ ok: true });
}
