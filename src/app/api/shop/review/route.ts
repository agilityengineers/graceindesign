import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { submitReview } from "@/lib/server/store";
export const dynamic = "force-dynamic";

/** A review written on an order page. The order token proves the purchase, so every review is from a real buyer; it shows on the site once approved in the admin. */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const r = await submitReview(String(body.token || ""), Number(body.productId), { rating: body.rating, title: body.title, body: body.body, name: body.name });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  revalidatePath("/admin/orders");
  return NextResponse.json({ ok: true });
}
