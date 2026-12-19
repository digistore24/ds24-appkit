<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# You already have an app — and want this one's Digistore24 billing

_For the operator whose product already exists somewhere else (a web app, a
desktop tool, a plugin, a game server) and who wants to sell it through
Digistore24 without rebuilding it on this template._

There are two ways, and the first is the one this template stands behind.

| | **1. This app bills, yours asks** | **2. Your app bills itself** |
|---|---|---|
| what runs where | this app: sales page, checkout, IPN, accounts, access. Yours: the product | yours does everything, this template is only read |
| what you build | one call: "does this user hold plan X?" | signature check, idempotent order handling, an access table, refunds, missed payments — by hand |
| tested by the template | ✅ the whole path, measured 2026-12-19 (below) | ❌ none of it — you test it yourself |
| when | almost always | your product cannot make an HTTPS call to another server, or must not depend on one |

## 1. This app bills, yours asks

This app does everything around the money, exactly as for any app built on it:
products and prices (`config/digistore-products.json`, `setup-digistore`), the
sales page, the checkout, the IPN and the access record — a purchase grants,
a refund ends it, a missed payment pauses it. Your existing app asks one
question over HTTPS.

### Set this app up

1. **`node run.mjs module add api`, `node run.mjs db-migrate`**, then
   `"enabled": true` in `config/api.json` (`docs/api.md` → *Switching it on*).
2. **Deploy it** (`setup-hosting`, `go-live`). Your existing app will call it
   at its public address; nothing of it needs to run on the same server.
3. Each Product Key in the registry is what your app will check — `basic`,
   `pro`, whatever you named them. One key per thing your app unlocks.

### Link a user of your app to their account here — once

The API answers **per member**, with a key that member owns (`docs/api.md` →
*Getting a token*). So your app needs, once per user, a key:

- **Email and password** — your app shows "Link your purchase", the user types
  the email and password of their account HERE, your server posts them to
  `POST /api/v1/auth/token` and **stores the key, never the password**. A
  buyer signs in here by email link and has no password yet: they set one under
  *My account* first.
- **Or they paste a key** they created under *My account → App keys* — this
  needs `"selfService": true` in `config/api.json`.

Use `"scope": "read"`: checking access needs nothing else.

### Ask — on the server, never in the browser

```js
// The existing app's whole billing integration. Measured 2026-12-19 against
// a deployed copy of this template (§ "Measured").
const APPKIT = process.env.APPKIT_URL; // this app's public address

export async function linkAccount(email, password) {
  const res = await fetch(`${APPKIT}/api/v1/auth/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, name: "My existing app", scope: "read", lifetimeDays: 365 }),
  });
  if (!res.ok) throw new Error(`link failed: ${res.status}`);
  const { secret, expiresAt } = await res.json();
  return { key: secret, expiresAt }; // store per user, on your server
}

export async function hasAccess(key, productKey) {
  const res = await fetch(`${APPKIT}/api/v1/entitlements`, {
    headers: { authorization: `Bearer ${key}` },
  });
  if (res.status === 401) return { access: false, reason: "relink" }; // revoked or expired
  if (!res.ok) throw new Error(`AppKit answered ${res.status}`);     // fail closed
  // entitlements: [{ productKey, source, accessUntil }] · paused: ["basic", …] — plain keys
  const { entitlements, paused } = await res.json();
  if (entitlements.some((e) => e.productKey === productKey)) return { access: true };
  if (paused.includes(productKey)) return { access: false, reason: "paused" };
  return { access: false, reason: "not bought" };
}
```

- 🚨 **The key is a credential.** It lives on your server, next to the user's
  record — never in a browser, a mobile bundle or a log. The API sends no CORS
  headers, so a browser on another site cannot call it anyway, and a request
  carrying a foreign `Origin` is refused (`403`).
- **Fail closed.** No answer from this app is "no access, try again", never
  "access". Cache a YES for a minute or so to spare the round trip; a NO is
  never cached for long, or a buyer waits for what they just paid for.
- **`paused`** is a failed rebill, not a cancellation: say "your payment did
  not go through" and link to this app's `/dashboard`, where the buyer sees
  what to do.
- **Limits**: 120 calls a minute per member, across all their keys
  (`docs/api.md` → *Limits*). A cache keeps you far below it.

### Measured

2026-12-19, on a fresh deploy of the template with the `api` module on, the
client above in a folder of its own, a MEMBER account (not the owner — in DEV
the owner holds every product as a preview), purchases through `node run.mjs
ds24-ipn-simulate` (a signed IPN, the same path as a real one):

| step | the existing app's answer |
|---|---|
| linked, nothing bought | `not bought` |
| purchase of `basic` | access to `basic` — and still `not bought` for `starter` |
| refund of that order | `not bought` |
| the same order's payment again | still `not bought` — a refunded order never grants again |
| a wrong key | `401` |
| the right key from a foreign `Origin` | `403` |

Not measured: the `paused` answer (a missed rebill has no simulation command
yet) — it is the same list the dashboard reads, `pausedKeys()` in
`lib/entitlements/rules.ts`.

## 2. Your app bills itself — only the minimum, and on your own

If your product cannot ask a server, it has to receive Digistore24's
notifications itself. 🚨 **Nothing of this is tested by the template**: it is
your code, and the list below is what this template learned the expensive
way — read the linked sections before writing a line.

1. **Verify the SHA512 signature, first, and fail closed** — no passphrase or a
   wrong signature is `403` and nothing happens. The algorithm:
   `docs/digistore-integration.md` → *The IPN*. 🚨 **Test your implementation
   against `lib/digistore/ipn-vectors.json`**: it holds payloads with their
   correct signatures (including a captured live one), and three
   implementations are measured against the same file.
2. **`order_id` is the only key** — the same on the payment and its refund.
   There is no `purchase_id` in an IPN; reading one left every buyer of this
   template without access once. An upsell is its own order with its own id.
3. **Everything must be safe to receive TWICE.** Digistore24 retries until it
   gets a `200`, so a unique constraint on (`order_id`, product) decides, not
   your code's memory. And a handler that swallows an error and answers `200`
   loses that payment for good.
4. **The charged `product_id` decides what was bought** — not a value you put
   into the checkout link (`docs/digistore-integration.md` → *Who decides
   which product was bought*).
5. **Refund and chargeback end access for good; a missed payment pauses it.**
   A refunded order must never grant again, even if its payment arrives late.
6. **Answer the connection test** (`GET` → `200 OK`) — Digistore24 refuses to
   register an address that does not.

Then keep an access table (`member`, `product`, `order_id`, `until`,
`ended_at`) and ask only that table. What this template does at each of those
points is in `lib/digistore/ipn.ts` and `lib/digistore/payment-event.ts` —
reading them costs an hour and saves the class of bug each comment there
records.
