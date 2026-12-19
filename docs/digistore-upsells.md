<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Upsells — a second offer straight after the first purchase

_Read by `setup-digistore` when the operator wants one. The Digistore24 side is
from their help centre (*Upsells*, *Set up upsell flow*, *Integrate upsell page*,
*EU legal criteria for upsell pages*, *Use your own upsell confirmation page*),
read 2026-12-19; re-read a step there before relying on it months later._

An upsell is an offer on a page of its own that the buyer sees **right after
paying for the first product, before the thank-you page**: "you have the course —
add the coaching for 49 €?". One click on yes and Digistore24 charges the payment
details they just entered. Digistore24 calls the first product the *initial
product* and the order of offers the *upsell flow*, set up in the **Conversion
Cockpit** of the initial product; up to six offers can follow each other.

## What the app already does — nothing to build for the access

🚨 **The upsell is a separate order with its OWN `order_id`** and its own
`on_payment` (`docs/digistore-integration.md` → *The IPN*, the `order_id` row).
The IPN resolves it by the charged `product_id`, exactly like a purchase from
`/plans`, and grants that product's key. So:

- The upsell product is **one more entry in `config/digistore-products.json`**,
  with its own Product Key, price and `productIds` — synced by `ds24-sync` like
  every other.
- What it unlocks is asked with **`hasPlan(memberId, "<its key>")`**, never by
  looking at the first order. A refund of one order ends only that order's grant;
  Digistore24 bills and refunds the two separately.
- **Who it belongs to** is found the same way as for every purchase: the identity
  in `custom` where Digistore24 carries it into the upsell order, otherwise the
  buyer's email — and a buyer with no account yet gets both orders when they sign
  in with that address (`lib/digistore/claim.ts`). Whether `custom` travels into
  the upsell order is not documented; after the test purchase,
  `/dashboard/admin/purchases` shows whom the upsell order went to.

## Two kinds of upsell product

| | in the registry | at Digistore24 (backoffice, by hand) |
|---|---|---|
| **also sold on its own** (the coaching is on `/plans` too) | a normal entry | *Properties → Product information → **Upsell page***: the address of the upsell page |
| **only as an upsell** (cheaper, or only makes sense after the first) | `"upsellOnly": true` — synced, never on `/plans`, the checkout refuses it | *Properties → Sales limits → Upgrade/Downgrade/Upsell*: **"Can ONLY be bought as … an upsell"**, *Forward if not eligible* → the app's `/plans`; and the upsell page goes into ***Sales page***, not *Upsell page* |

A cheaper upsell of something that is also sold at full price is **two entries
and two keys** (`coaching`, `coaching_upsell`), and every gate names both —
`hasPlan(m, "coaching") || hasPlan(m, "coaching_upsell")`, a media file
`planKeys: ["coaching", "coaching_upsell"]`. Not a second payment option on the
first entry: an option would show the discount on `/plans` to everybody.

⚠️ **One flow per language.** Every offering is one Digistore24 product per
language (`docs/digistore-integration.md` → *The order form's language*), and the
flow hangs on the initial product — so a German and an English initial product
each get their own flow, pointing at the upsell product of their language.

## The upsell page — a page of the app

Digistore24 sends the buyer to a page **you** host, and that page carries their
decision buttons. Build it as a public page, e.g. `app/upsell/<key>/page.tsx`:

1. **Public, and said so**: one line in `app/route-protection.test.ts` — the buyer
   arrives from the order form, usually without an account in this app.
2. **The EU rules for the page** (Digistore24, *EU legal criteria for upsell
   pages*), next to the button: what the product is; its price and any extra cost;
   which payment plan pays it; which terms apply. 🚨 It must not suggest the first
   purchase is unfinished ("your order is not complete yet", a progress bar) and
   the button must not say "add to order" or call a paid product a gift. "Yes, I
   want the coaching" and "No, thanks" are the safe words. The price comes from
   `formatPrice()`, like everywhere.
3. **Digistore24's two pieces of code**, from the Conversion Cockpit → the upsell
   item → *(5) Links to insert*:
   - the **JavaScript line** goes into the page's head — it adds the session id
     the upsell needs;
   - and either the **Upsell buy button** (Digistore24's own buttons in a frame —
     the only true one-click upsell for EU buyers) or your own two buttons with
     the **Buy URL** and the **Do not buy URL** as their links. With your own,
     an EU buyer gets a Digistore24 confirmation pop-up: two clicks, still on the
     page.
4. **Let the browser load them.** The app's Content-Security-Policy refuses every
   foreign script and frame (`docs/embeds.md`): `node run.mjs embed allow
   <origin> --for script,frame`, with the origin read off the code Digistore24
   showed you — never a wider one — then `node run.mjs errors` after opening the
   page shows anything still refused.
5. Text in every `messages/<code>.json`, as always — but the page sells ONE
   language's product, so it links the code of that language's flow.

## Where the buyer lands afterwards

After the last offer Digistore24 shows its own confirmation page **unless the
flow has a thank-you page of its own**. Set it to the app's, or the buyer never
comes back to the app that is waiting for them:

*Conversion Cockpit of the initial product → Settings → **After the upsell flow,
direct buyers to …** → **… a custom URL*** → the same address the initial product
carries as its thank-you page (`ds24-sync` writes it: `…/optin/[ORDER_ID]`; on a
local app that is the redirect address it printed). With the default *"No, use
initial sale as a placeholder"*, `[ORDER_ID]` is the first order, which is what
`/optin` waits for. *Determine if duplicate purchases are allowed* in the same
Settings: say no for anything that grants access, a second coaching order would
be a second charge for one key.

## Proving it — the test purchase

On the environment the flow was set up for (DEV is fine; the checkout link marks
itself as a test there):

1. Buy the initial product from `/plans`; the upsell page must appear, with the
   Digistore24 buttons working.
2. Click yes. You land on `/optin/…`, then in the app.
3. `/dashboard/admin/purchases` — two orders with two different order ids, both
   to the same member. An order missing there that Digistore24 knows
   (`node run.mjs ds24-purchase --order <id>`, the id from their mail) is an IPN
   question, `setup-digistore` §4.
4. Sign in as that member: what the upsell unlocks is open, `hasPlan` says yes
   for both keys.
5. Refund the upsell order only at Digistore24: its grant ends, the first stays.

The API has no field for the flow or the sales limit, so those are the
backoffice's, and this test is the only thing that shows they are right.
(`updateProduct` does carry `upsell_thankyou_page_url` and
`redirect_to_custom_upsell_thankyou_page`; `ds24-sync` does not write them,
because nobody has yet measured what the second one accepts besides `Y`.)
