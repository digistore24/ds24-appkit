<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Partners — other people sell your product for a commission

_Read by `setup-digistore` and `go-to-market` when the operator wants
affiliates. The Digistore24 side is from their help centre (*Affiliate
commission*, *Use promolink*, *Invite affiliates to automatically approved
partnership*, *Start your affiliate program with Quick setup*, *Approval
criteria for affiliate support pages*) and from the API source, read
2026-12-19._

An **affiliate** (partner) promotes your product with their own link, the
**promolink**. Digistore24 sets a cookie when somebody clicks it, attributes the
sale to the partner, and pays them their commission straight out of the sale —
your app does nothing for it, and grants access exactly as for any other
purchase. What the app owns is three things: the **commission** on each
product, the **sales page** the promolink leads to, and a **page for partners**.

## 1. The commission — in the registry

```json
"course": {
  "name": "…",
  "affiliate": { "commissionPercent": 30, "autoAccept": true }
}
```

- 🚨 **Without this block, a product `ds24-sync` CREATES pays partners 0 %** —
  that is `createProduct`'s default. Nothing reports it: a partner signs up and
  promotes for nothing. With the block, the sync sends the rate on every run, so
  the registry is the one place it is set, like the price. Without the block it
  sends nothing, and whatever the backoffice says stays.
- **The percentage is of the NET** — what is left after VAT and Digistore24's
  fee — not of the price. Never turn it into "you earn 14.70 €" on a page.
- A change applies to sales from then on, and **only for partners who join
  afterwards**: an existing partner keeps the rate they signed up with until it
  is changed for them in *Affiliates & partners → Affiliate settings*.
- Usual rates, per Digistore24: 50 % in Germany, 75–90 % in the US. Their *Quick
  setup* recommends 30 % — a number for the operator to decide, never a default
  you set.
- **`autoAccept`** — `true`: every partner may start at once; `false`: the
  operator approves each one. 🚨 **Only `createProduct` takes it** —
  `updateProduct` has no such field. For a product that already exists the sync
  says so and the operator sets it in *Affiliates & partners → Quick setup*.

## 2. The sales page — where the promolink leads

The promolink is `https://www.checkout-ds24.com/redir/<product id>/<partner's
Digistore24 id>/` and it leads to the **sales page stored on the product**.
For an offering with an `affiliate` block, `ds24-sync` sends the app's home
page there — on staging and prod, where the app has a public https address. In
DEV it does not, and says so: a DEV product's promolink leads to the order form.

⚠️ Not yet measured: whether Digistore24 accepts every app address as a sales
page (the API checks it with a rule called `url_on_my_domain`). If a sync stops
on that field, the message names it — set the sales page by hand in the
backoffice (*My products → pencil icon → Sales page*) and tell whoever
maintains this template.

From the sales page the visitor buys through the app's own checkout. The
partner's cookie lives on Digistore24's domain and the order form is
Digistore24's, which is how the sale is attributed to them — the test purchase
in §5 is what proves it for this app.

## 3. The page for partners — `/partner`

Public, in every language, **and only there while a product pays a commission
above 0** — no product, no page (404) and no footer link. It shows what
Digistore24 asks of an affiliate support page: each product with its rate,
whether partners are approved automatically, the promolink with a placeholder
for the partner's own id, how to join, promotional material if there is any,
and the way to reach the operator (the Impressum). All of it comes from the
registry, plus two links only the backoffice can give, in `config/partner.json`:

| field | from the backoffice | when `null` |
|---|---|---|
| `invitationUrl` | *My products → pencil icon → Links → Invite affiliates*, or *Affiliates & partners → Quick setup → Invite affiliates*: a partner who signs up through it is accepted at once | the page sends partners to the Digistore24 marketplace |
| `materialsUrl` | the advertising media area (*Affiliates & partners → Marketplace → Advertising media*), or a page of your own | no button |

Both must be `https://` addresses; anything else stops the app at start.

## 4. In the backoffice, by hand

- **Partnerships exist only for APPROVED products** — the product approval
  (`setup-digistore`, *Which marketplace a product is submitted to*) comes
  first.
- **The marketplace entry** (*Affiliates & partners → Marketplace*, or *Quick
  setup → List product*) is how strangers find the product; Digistore24 reviews
  each one. Name the app's `/partner` address there as the affiliate support
  page. One entry per product family: Basic/Plus/Premium go in as *Similar
  products* of one entry, not three.

## 5. Proving it

1. `node run.mjs ds24-sync --env prod --apply` — the products carry the rate:
   the backoffice shows it under *Affiliates & partners → Quick setup*, together
   with *Automatic* or *Manual*.
2. Open `/partner` on the live app, in two languages: the products, the rate,
   the promolink of each language's product.
3. A test sale through a promolink (Digistore24: *Test affiliate
   link/advertising link*): the IPN of that order carries the partner
   (`affiliate_name`, `amount_affiliate`), and the buyer has access as usual.
