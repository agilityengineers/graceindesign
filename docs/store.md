# The shop (`/shop`)

Grace In Design sells its own digital products (the Healthy Home Series first) from the website, in the site's own design. Picture a small shop with a borrowed till: the **website** is the shop floor and the stockroom (catalog, product pages, search, reviews, the files themselves), and **ThriveCart** is the till (it takes the payment through Stripe, applies coupons, runs order bumps and upsells, pays affiliates). When the till rings, it tells the shop, and the shop hands over the goods.

## A sale, start to finish

1. A visitor opens a product page (`/shop/<slug>`) and presses **Buy now**, which opens that product's ThriveCart checkout.
2. They pay on ThriveCart. No account is needed.
3. ThriveCart posts `order.success` to `/api/webhooks/thrivecart`, carrying the account's secret word.
4. The site stores the order, matches what was bought to its products, and emails the buyer a private link: `/shop/order/<token>`.
5. On that page each **Download** is checked against the order, then served from Cloudflare R2 through a link that lasts five minutes (or streamed through the site when R2 isn't set up yet).
6. A week later the buyer is invited to review what they bought. Reviews show on the product page once approved.

ThriveCart does not host files, so the site does: they sit in private storage under `store/files/<productId>/`, which the public media route refuses to serve under any circumstances.

## One-time setup

| Step | Where | What |
| --- | --- | --- |
| 1 | ThriveCart → Settings → API & Webhooks → **ThriveCart order validation** | Copy the **secret word**. |
| 2 | Replit → Secrets | Add it as `THRIVECART_SECRET`, then redeploy. Don't paste it anywhere else. |
| 3 | ThriveCart → Settings → API & Webhooks → **Webhooks & notifications** | Add `https://graceindesign.net/api/webhooks/thrivecart`. ThriveCart pings the address before accepting it. |
| 4 | Admin → **Shop orders** | The green strip at the top confirms "ThriveCart is connected". |

Storage for the files is covered in `docs/cloudflare-storage.md`. The shop works before that is done (files are then kept in Replit Object Storage and streamed through the site).

## Adding a product

1. **In ThriveCart:** create the product with its price, and set its fulfilment to *Send them to a URL* → `https://graceindesign.net/shop/thanks` (a "check your email" page). Copy the checkout URL (*Get URL*).
2. **Admin → Products → Sold here:** type a title and price, press **Sell a product here**. The product is created hidden and its page opens.
3. On the product's page:
   - **What the shop page says:** title, short description (cards and the top of the page), full description, price, optional "was" price, category, badge.
   - **Pictures:** the main photo, plus up to twelve preview pictures (page previews, a sample spread).
   - **Checkout:** paste the ThriveCart checkout link. The ThriveCart product ID can stay empty: the Buy button sends the site's own product id along with the checkout, so the first sale fills it in.
   - **Files buyers receive:** upload the PDF or zip (any file type, up to 100 MB each).
   - **Where it shows:** tick **Show in the shop** when the strip at the top says *Ready to sell*. *Featured* puts it at the top of the shop and in the homepage row; the shelf boxes also place it on AIP Products or WELLness-Products.

The price on the page is what visitors read; the amount charged is the one on the ThriveCart product. Keep the two the same.

## Bundles, bumps, upsells and coupons

- **Bundle:** create it like any product (its own ThriveCart product and price), then tick the products it contains under **Bundle**. Buyers of the bundle receive every ticked product's files. Put what the contents cost separately in the "was" price and the page shows the saving.
- **Order bump or upsell:** these are set up in ThriveCart. When a product sold here is offered as a bump or upsell on another checkout, add that code to its **ThriveCart product ID** field (for example `12, bump-7, upsell-3`). ThriveCart names what was bought with these codes (`purchase_map`).
- **Coupons:** entirely in ThriveCart; nothing to do on the site.
- **No multi-product cart:** ThriveCart sells one product per checkout. Bundles and bumps are the way to sell several things at once.

## When something doesn't match

If a sale arrives for a code no product carries (a new upsell, a product created in ThriveCart first), the order is still recorded, the buyer is **not** emailed, the team is, and Admin → Shop orders shows the order as *waiting* with the code beside the item. Put that code on the right product (or upload the missing file) and the download email goes out by itself.

## Admin → Shop orders

- **Totals:** today, last 30 days, all time, and sales by product. Paid, live orders only. Fees, tax and affiliate payouts live in ThriveCart and Stripe.
- **Per order:** open the buyer's page, send the email again, reset download counts (each file can be fetched 25 times per order), close or reopen the downloads.
- **Refunds:** refund the money in ThriveCart. Its `order.refund` notification closes the order's downloads here. ThriveCart doesn't say which line was refunded, so the whole order closes; *Reopen downloads* undoes that after a partial refund.
- **Reviews tab:** approve, hide or delete. Every review comes from an order page, so each one is a verified purchase; public reviews show a first name and last initial.
- **Test mode:** ThriveCart test-mode sales arrive marked *test*, deliver normally (so the whole flow can be tried), and are left out of the totals and of review requests.

## What the buyer can do without an account

- Come back to `/shop/order/<token>` any time (the link in their email).
- Lost the email: `/shop/downloads` sends every order link for an address to that address. It answers the same way whether or not the address has orders.

## Where things live

| Piece | Where |
| --- | --- |
| Rules (reading ThriveCart notifications, prices, search, related products, download limits) | `src/lib/store.ts` (pure; `tests/store.test.ts`) |
| Orders, delivery, reviews, sales figures | `src/lib/server/store.ts` |
| Page data | `src/lib/data/shop.ts` |
| Public pages | `src/app/(site)/shop/` (`page.tsx`, `[slug]`, `order/[token]`, `downloads`, `thanks`) |
| Webhook, download, review, lookup | `src/app/api/webhooks/thrivecart`, `src/app/api/shop/*` |
| Admin | `src/app/admin/products/[id]`, `src/app/admin/orders`, `src/lib/actions/store.ts` |
| Tables | `products` (new columns), `product_files`, `orders`, `order_items`, `product_reviews` (`drizzle/0016_store.sql`) |

Products sold here are rows in the same `products` table as the links to other stores, with `retailer = "own"`. That is why they can sit on the existing shelves and the homepage featured row with no extra wiring.

## Links to the shop, and their wording

*Shop* is always in the main menu and the footer, with or without products (the sitemap lists `/shop` only once something is for sale).

| What | Edited in |
| --- | --- |
| Menu and footer names, including *Shop* and the video series | Content → Site settings → **Menu & footer labels** |
| `/shop` heading, introduction, "being stocked" message, search title and description | Content → Site settings → **Shop page** |
| A resource card's two links | Content → Pages → Healthy Home Resources → *hhr cards* → Edit: **Primary / Secondary CTA label** and **destination**, **Show secondary CTA** |
| A button under any page's introduction | Content → Pages → the page → *page header* → Edit: **Button label**, **Button destination**, **Show button** |

Settings go live when saved; page blocks are saved as a draft until **Publish**. A link with no label or no usable destination is left out rather than shown broken. A card showing two links stops being clickable as a whole, so each link does one thing.

**Existing databases:** content saved before the shop existed still links to Etsy until `npm run content:shop` is run against it (add `-- --dry-run` first to preview). It moves links, sets up the two new buttons, and prints the sentences that still say "Etsy" with where to edit each. A second run changes nothing, and it never overrides buttons an admin has since edited.

## Testing

```bash
npm run test:store                     # rules, link signing, storage routing (31 tests, no server needed)
THRIVECART_SECRET=test-secret-word npm run dev
THRIVECART_SECRET=test-secret-word npm run test:shop   # the whole flow in a browser against the dev server
```

`test:shop` creates products, posts sales the way ThriveCart does, downloads, reviews, refunds, and removes everything it made. For a real check after deploying, put a ThriveCart product in **test mode** and buy it.

## Not built yet

Customer accounts (an order link and the lookup page cover re-downloads for now), abandoned-cart emails (ThriveCart sends `cart.abandoned`; the site ignores it today), and courses (ThriveCart Learn). Affiliates and subscriptions run in ThriveCart with no site changes.
