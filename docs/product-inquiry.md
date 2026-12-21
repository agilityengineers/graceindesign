# Product & Design inquiries

Think of this feature as a set of signposts that all point to one front desk. A signpost reading *Inspired by what you see?* can be put up anywhere on the site. Out of the box it stands beside every Home Health Series video and at the bottom of every WELLness article. Whichever one a visitor follows, they arrive at the same form, and the desk notes which signpost they came from.

## What visitors see

| Where | What | On by default? |
| --- | --- | --- |
| Beside every Home Health Series video (featured episode and each carousel card) | An outlined button next to *Watch now*: *Request Product Information →* by default. Each video can change its text, send it to the consultation form or another page or website instead, or hide it | Yes |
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
- **CTA wording:** heading, description and button, plus the two default texts for the video CTA: *Video CTA → product information form* ("Request Product Information") and *Video CTA → GID consultation form* ("Consult With GID"). Change one and every CTA without its own text follows.
- **Master form:** the question, the submit button, and the categories (rename, move up/down, untick *Shown* to hide, add, remove). Hidden or removed categories stay on the leads that chose them.
- **Where the CTA shows:** switch the video links or the article CTAs off site-wide, and choose which article categories get the CTA automatically (comma-separated, e.g. *WELLness, Aging In Place*).
- **Notifications:** email the sales inbox, post to Slack, text Grace (off), and the visitor acknowledgement email.
- **Inquiries so far:** which videos and articles have brought in inquiries, and which videos have started consultations (marked *Consultation*).

**One video:** Content → Pages → Home Health Series → *Edit* the Featured episode or Episode carousel block. Each episode has its own CTA settings:

| Field | What it does |
| --- | --- |
| **CTA text** | The button's wording, e.g. *Request Product Information* or *Consult With GID*. Leave blank to use the site-wide wording for its destination. |
| **CTA leads to** | *Product information form* (the default): the master form below. *GID consultation form*: the same consultation pop-up as every "Book a consultation" button. *Another page or website*: the **CTA link**. |
| **CTA link** | Only for *Another page or website*: a page on this site (`/services/aging-in-place`, opens in the same tab) or another website (`https://…`, opens in a new tab). Left blank, or if it isn't a usable link, the CTA goes to the product information form instead. A `/contact` link opens the consultation form. |
| **Hide the CTA on this video** | Removes the CTA from this video only. *Watch now* is unaffected. |
| **Featured manufacturer** | Never shown to visitors; recorded on every lead from this video. |

Save draft, then publish the page.

Whichever form the CTA leads to, the lead records **the video's title, its episode number and the featured manufacturer**. Think of the CTA as a luggage tag: it travels with the visitor to either form, and the desk copies it onto the lead. A consultation started from a video is still a normal consultation (same follow-up emails and checklist). It also gets a *From video* tag and a **Consultation request · started from** panel in Leads. Links to other websites (say a manufacturer's product page) can't create a lead, so they carry tags instead: `utm_source=graceindesign`, `utm_medium=video`, `utm_campaign=home-health-series`, `utm_content=episode-08`. The manufacturer can then see in their own analytics which episode sent the visit. If you paste a link that already has its own `utm_` tags, it's left exactly as you typed it.

**One article** (News & Insights or Caribbean Blog): Content → Posts → the article → **Product & Design inquiry** card: *Automatic / Always show / Hide*, an optional headline and button text, and the featured manufacturer.

**A service page:** Content → Services → the service → **Product & Design inquiry** card: *Off / Show on this service page*, optional headline and button text, and the featured manufacturer. The CTA sits just above the consultation form, which stays.

**Any other page**, Caribbean Connection included: Content → Pages → the page → *+ Add block* → **Product & Design inquiry CTA**. Leave the wording blank to use the site-wide wording. *Content title* names what the visitor is asking about (it defaults to the page title). Use *Hide/Show* to switch the block off and on, then publish the page.

**Featured manufacturer** is never shown to visitors. It is attached to each inquiry automatically, so you can report back to manufacturers.

## Where inquiries go

- **Leads:** each inquiry is a lead of type *Product & Design* (badge on the row and card). Use the **lead type** dropdown to see only these, or only consultations. Opening one shows the *Product & Design inquiry* panel: which video or article (with a link), the episode number for videos, the page, the featured manufacturer, the categories, preferred contact and location. Search also matches video/article titles and manufacturers. *Export CSV* respects the type filter and includes those columns, plus `episode`. Consultations started from a video show the same source details (video, episode, manufacturer) in their own panel and in the CSV.
- **Email** to the sales inbox, **consultation@graceindesign.net** (Form builder → Consultation form → Notifications → *Sales inbox*), with Reply-To set to the visitor.
- **Slack**, if `SLACK_WEBHOOK_URL` is set. **Text** is off.
- **The visitor** gets: "Thank you for your interest in the products and design solutions featured in *<title>*. We've received your request for information on: … A member of the Grace In Design team will be in touch." There's no response-time promise. It comes from consultation@, so their reply lands in the sales inbox.
- Inquiries are **not** added to consultation drip emails and don't get the pre-consult checklist.

## Reviewing and testing before it goes live

1. **Merge** this branch into the Replit workspace. The post-merge script installs packages and runs `npm run db:setup -- --if-empty`, which applies migration `0014_product_inquiries` to the **workspace (development) database only**. If it doesn't run, use `npm run db:migrate` in the Replit shell.
2. **Check** in the Replit shell: `npm run verify` (types, lint, production build), then `npm run test:product-inquiry`, then, with the app running, `node tests/smoke.mjs`. The per-video CTA needs no migration: its settings live in the episode blocks.
3. **Try it on the preview link:**
   - Healthy Home Resources → Home Health Series: the button beside *Watch now* (and at the foot of each carousel card) opens the form and names the video and episode. *Back to the video* returns to it.
   - Edit one episode: give it its own CTA text, set *CTA leads to* → *GID consultation form*, set a featured manufacturer, publish. Its button now opens the consultation pop-up; book a test consultation and check Leads → the lead's **Consultation request · started from** panel shows the video, episode and manufacturer. Try *Another page or website* with a manufacturer's address (opens in a new tab) and with `/services/aging-in-place`, and *Hide the CTA on this video*.
   - Publish a test article in the **WELLness** category: the CTA appears at the bottom. Switch it to *Hide* and it disappears. Switch a Caribbean Blog post to *Always show* and it appears there too.
   - Switch the CTA on for a service page and add a CTA block to another page, e.g. Caribbean Connection. Each opens the form naming where it came from.
   - Submit the form on a phone-sized window. The lead appears in Admin → Leads with the *Product & Design* badge. Without SendGrid/Slack keys in the workspace, the emails and Slack post appear in Client ops → Outbox (status *logged*) instead of being sent.
   - Edit the wording and categories in Form builder → Product & Design form and see them change on the form.
4. **Publish** from Replit when you're happy. Replit applies the new database columns to production.

**Nothing needs re-creating after publishing.** The video CTAs and article CTAs work from the defaults in code, so they appear on the live site immediately. Only things you *changed* in the workspace admin while testing (wording, categories, each episode's CTA text, destination and manufacturer, extra CTA blocks) need repeating in the live admin, because Replit publishing copies code and structure, not content.
