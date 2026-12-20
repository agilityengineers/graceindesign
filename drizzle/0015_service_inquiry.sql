-- Product & Design inquiries anywhere: service pages can show the CTA too (off unless a service switches it on in
-- Content → Services). Additive: every existing service gets '{}' (automatic = off).
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "inquiry" jsonb DEFAULT '{}'::jsonb NOT NULL;
