# Product & Design inquiries

Think of this feature as a set of signposts that all point to one front desk. A signpost reading *Inspired by what you see?* can be put up anywhere on the site. Out of the box it stands under every Home Health Series video and at the bottom of every WELLness article. Whichever one a visitor follows, they arrive at the same form, and the desk notes which signpost they came from.

## What visitors see

| Where | What | On by default? |
| --- | --- | --- |
| Under every Home Health Series video (featured episode and each carousel card) | A one-line link: *Request product & design information →* | Yes |
| Bottom of GID's own articles in the automatic categories (**WELLness** to start), in News & Insights or the Caribbean Blog | A discreet CTA: heading, one line of description, outlined button | Yes, for those categories |
| Bottom of any other article, in either section | The same CTA | No: switch it on in the article |
| Any service page (Residential, Aging In Place, Commercial…) | The CTA, just above the consultation form | No: switch it on in the service |
| Any CMS page (Home, Healthy Home Resources, Caribbean Connection, AIP Products, custom pages…) | The *Product & Design inquiry CTA* block | No: add the block |

Nothing is ruled out: Caribbean Connection pages and Caribbean Blog posts work like everywhere else. They just start without a CTA, since none of their articles are in the WELLness category, until you add one.

Every CTA leads to **`/product-inquiry`**, which:
- shows "You're asking about *<video or article title>*" and a *Back to the video / article* link;
- asks *What would you like more information on?* with the categories (several can be ticked);
- asks for name and email (required), phone (optional, or required if the visitor prefers a call or text), city and state/country, preferred method of contact, and additional information;
- submits with **Connect with GID**, then shows a thank-you with the same *Back to …* button.

## Managing it (no developer needed)

**Admin → Form builder → Product & Design form** (owners):
- **CTA wording:** heading, description, button, and the text of the link under videos. Change it once and every CTA follows.
- **Master form:** the question, the submit button, and the categories (rename, move up/down, untick *Shown* to hide, add, remove). Hidden or removed categories stay on the leads that chose them.
- **Where the CTA shows:** switch the video links or the article CTAs off site-wide, and choose which article categories get the CTA automatically (comma-separated, e.g. *WELLness, Aging In Place*).
- **Notifications:** email the sales inbox, post to Slack, text Grace (off), and the visitor acknowledgement email.
- **Inquiries so far:** which videos and articles have brought in inquiries.

**One video:** Content → Pages → Home Health Series → *Edit* the Featured episode or Episode carousel block. Each episode has **Hide product link** and **Featured manufacturer**. Save draft, then publish the page.

**One article** (News & Insights or Caribbean Blog): Content → Posts → the article → **Product & Design inquiry** card: *Automatic / Always show / Hide*, an optional headline and button text, and the featured manufacturer.

**A service page:** Content → Services → the service → **Product & Design inquiry** card: *Off / Show on this service page*, optional headline and button text, and the featured manufacturer. The CTA sits just above the consultation form, which stays.

**Any other page**, Caribbean Connection included: Content → Pages → the page → *+ Add block* → **Product & Design inquiry CTA**. Leave the wording blank to use the site-wide wording. *Content title* names what the visitor is asking about (it defaults to the page title). Use *Hide/Show* to switch the block off and on, then publish the page.

**Featured manufacturer** is never shown to visitors. It is attached to each inquiry automatically, so you can report back to manufacturers.

## Where inquiries go

- **Leads:** each inquiry is a lead of type *Product & Design* (badge on the row and card). Use the **lead type** dropdown to see only these, or only consultations. Opening one shows the *Product & Design inquiry* panel: which video or article (with a link), the page, the featured manufacturer, the categories, preferred contact and location. Search also matches video/article titles and manufacturers. *Export CSV* respects the type filter and includes those columns.
- **Email** to the sales inbox, **consultation@graceindesign.net** (Form builder → Consultation form → Notifications → *Sales inbox*), with Reply-To set to the visitor.
- **Slack**, if `SLACK_WEBHOOK_URL` is set. **Text** is off.
- **The visitor** gets: "Thank you for your interest in the products and design solutions featured in *<title>*. We've received your request for information on: … A member of the Grace In Design team will be in touch." There's no response-time promise. It comes from consultation@, so their reply lands in the sales inbox.
- Inquiries are **not** added to consultation drip emails and don't get the pre-consult checklist.

## Reviewing and testing before it goes live

1. **Merge** this branch into the Replit workspace. The post-merge script installs packages and runs `npm run db:setup -- --if-empty`, which applies migration `0014_product_inquiries` to the **workspace (development) database only**. If it doesn't run, use `npm run db:migrate` in the Replit shell.
2. **Check** in the Replit shell: `npm run verify` (types, lint, production build), then `npm run test:product-inquiry`, then, with the app running, `node tests/smoke.mjs`.
3. **Try it on the preview link:**
   - Healthy Home Resources → Home Health Series: the link under each video opens the form and names the video. *Back to the video* returns to it.
   - Publish a test article in the **WELLness** category: the CTA appears at the bottom. Switch it to *Hide* and it disappears. Switch a Caribbean Blog post to *Always show* and it appears there too.
   - Switch the CTA on for a service page and add a CTA block to another page, e.g. Caribbean Connection. Each opens the form naming where it came from.
   - Submit the form on a phone-sized window. The lead appears in Admin → Leads with the *Product & Design* badge. Without SendGrid/Slack keys in the workspace, the emails and Slack post appear in Client ops → Outbox (status *logged*) instead of being sent.
   - Edit the wording and categories in Form builder → Product & Design form and see them change on the form.
4. **Publish** from Replit when you're happy. Replit applies the new database columns to production.

**Nothing needs re-creating after publishing.** The video links and article CTAs work from the defaults in code, so they appear on the live site immediately. Only things you *changed* in the workspace admin while testing (wording, categories, episode manufacturers, extra CTA blocks) need repeating in the live admin, because Replit publishing copies code and structure, not content.
