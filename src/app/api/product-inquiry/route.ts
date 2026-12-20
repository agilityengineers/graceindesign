import { NextResponse } from "next/server";
import { z } from "zod";
import { submitProductInquiry } from "@/lib/server/product-inquiry";
import { rateLimit } from "@/lib/server/rate-limit";
export const dynamic = "force-dynamic";

/** The Product & Design master form (/product-inquiry). Values are cleaned and checked again in submitProductInquiry. */
const Body = z.object({
  ref: z.string().max(200).nullable().optional(),
  categories: z.array(z.string().max(200)).max(60).default([]),
  name: z.string().max(400).default(""),
  email: z.string().max(400).default(""),
  phone: z.string().max(100).optional(),
  location: z.string().max(400).optional(),
  details: z.string().max(6000).optional(),
  contactPref: z.string().max(60).optional(),
  utm: z.record(z.string().max(200)).optional(),
  website: z.string().optional(), // honeypot
});

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const rl = await rateLimit(`product-inquiry:${ip}`, 6, 3600);
  if (!rl.ok) return NextResponse.json({ ok: false, error: "Too many requests. Please try again later or call (770) 691-1600." }, { status: 429 });
  let body: z.infer<typeof Body>;
  try { body = Body.parse(await req.json()); } catch { return NextResponse.json({ ok: false, error: "Invalid submission." }, { status: 400 }); }
  const utm = body.utm ? Object.fromEntries(Object.entries(body.utm).filter(([k]) => /^utm_[a-z]{1,20}$/.test(k)).slice(0, 8)) : undefined;
  const res = await submitProductInquiry({ ref: body.ref ?? null, categories: body.categories, name: body.name, email: body.email, phone: body.phone, location: body.location, details: body.details, contactPref: body.contactPref, utm, honeypot: body.website }, { ip });
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
