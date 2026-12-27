<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Deploy runbook — every task, in order, on any host

This is the list an agent works through to put this app live and make it sell:
every task, the command that does it, who has to act, and how to know it is
done. It names no host except where Render, the one host the guidance
recommends ([`DEPLOY.md`](DEPLOY.md)), has a shortcut — every other host is
described by what it has to offer, so the same list works there too.

The reasons behind each step are in [`DEPLOY.md`](DEPLOY.md); the guided
conversation around them is the skills `setup-hosting` (part C) and `go-live`
(everything else). This file is the order, and the exit condition of each step.

**How to work it:**

- Top to bottom. A step whose *Done when* is not true is not done — do not move
  on and come back.
- **You** = the agent runs it. **User** = only the person can (an account, a
  payment, a click in a dashboard, a yes). Say what they have to do in one
  sentence, then wait.
- 🚨 **No secret ever travels through the chat** — not a password, not an API
  key, not a token. A command that writes `.env`, a browser login, or the user
  putting the line into `.env` or the host's settings themselves.
- Everything below is written for **PROD**. For a STAGING copy, the same list
  with `--env staging`, the `…_STAGING` keys, `APP_ENV=staging` and the
  subdomain `test.<domain>`.

---

## A. Before any host — on this machine

| # | Task | Who | Command / action | Done when |
|---|---|---|---|---|
| A1 | The app is green | you | `node run.mjs test` and `node run.mjs build` | both exit 0 |
| A2 | Migrations are current | you | `node run.mjs db-generate` after any schema change; commit `drizzle/` | `git status` shows no schema change without its migration |
| A3 | Nothing known is wrong | you | `node run.mjs security-check` | no HIGH or CRITICAL |
| A4 | The legal pages are real | you | `node run.mjs legal-check` (fixes: skill `compliance-check`) | green — a placeholder Impressum on a live domain is the first thing a visitor reads |
| A5 | The home page sells THIS product | you | look at `app/page.tsx` (fixes: skill `salespage`) | it is not the template's placeholder |
| A6 | Content is files, not local rows | you | `node run.mjs courses-export` if the `courses` module is installed; `node run.mjs kb-check` if the assistant is on | nothing "exists only in this database"; kb-check green |
| A7 | **A domain of the app's own** | user | buy one (a test go-live needs one too) | the user owns it and can edit its DNS |
| A8 | **A mail service** that sends from that domain | user + you | the user creates a Brevo or Postmark account (Brevo: EU-hosted); then `node run.mjs mail-setup` | `node run.mjs doctor --deploy` shows the sender domain ✓; DKIM/SPF verified at the provider |
| A9 | **A bucket for files** — only if `config/media.json` has `"enabled": true` | user | any S3-compatible store (`DEPLOY.md` → *What has to be in the environment* names seven) | endpoint, region, bucket, access key and secret exist; verified in F1 |
| A10 | The host is one this app can run on | you | `node run.mjs doctor --deploy` | no ✗ — in particular no Vercel/Netlify warning |

**The host has to offer five things** (`DEPLOY.md` → *What this app needs from
a host*): a Node ≥ 20 **process that keeps running** (the scheduler lives in
it — never serverless, never a plan that sleeps), a **managed Postgres with
backups**, **https on the user's own domain**, a **secret store**, and a way to
run a command **before a new version takes traffic**. A host that lacks one is
the wrong host; say which one is missing.

---

## B. Accounts and values the deploy will ask for

Collect these before C, so the host's settings are filled in one pass. The
values for secrets go straight from where they are made into `.env` or the
host — never into the chat.

| Value | Where it comes from |
|---|---|
| `AUTH_SECRET`, `CRON_SECRET`, `DIAGNOSTICS_SECRET` | generate each: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — on Render the Blueprint generates all three |
| `APP_URL` | `https://<domain>` — no trailing slash |
| mail: `BREVO_API_KEY` + `BREVO_SENDER` (or Postmark / SMTP) | the local `.env` after A8 |
| `MEDIA_DRIVER=s3` + `MEDIA_S3_*` | A9 |
| `DIGISTORE_API_KEY` | `node run.mjs ds24-connect` (browser login) — already in `.env` if the app was built here |
| `NEXT_PUBLIC_APP_NAME` | the product's name — **set before the build**, it is baked in |

---

## C. The host — app, database, variables, domain

### On Render (the recommended host)

| # | Task | Who | Action | Done when |
|---|---|---|---|---|
| C1 | Account | user | sign up at render.com, connect GitHub | the user is signed in |
| C2 | App + database in one step | user | *New → Blueprint* → this repository. Render reads `render.yaml`: web service and Postgres in Frankfurt, migration as pre-deploy command, three secrets generated. It asks once for every `sync: false` value (table B) | the Blueprint is deployed and the service is *Live* on its `…onrender.com` address |
| C3 | The price | you | read Render's pricing page for the two plans in `render.yaml`, say the monthly total | the user said yes to the number |

### On any other host

| # | Task | Who | Action | Done when |
|---|---|---|---|---|
| C0 | The host researched, before anything is booked | you | skill `setup-hosting` → `references/other-host.md`: the five needs with the host's own docs as source, the plans and the monthly total, every row below translated into this host | `docs/hosting.md` committed; the user said yes to host and price — or the research found a missing need and the answer is Render |
| C1 | Account, and a project for the app | user | at the host | signed in |
| C2 | A managed Postgres, with backups ON | user / you | at the host; the connection string goes into `DATABASE_URL` through the host's own binding, not pasted | the host shows the database running and its backup schedule |
| C3 | The app from the repository | you / user | build `npm ci && npm run build`, start `npm run start` (reads `PORT`) — or a container from `Dockerfile.selfhost` (`docker build -f Dockerfile.selfhost .`; its start command migrates first) | a build log that ends in success |
| C4 | Migration before every new version | you / user | the host's pre-deploy / release hook runs `npm run db:migrate` | the hook is configured — not "I will run it by hand" |
| C5 | Every variable | you / user | the required table in `DEPLOY.md` → *What has to be in the environment*, plus table B. `APP_ENV=production`, `AUTH_TRUST_HOST=true`. Never `AUTH_URL` or `NEXTAUTH_URL` | every required key is set; the app does not log `✗ Startup aborted` |
| C6 | Never sleeping | you | no auto-stop, no scale-to-zero, at least one instance always on | the host's setting says so |

### Both

| # | Task | Who | Action | Done when |
|---|---|---|---|---|
| C7 | The domain on the app | user | at the host: add the domain; at the registrar: the DNS record the host names | `https://<domain>/api/healthz` answers {"status":"ok"} over a valid certificate |
| C8 | `APP_URL` is that domain | you / user | `APP_URL=https://<domain>` at the host, redeploy | sign-in links will point there (checked in F3) |
| C9 | The reference copies on this machine | you | in the local `.env`: `APP_URL_PROD=https://<domain>`, `CRON_SECRET_PROD=` and `DIAGNOSTICS_SECRET_PROD=` with the host's values — **never change `APP_URL` itself**, it stays local or the development login dies | the three lines are in `.env` |
| C10 | Who the caller is | you | Render: `TRUSTED_CLIENT_IP_HEADER=true-client-ip` (in `render.yaml`). Elsewhere: measure once — `DEPLOY.md` → *Who the caller is* — and set `TRUSTED_CLIENT_IP_HEADER` or `TRUSTED_PROXY_HOPS` | the variable is set from a measurement or Render's row, not guessed |

---

## D. People and content in the new database

The migration created every table and filled none.

| # | Task | Who | Command | Done when |
|---|---|---|---|---|
| D1 | The operator account — before anybody else signs in | you | in the host's shell: `node run.mjs user-create --email <operator> --role owner --apply`; or on this machine with the production connection string for this one command: `DATABASE_URL="postgres://…" node run.mjs user-create …` (Render: *External Database URL*, and your IP address under the database's *Networking* while you need it) | "✓ User set … (role: owner)"; the operator signs in by mail |
| D2 | The app's content | you | `node run.mjs content-publish --env prod` (dry run), then `--apply` — needs `SETUP_KEY_PROD` and the setup surface on (`docs/setup-mcp.md`); otherwise the shell pair in `docs/content.md` | `node run.mjs content-check --env prod` green |
| D3 | A way in for the smoke test | you | `DATABASE_URL="postgres://…" node run.mjs smoke-account --apply` | it wrote the smoke password into `.env` |

---

## E. Digistore24 — products, IPN, the secrets at the host

Only once C7 is true: registering the IPN needs `https://<domain>/api/ipn` to
answer.

| # | Task | Who | Command | Done when |
|---|---|---|---|---|
| E1 | The live product set + IPN | you, then user | `node run.mjs ds24-sync --env prod` — it stops and lists what it would create on the LIVE account. Read every line out by name; on the user's yes, the same command with `--create-new`. 🚨 A product that already sells must never appear in that list | the run ends without warnings; `productIds.prod` filled; `DIGISTORE_IPN_PASSPHRASE_PROD` and `DIGISTORE_IPN_DOMAIN_ID_PROD` are in `.env` |
| E2 | The secrets at the host | you | `node run.mjs ds24-ipn-secrets --env prod` (plan, names the target — get the user's yes that it IS the live app), then one of: Render `--host render --apply` (`RENDER_API_KEY` in `.env`, created by the user); a host with a CLI `--apply --set-command "<cli> … {key}={value}"` (the template is in `docs/hosting.md`); a dashboard `--to-file .dev/host-secrets.env`, the user pastes it, the file is deleted. Last: `--check` | "the app accepts Digistore24's signature" |
| E3 | Prices are the sync's | you | tell the user in one sentence: the payment plans were copied from `config/digistore-products.json`; editing them at Digistore24 is overwritten by the next sync | said |
| E4 | Each live order form looked at | you + user | open every live product's order form | no product shows Digistore24's default plan — `docs/digistore-integration.md` → *The plan on the product* |
| E5 | The test-purchase key rotated | you | `node run.mjs ds24-testpay --recreate` | the old key from development is dead |
| E6 | Approval (marketplace) — when the product is ready | you, then user | `node run.mjs ds24-approval` (status), then `--apply`. If Digistore24 refuses: a test order for that product first, and its quick-start checklist complete | every row `approved` — or the user decided to sell without the marketplace |

---

## F. Prove it — from outside, as a stranger would

| # | Task | Who | Command | Done when |
|---|---|---|---|---|
| F1 | Seven probes | you | `node run.mjs health --url https://<domain>` | "Nothing found — every probe ran." A `⏭` is not a pass |
| F2 | Every page, signed in | you | `node run.mjs smoke --url https://<domain>` | no 5xx, and no "N protected page(s) NOT checked" |
| F3 | The sign-in mail, by eye | user | sign in on the live app | the mail arrives, its button points at `https://<domain>`, the footer carries the Impressum |
| F4 | The log behind the 200s | you | `node run.mjs errors --url https://<domain>` | exits 0 |
| F5 | The scheduler runs | you | `node run.mjs cron --list --url https://<domain>` (a day later) | no enabled job "never ran" |
| F6 | Digistore24 reaches the app | user | "Test connection" on the IPN at Digistore24 | 200 |
| F7 | **A purchase unlocks access** | user + you | one real test purchase on the live domain; if access does not appear: `node run.mjs ds24-purchase --order <id>` | the order shows in the app and the buyer has access |
| F8 | Content renders | user | open one paid content page by hand | it shows the content — a green `content-check` proves presence, not rendering |
| F9 | Search Console | user | verify the domain at Google Search Console | verified — it is where a Safe-Browsing flag would be reported |

---

## G. After the launch

| # | Task | Who | Command / skill | Done when |
|---|---|---|---|---|
| G1 | The gateways against LIVE | you | skills `ux-gateway`, `security-gateway`, `performance-gateway` | each wrote a dated report into `docs/reports/` |
| G2 | Somebody hears it first when it breaks | you | skill `setup-monitoring` (an uptime check on `/api/readyz`) | an alert reaches the operator |
| G3 | A backup that has been restored once | user | at the host: restore the database to a new instance, look, delete it (Render: *Recovery*) | done once, dated |
| G4 | The rollback is known | user | where the host rolls back to the previous deploy (another host: `docs/hosting.md`) | they can name the button |
| G5 | Where things stand | you | `node run.mjs journey` | phase 3 reads done; `/dashboard/admin/launch` shows the live state |

Running it from here on — the rounds an app that is live keeps owing — is
[`operations.md`](operations.md) and the skill `operate`.
