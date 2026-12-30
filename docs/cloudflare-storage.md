# Files on Cloudflare (R2)

Uploaded files (site images, video, client documents, the shop's paid downloads) can live in Cloudflare R2 instead of Replit Object Storage. R2 is Cloudflare's file storage; reading from it costs nothing per download, and Cloudflare's network delivers the bytes, so a 90 MB video or a buyer's PDF no longer travels through the website's server.

Two buckets, like a shop window and a safe:

| Bucket | Holds | Who can read it |
| --- | --- | --- |
| **Public** (`R2_PUBLIC_BUCKET`, with a web address) | Site images and video: everything the media library serves to visitors | Anyone, straight from Cloudflare |
| **Private** (`R2_BUCKET`) | Client files (`leads/`, `projects/`), paid downloads (`store/`), uploads still in progress | Nobody directly. The site checks who is asking, then either streams the file or hands out a link that works for five minutes |

Which bucket a file goes to is decided from its storage key by the same rule that decides who may read it (`src/lib/media-access.ts`). A private file can never be written to the public bucket.

## Setup

1. **Cloudflare dashboard → R2 → Create bucket**, twice: for example `graceindesign-media` (public) and `graceindesign-private`.
2. **Public bucket → Settings → Custom domains → Connect domain:** `media.graceindesign.net`. Cloudflare adds the DNS record itself because graceindesign.net is already on Cloudflare. Leave the private bucket with no public access.
3. **R2 → Manage API tokens → Create API token:** permission *Object Read & Write*, limited to those two buckets. Cloudflare shows an **Access Key ID** and a **Secret Access Key** once.
4. **Replit → Secrets:**

   | Secret | Value |
   | --- | --- |
   | `R2_ACCOUNT_ID` | the account id (R2 overview page, right-hand side) |
   | `R2_ACCESS_KEY_ID` | from step 3 |
   | `R2_SECRET_ACCESS_KEY` | from step 3 |
   | `R2_BUCKET` | `graceindesign-private` |
   | `R2_PUBLIC_BUCKET` | `graceindesign-media` |
   | `R2_PUBLIC_URL` | `https://media.graceindesign.net` |

5. **Photo resizing (recommended, free at this size):** Cloudflare dashboard → Images → Transformations → enable it for `graceindesign.net`, **then** add the secret `R2_IMAGE_RESIZE` = `1`. In that order: with the secret on and the feature off, photos would point at an address Cloudflare doesn't answer.
6. Redeploy. Admin → Shop orders shows which store is in use.

## Moving the existing files

Nothing breaks when R2 is switched on. From that moment new uploads go to R2, and a file that is still only in Replit Object Storage is read from there and copied to R2 the first time someone asks for it. To move everything at once, in the Replit shell:

```bash
npm run media:to-r2 -- --dry-run     # what would be copied, and to which bucket
npm run media:to-r2                  # copy (safe to run again; never re-sends what is already there)
```

Nothing is deleted from Replit Object Storage. Leave it in place until you have checked the site, then empty it at leisure.

## What changes for visitors

- **Images and video:** stored links stay `/api/media/<key>`. For a public file that has reached R2, the site answers with a redirect to `https://media.graceindesign.net/<key>`, and the browser fetches it from Cloudflare (byte ranges included, which is what video players need). SVGs keep being served by the site, where a stricter security header applies to them.
- **Photos, with `R2_IMAGE_RESIZE` on:** the redirect goes through Cloudflare's resizer (`media.graceindesign.net/cdn-cgi/image/…/<key>`), which sends a copy at most 2000px wide in the smallest format the visitor's browser reads. The full-size original stays in the bucket. Only JPG, PNG and WebP go this way. Cloudflare's free plan covers 5,000 different resized photos a month, and the site asks for one size per photo; past the limit visitors get the original and nothing is charged.
- **Caching:** public files are stored with a note telling browsers to keep them for a year, which is safe because every upload gets a new, timestamped name. Files copied before December 30, 2026 were stored as "no-cache" by mistake; run `npm run media:to-r2` once more to correct them in place (it reports them as *relabeled*).
- **Paid downloads:** the order page's Download button goes to the site, which checks the order and redirects to a signed R2 link valid for five minutes, with the file's proper name.
- **Client documents** (`leads/`, `projects/`): still streamed through the site after the sign-in or portal check, exactly as before; only where the bytes are kept changes.

## Without the public bucket

Set only the first four secrets and everything is stored in the private bucket. Images are then still served through the site; paid downloads still use five-minute Cloudflare links. Add the public bucket later and run `npm run media:to-r2` again to move the images across.

## Limits and notes

- Uploads still pass through the site in 8 MB pieces (the host refuses larger requests), so one file is capped at 100 MB. Uploading straight from the browser to R2 would lift that; it is a follow-up.
- The brand photos and logos in `public/assets` are part of the site's code and stay on Replit. They are compressed there (full-size originals: `design/assets`) and kept by browsers for a week. When you change one, give it a new file name.
- Requests to R2 are signed in-house (`src/lib/r2-sign.ts`, AWS Signature V4, checked against AWS's published examples in `tests/r2-sign.test.ts`) rather than through an SDK.
- R2's free allowance covers 10 GB of storage and millions of reads a month; check Cloudflare's current pricing before relying on a figure.
