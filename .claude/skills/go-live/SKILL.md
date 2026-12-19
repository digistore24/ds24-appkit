---
name: go-live
description: Brings the app online and proves that a purchase really unlocks access — pre-flight, the hosting handed to `setup-hosting`, then Digistore products and approval, the IPN on the real domain, a real test purchase and a re-check of security and performance live. Use this when the app is built, secured and scaled — before marketing — and when the user says "let's go live", "put it online for real", "launch it", "the whole launch", or asks whether a purchase will really work in production.
---
<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Go-Live — putting it online and verifying it

Goal: get the app **reliably live** and prove that the purchase-to-access flow works
in production. Guide the user step by step; they do not have to know anything
technical by heart. The reference behind every step is
[`docs/DEPLOY.md`](../../../docs/DEPLOY.md).

The **hosting itself is its own skill** — `setup-hosting` — because it is a
conversation of its own: which host, what it costs, an account, a CLI, a token, a
database. This skill owns the two ends around it: is the app ready to go, and does it
really sell once it is up.

## 1. Pre-flight (before the deploy)

Nine checks, each a **stop condition**, and you run them yourself. Four the host
enforces anyway at boot, where the same fault reads as a broken deploy. What each
costs when skipped, and the one no boot guard can catch:
[`references/preflight.md`](references/preflight.md).

1. **Green locally** — `node run.mjs test` and `node run.mjs build`, no errors.
2. **The app has a domain of its own** — bought before the first deploy, a test
   one included, and STAGING goes on a subdomain of it (`test.<domain>`). Not for the
   address: for the sign-in mails' sender, which no host address and no public mailbox
   can be. **Never plan a test go-live "without buying a domain".**
3. **Mail delivery exists, over a path the host allows** — otherwise
   `node run.mjs mail-setup`. Brevo or Postmark work on every host; SMTP only where the
   host lets it out, and several do not on their cheaper plans. Mandatory in STAGING/PROD, where
   the app aborts at startup without it. **The single most common reason a first
   deploy fails.**
4. **The sender address is on the app's own domain** and verified at the provider
   (DKIM/SPF), and `NEXT_PUBLIC_APP_NAME` is set **at the host**.
   `node run.mjs doctor --deploy` gives the verdict from this machine.
5. **The app's own address is set at the host** — `APP_URL=https://YOUR-DOMAIN`,
   no trailing slash, and no `AUTH_URL`/`NEXTAUTH_URL` beside it. STAGING/PROD abort
   at startup without it, because everything the app MAILS OUT takes its origin from
   it — the sign-in link above all (`setup-hosting` step 7).
6. **Somewhere for files to live — *if the app takes files*.** `config/media.json` →
   `enabled` first; if yes, `node run.mjs media-check`. Booking the bucket was
   `setup-hosting` step 6b; this is the check that it happened.
7. **The home page sells the product, not the template** — a still-placeholder
   `app/page.tsx` is the skill **`salespage`**.
8. **The icons are the app's** — the three under `public/icons/` against
   `app/icon.png`; they land on a customer's home screen and stay. The skill is
   **`design`**.
9. **Migrations and the law** — `drizzle/` up to date (`node run.mjs db-generate`),
   and `node run.mjs legal-check` green **before** the deploy: a placeholder Impressum
   on a live domain is both a legal problem and the first thing a visitor reads. What
   fixes it is **`compliance-check`**.

## 2. Hosting → **`setup-hosting`**

Start that skill and let it finish. It settles the host with the user (Render,
unless they already have one), says what it costs before anything is booked,
creates the app, the managed Postgres and the media bucket, sets every
environment variable, wires `npm run db:migrate` into the deploy and puts a
domain on it. The order of every task in this skill and that one, with the exit
condition of each: [`docs/deploy-runbook.md`](../../../docs/deploy-runbook.md).

Come back here when the app answers on its domain.

## 3. Database in production

`setup-hosting` wires `npm run db:migrate` as the host's **pre-deploy step**, so it
runs before each new version takes traffic. If it was left out, put it in now rather
than migrating by hand — a manual step in a deploy is one that gets skipped exactly
once ([`docs/DEPLOY.md`](../../../docs/DEPLOY.md) → *Migrations*).

**Then two things the migration did not do, and neither happens by itself.** The
operator account — "first sign-in becomes owner" is DEV-only, so on a live app the
first person through the door may be a customer — is
`node run.mjs user-create --email you@example.com --role owner --apply` against the
production `DATABASE_URL`. And the app's own CONTENT is still only on the machine it
was built on: step 5's **content parity** item.

## 4. Digistore: products, approval & IPN on live

**Every environment has its own product set** — what the user has been test-buying
locally is the `[DEV]` set and it never goes live
([`docs/environments.md`](../../../docs/environments.md)). This creates the **PROD**
one, and only **after the app is deployed and answers**: registering the IPN needs
`https://YOUR-DOMAIN/api/ipn` to return HTTP 200. You run all of it.

1. `APP_URL_PROD=https://YOUR-DOMAIN` into the local `.env` — **not** `APP_URL`,
   which stays local or the development login dies.
2. `node run.mjs ds24-sync --env prod` — the live products, their ids into
   `productIds.prod`, and the prod IPN connection scoped to exactly those products.
   Never `node scripts/ds24/sync-products.mjs`: it skips the IPN, and purchases then
   unlock nothing. Three stops here:
   - **The run WILL stop the first time and list what it would create.** This is the
     one place that list matters most: it is the live account, and creating cannot
     be undone from here. Read every line out to the user by name, wait for their
     yes, then repeat the command with `--create-new`. Anything on that list they do
     not sell gets `"sell": false` in `config/digistore-products.json` first.
   - 🚨 **It adopts; it must never recreate.** Products that have no set yet are
     updated in place by the first `--env prod` run, so sales and approvals
     survive. **A product that already sells appearing in that create list: stop and
     look before you pass `--create-new`.** That is now a refusal you have to
     override rather than a line scrolling past in a dry run.
   - 🚨 **Read the warnings and fix the registry first.** Last moment to get one
     product per plan AND language right; a gap puts half your customers on an order
     form in the wrong language, and fixing it later means new products, new
     approvals and dead links you already handed out.
3. **Prices are already there — as payment plans the sync wrote**, one per way to
   pay, copied from `config/digistore-products.json`. Never edit them over there:
   the next sync overwrites them. Say that to the user in one sentence now, or
   they will edit the copy and conclude the app forgets prices.

   🚨 **And LOOK at each live product's own order form before step 4.** A product
   the sync could not write a plan for still has Digistore24's default (about
   27 €, single payment). The app never charges it; the product's order form
   does — and step 4 is what makes that form publicly findable. On a subscription
   such an order grants access **for ever**:
   [`docs/digistore-integration.md`](../../../docs/digistore-integration.md) →
   *The plan on the product*.
4. `node run.mjs ds24-approval --apply`, once the product description and the app are
   mature. Read the dry run first, then check that **every** row reaches `approved`
   and not only the first — a bilingual plan is two products at two marketplaces, and
   the second gets forgotten. **A Direct Seller has no approval step at all**: the
   command says so and writes nothing. That rule and every refusal `--apply` makes on
   purpose: [`docs/digistore-integration.md`](../../../docs/digistore-integration.md).
   🚨 **Digistore24 refuses a product that is not ready for review, and its words
   name a parameter** ("falscher Parametertyp … data[approval_status]"). Reported
   twice: it wanted a **test order for that product** first, and its **quick-start
   checklist complete** — a plan the sync wrote counted only after it was opened
   and saved once in the backoffice. The command now says so per product and goes
   on with the rest; tell the user those two steps, then run it again or let them
   request the approval on the product in the backoffice. Never "fix" the request.
   ⚠️ **Approval is a marketplace LISTING, so it is also the moment the product's
   own order form becomes something strangers find.** They then buy at the plan
   from item 3, not at yours — and that purchase lands, attributes and grants like
   any other. Approve because you want the marketplace, and know that this comes
   with it.
5. `node run.mjs ds24-testpay --recreate` — rotate the test-purchase key. It is
   account-level, so an old copy on a live checkout URL unlocks free purchases.
6. **Get the IPN secrets to the host.** Step 2 wrote `…_PROD` reference copies of
   the passphrase and the domain id into the local `.env`; the host needs them
   under the **unsuffixed** names, with `DIGISTORE_API_KEY`. **Until then the live
   app rejects every IPN signature** and a paid purchase unlocks nothing.
   `node run.mjs ds24-ipn-secrets --env prod` — read the target it names out to
   the user and get their yes that it IS the live app (the prod passphrase in
   another service breaks that one), then on Render `--host render --apply`, on
   any host with a CLI `--apply --set-command` (its template is in `docs/hosting.md`), and with
   only a dashboard `--to-file` — each waits until, or ends in `--check` proving,
   the live app accepts a signed connection test
   ([`docs/DEPLOY.md`](../../../docs/DEPLOY.md) → *Connecting Digistore24*).

## 5. Smoke test (live)

Six things have to be true before the launch is finished. The walk-through — the
commands, what their output means, and the two content legs that may still need
filling — is [`references/smoke-live.md`](references/smoke-live.md).

- **The app and its database answer** — `/api/healthz` and `/api/readyz`. These two
  are what `setup-monitoring` step 4 makes repeat, so offer it once the launch is done.
- **Every page answers, signed in** — `node run.mjs smoke --url https://…` after
  `node run.mjs smoke-account --apply` gave it a way in. No 5xx, and "N protected
  page(s) NOT checked" is not a pass.
- **The sign-in mail leaves the server, and is right** — `node run.mjs health --url
  https://…` with no finding on its `mail` line first, then the mail itself, not only
  the page it leads to: the product's
  name, a **button whose link is on the live domain** — not `localhost`, not the
  host's internal name; that is `APP_URL` at the host, and the boot guard can only
  prove it is *a* URL, never that it is *yours* — footer links on the live domain,
  the Impressum's text in the **mail's** footer.
- **The domain is verified in Google Search Console** — now, not when something goes
  wrong: it is where Google reports a Safe-Browsing flag and the only place a review
  can be asked for ([`docs/troubleshooting.md`](../../../docs/troubleshooting.md)).
- **Production holds the app's own content and knowledge media**, if it ships any.
  `node run.mjs content-check --env prod` green is the exit condition — and then one
  real content page opened by hand, because an empty course page is a clean 200
  ([`docs/content.md`](../../../docs/content.md)). With the `courses` module,
  `node run.mjs courses-export` first: a course built only in the local database
  is what made a live app's course pages empty (field report 2026-11).
- **A purchase works end to end** — "test connection" in Digistore24 (IPN
  `connection_test` → 200), then a real/test purchase: the order shows up and access
  is unlocked. Custom domain + HTTPS active.

## 6. Checking the experience, security & performance against LIVE

- Run **`ux-gateway`**, **`security-gateway`** and **`performance-gateway`** once more
  against the live instance — the full pass in each, and this time the `host` check
  has something to look at and the load test runs against the live URL at the
  number the last performance report's `Load target:` line names (100 by default).
  All three write a dated report into `docs/reports/`, and those reports are the
  record that the launch was checked. Only when they are green is "live" finished.
- **`ux-gateway` has something here it cannot have locally: a real purchase on the
  real domain.** Buy one as a stranger would, on a phone, and stop on the page you
  land on afterwards. That is the screen the whole launch is judged on, and the one
  nobody sees until the day it is live.

## 7. Safeguards

- Know the rollback path (roll the previous deploy back at the host).
- Backups of the production DB enabled.

## Principles
- **Test live first, then advertise.** Do not market anything that is not verified live.
- **Secrets only at the host**, never in the code/repo.

Next step after a successful go-live: **`go-to-market`** (marketing).
