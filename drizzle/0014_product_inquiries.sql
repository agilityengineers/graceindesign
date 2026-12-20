-- Product & Design inquiries (src/lib/product-inquiry.ts): a lead type so the Leads dashboard can tell product-information
-- requests from consultation requests, the video/article title and featured manufacturer each inquiry came from, and the
-- per-article CTA settings. Additive only: every existing lead becomes "consultation", every article "automatic".
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'consultation' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "source_title" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "manufacturer" text;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "inquiry" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_kind_idx" ON "leads" USING btree ("kind");
