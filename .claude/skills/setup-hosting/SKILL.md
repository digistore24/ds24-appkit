---
name: setup-hosting
description: Puts the app on a server — Render by default, or a host the user already has — says what they have to book and what it costs, and sets the whole deploy up with Postgres and a domain. Use this when the user wants to deploy, go online, "put it on a server", asks which host to choose, what hosting costs, mentions Render, Railway, DigitalOcean, a VPS, Vercel, an account, an API token or the environment variables, or when go-live reaches the hosting step.
---
<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Setting up the hosting

The user has an app that runs on their machine and wants it on the internet.
Most of them have never deployed anything, do not have an account anywhere, and
do not know what a managed Postgres is. **You do the deploy. They make three
decisions and click a few times.**

**The host is Render** unless the user already pays for one that meets the five
needs in [`docs/DEPLOY.md`](../../../docs/DEPLOY.md) → *What this app needs from
a host*. Render is the one the template ships a configuration for, and the one
whose database is backed up without anybody remembering to. **The order of every
task, with its command and exit condition, on any host, is
[`docs/deploy-runbook.md`](../../../docs/deploy-runbook.md)** — this skill is its
part C, and the conversation around it. Do not repeat either file back to the
user; read and act.

**Before anything else: `git status -sb`.** An `ahead` count means the
customer's repository at GitHub does not hold the app you are about to deploy
— push first; Render (and nearly every host) deploys from that repository, not
from this disk. Measured 2026-09-15: seventeen commits ahead at the moment the customer
asked what was left before going live.

## What you do, and what genuinely stays with them

You run every command yourself, through your Bash tool. Do not hand somebody a
command to type — they are not developers, and a command in a chat message is a
command that gets pasted into the wrong window.

**Only four things need a human**, all because a browser asks a person to agree
to something:

1. **Creating the accounts** — at the registrar for the domain, at the mail
   service and at the host (and entering a payment method).
2. **The Blueprint on Render** — *New → Blueprint*, this repository, then the
   values Render asks for once (`render.yaml`, step 7). On another host: its
   own sign-in or token, read off its documentation at the time.
3. **An API key for later** — on Render, `RENDER_API_KEY` (step 5), which the
   user puts into `.env` themselves; it lets `ds24-ipn-secrets` set the
   Digistore24 values in `go-live` without another round in the dashboard.
4. **The DNS records** for their domain, at whoever sells it to them — the
   record the host names, and the mail service's DKIM/SPF records.

Everything else — the values, the checks, the migration hook, the verification —
is yours.

## 1. Before anything: is there anything to deploy?

Three checks, and they take a minute:

```
node run.mjs test          # typecheck + tests, green
node run.mjs build         # the production build, without errors
```

A build that fails locally fails at the host too, only slower and with a worse
log. And settle the domain and the mail service (steps 2 and 3) **now**, not
after the first deploy.

## 2. Look the price up, then say it out loud

**There are no prices in this repository, on purpose** — they change, and a
number somebody budgeted on is worse when it is stale than when it is missing.
So look them up, at the moment you need them. (The one price written down is the user's own `docs/hosting.md` for a host that is not Render — dated, with its source.)

Before the user books anything, fetch the current pricing pages and give the
**whole** picture, because a test go-live costs the same four things a launch
does:

1. **one small always-on instance plus one small Postgres** at the host — both
   halves; the database is regularly the larger one (on Render: the two plans
   in `render.yaml`);
2. **the domain** — a yearly price at a registrar. Small, and the one line no
   plan of any host removes, which is exactly why it drops out of a plan and
   then blocks the deploy halfway (step 3);
3. **the mail service** (Brevo or Postmark) for the app's sign-in volume;
4. **object storage**, if the app takes files (step 6b) — priced by what is
   stored and sent out.

Two or three sentences are enough:

> "Running this will cost you roughly X a month at <host> — about this much for
> the app and this much for the database — plus about Y a year for the domain
> and Z for the mail service. That holds for the test run too: there is no free
> option I would put even a test on, and without a domain the sign-in cannot
> work at all. I can explain why if you want."

🚨 **Never tell the user a test go-live is free** — not the host, not the mail
service, not the storage, and not "we can skip the domain for the test". Every
one of those sentences has been said, and the last one cost a tester three
accounts and a day.

One thing you may say without looking, because it is about shape and not about
numbers:

- **A free tier is not a saving here.** A free app server falls asleep — with it
  the scheduled jobs that delete buyer data — and a free database expires. Both
  surface weeks later and look like a bug in their app; one of them deletes
  their customers.

**Never present a free tier as the starting point**, and never let the cost
arrive as a surprise on a credit card statement. It is their money and their
decision, so if they want the free tier after hearing the risk, do it and say
once what to watch for.

## 3. The domain, the mail service, then the host

**Two things come before the host, in this order.** The order that feels
natural — host, deploy, then mail, then a domain "later" — asks the domain
question with three accounts created and the app refusing to start.

1. **The domain.** Does the user own one for this app? If not, it is bought now
   — not for the app's address, for the sign-in mails' **sender**: STAGING and
   PROD refuse to start unless the From lives on the app's domain
   ([`docs/auth-setup.md`](../../../docs/auth-setup.md) → the sender rule).
   Nobody can send as the host's own `…onrender.com`, and a public mailbox
   address as the sender is refused by Postmark at sign-up, warned against by
   Brevo, and filed as spam. STAGING then runs on `test.<their-domain>`.
2. **The mail service.** Without an opinion from the user, **Brevo**: an HTTPS
   API, so no host can block it the way several block SMTP on their cheaper
   plans, and EU-hosted. Postmark works the same way and is US-hosted (a
   third-country transfer). SMTP only where the host's plan lets it out — look
   it up before choosing it.

Then **one** question, with the recommendation in it:

> "Do you already pay for a server or hosting service you want to use? If not,
> I would put it on **Render**: one setup in the browser creates the app and its
> database together, in Frankfurt, and the database is backed up automatically."

| If they say | Take | Because |
|---|---|---|
| no / no idea | **Render** | `render.yaml` does app, database, migration and secrets in one Blueprint; backups are on for every paid database |
| a host they already use | **that host**, if it meets the five needs in `docs/DEPLOY.md` | follow `docs/deploy-runbook.md` part C, and read the host's own documentation for the how — say plainly that this host is not one the template tests |
| Vercel or Netlify | **not these** | the app's scheduled jobs never run there, the deletion of buyer data included (`docs/DEPLOY.md` → *Vercel and Netlify*); offer Render |

Do not run a comparison. They asked for a running app, not a market survey.

## 4. Before the host: what `doctor` says

```
node run.mjs doctor --deploy --json
```

It judges the sender domain, warns when the folder carries a Vercel or Netlify
configuration, and says whether `RENDER_API_KEY` is in `.env`. Render needs no
CLI — it deploys from the connected GitHub repository, and that is not something
you failed to find.

## 5. Keys and tokens — and where they never go

**`RENDER_API_KEY`** is created by the user at Render (*Account Settings → API
keys*; permissions: services read, environment variables write, deploys run)
and put into `.env` **by them**. It is used once, by `ds24-ipn-secrets --host
render` in `go-live`. On another host the equivalent is whatever its own CLI
or API asks for — read its documentation at the time, do not recite it.

Three rules about every hosting key or token:

- **Never into the repo, never into a file you commit, never into the chat.**
  It is not one app's secret, it is the account.
- **Only as long as it is needed** — and revoked at the host the moment it has
  been somewhere it should not be (a chat, a screenshot, a commit). A revoked
  key costs two minutes; a leaked one costs the account.
- **Where no browser can open** (`[Machine: no browser here]`), a host's
  browser login waits for a window that never appears; its token path is the
  honest way then ([`docs/machine.md`](../../../docs/machine.md)).

## 6. Mail first — it is what breaks the first deploy

**In production this app does not start without a mail transport.**
`lib/env-guard.ts` checks it at startup and aborts, on purpose: the development
login does not exist outside DEV, so without mail nobody could ever sign in —
including the operator.

So before the deploy: `node run.mjs mail-setup` (Brevo, Postmark or SMTP —
the service step 3 settled; `docs/auth-setup.md` for the detail), and the
resulting values go to the host with everything else. If the user has no domain
of their own yet, step 3 was skipped: go back — there is no honest sender
without one.

🚨 **`mail-setup`'s test mail proves the credentials from THIS machine, never the
host's network.** A home connection lets port 587 out where a host may not;
measured 2026-09-16, a test mail arrived while the deployed app timed out on
every sign-in, on a host that blocks SMTP below its higher plans. For SMTP, `node run.mjs health --url` after the deploy
(step 9) is the check that counts — its `mail` line asks the server.

**The startup refusal covers the sender's domain too**: the From must be an
address on the app's own domain (the one going into `APP_URL`), or
STAGING/PROD abort — a foreign sender is the phishing shape that gets domains
onto Google's Safe Browsing list (`docs/auth-setup.md` → the sender rule;
deliberate exception: `EMAIL_FROM_FOREIGN_DOMAIN`). `node run.mjs doctor
--deploy` previews the verdict from this machine, so set the host's mail
variables to an address on the live domain now, not after the first aborted
boot.

## 6b. A bucket for files — the second thing that stops the app booting

**In production this app does not start on a local disk either.** Same shape as
mail, same file (`lib/env-guard.ts`), and a different reason worth
understanding rather than repeating:

> A local disk works perfectly on one machine. That is the problem. The next
> deploy replaces the machine and takes every uploaded file with it, and the
> moment there are two instances an upload lands on one disk while the next
> request is answered by the other — so a customer's picture is there about
> half the time. None of that appears while anybody is testing, because testing
> happens on one machine. It appears **after** the app is successful.

Because that failure is invisible until it is expensive, the app refuses rather
than warns.

**Book object storage with the database, not after it.** The app signs its own
requests, so there is no SDK and no provider lock — but "S3-compatible" is only
true of the features it uses. **Seven providers are carried:** Amazon S3,
DigitalOcean Spaces, Cloudflare R2, Backblaze B2, Hetzner Object Storage, MinIO
and Wasabi.

🚨 **Google Cloud Storage is NOT one of them — say so before the user books it.**
It is the provider somebody is most likely to already have, and it has an
S3-compatible API that does not fit this driver: a different presign algorithm
value, `x-goog-*` rather than `x-amz-*` copy headers, and undocumented
`response-content-*` overrides. That is a second signer rather than a setting,
and the two headers are the course-video upload and the copy behind it. The three
mismatches and the one measurement that would overturn the answer are in
`docs/visuals.md` → *Google Cloud Storage is NOT carried*. If the user already
has a GCS bucket, the honest answer is "book one of the seven"; do not spend the
session trying to make it sign.

On Render, the nearest are **Cloudflare R2** (no egress fees) or Amazon S3 in
the same region as the app.

Then five variables go to the host with the rest:
`MEDIA_DRIVER=s3`, `MEDIA_S3_ENDPOINT`, `MEDIA_S3_BUCKET`,
`MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY`.

**And the same values go into the local `.env` once more, under the `_PROD`
suffix** (`MEDIA_S3_ENDPOINT_PROD`, `MEDIA_S3_BUCKET_PROD`, … — see
`.env.example`): reference copies, the same contract as
`DIGISTORE_IPN_PASSPHRASE_PROD`. They are what lets a locally-run
`content-media-sync --env prod` or `kb-media-sync --env prod` fill the
production bucket at go-live without ever editing the plain `MEDIA_*` values —
which keep meaning THIS machine.

Ask for the credentials **scoped to that one bucket**, not an account-wide key.
Every provider above can do it, and the difference matters the day the key
leaks: one bucket, or everything the user has there.

🚨 **And `MEDIA_S3_REGION` is a sixth variable on most of them, not an optional
extra.** It defaults to `auto`, which is exactly what Cloudflare R2 documents and
what MinIO ignores — and **Amazon S3, Backblaze B2 and Wasabi validate the string
and answer 403 without it.** Left unset against one of those, everything looks
fine: the app starts, the deploy succeeds, and the failure arrives on the first
upload a real customer makes, after they picked the file and waited for it to
travel. Set it whenever the provider documents one, and read it off the bucket's
own panel rather than guessing (`fra1`, `eu-central-1`, `eu-central-003`).
`docs/DEPLOY.md` lists it as required for everything except R2.

One that really is optional: `MEDIA_S3_PUBLIC_BASE_URL` — a CDN or a custom
domain on the bucket, which makes product images reach visitors without touching
the app at all.

**Prove it before the deploy, not after:** `node run.mjs media-check` writes a
throwaway object, reads it back, compares the bytes and deletes it. Credentials
that look right and a bucket that does not exist are indistinguishable until
something tries. Reference: [`docs/visuals.md`](../../../docs/visuals.md).

⚠️ **There is one exemption, and it is the reason this is a step here rather
than something the boot guard settles.** An app whose `config/media.json` says
`"enabled": false` accepts no files at all, and `mediaProblem()`
(`lib/env-guard.ts`) lets it start with no bucket — requiring one before such an
app could deploy would be a bill for nothing. The cost of that exemption:
**switching media ON later without a bucket is a state nothing refuses at
startup**, which is why `media-check` and `go-live` say so loudly instead
([`references/preflight.md`](../go-live/references/preflight.md) § 5). So: does
this app take files (`enabled`, and whether anything calls `acceptUpload()`)? If
yes, book the bucket now and prove it — the boot guard will hold you to it. If
no, it may deploy without one, and the day somebody turns media on is the day
this step comes back.

## 7. Deploy

**On Render:** the user creates the Blueprint (*New → Blueprint*, this
repository). `render.yaml` sets up the web service and its Postgres in
Frankfurt, wires `DATABASE_URL`, sets the migration as the pre-deploy command
and generates `AUTH_SECRET`, `CRON_SECRET` and `DIAGNOSTICS_SECRET`; Render then
asks once for every value marked `sync: false` — give them the list from
`docs/deploy-runbook.md` part B. **On another host:** part C of that file, row
by row, from the `docs/hosting.md` that
[`references/other-host.md`](references/other-host.md) had you write first.

Whatever the host, five things have to be true when you are finished, and it is
worth checking them as five separate questions:

1. **The app builds and runs** — `npm ci && npm run build`, then `npm run start`.
2. **A managed Postgres is attached** and `DATABASE_URL` comes from the host's
   own binding, not from a string you pasted. A pasted one is a string that
   goes stale the day the database is rotated.
3. **Every required environment variable is set** — the table in `docs/DEPLOY.md`.
   Go through it as a list; missing one produces an app that starts and then
   fails at the one thing the user tests first. Mail, the media bucket and
   `APP_URL` are the three that stop it starting at all (steps 6 and 6b, and
   point 5 below).
4. **The migration runs before the new version takes traffic** — the host's
   pre-deploy hook running `npm run db:migrate` (Render: `preDeployCommand` in
   `render.yaml`; a container from `Dockerfile.selfhost` does it on start).
   Not "I will run it by hand after each deploy": that is the step that gets
   skipped, and it is skipped on the deploy that needed it.
5. **`APP_URL` is the address the app is actually reachable at** — the user's
   own domain, or `test.<their-domain>` for STAGING, put on at the host as a
   CNAME; never the host's own `…onrender.com`, whose name no sender can
   match. https, no trailing slash — and STAGING/PROD **do not start without it**
   (`lib/env-guard.ts`). 🚨 It is not cosmetic: everything the app MAILS OUT
   takes its origin from it, the sign-in link above all (`AUTH_URL` is derived
   from it at startup, `lib/auth/auth-url.mjs`). `AUTH_TRUST_HOST=true` says
   only which `Host` values are ACCEPTED, and behind a PaaS router that is
   `localhost:8080` — which is how a live app once mailed
   `https://localhost:8080/api/auth/callback/email?…` to every buyer with every
   gate green. Do not set `AUTH_URL` or `NEXTAUTH_URL` at the host at all: one
   naming a different origin than `APP_URL` refuses the start rather than being
   picked between.

## 8. The operator account — before anyone else signs in

A fresh production database is empty, and the "first account becomes owner" rule
is DEV-only on purpose. So the first person to sign in on a live app is whoever
gets there first, and that may be a customer.

Create it yourself — in the host's shell (Render: the service's *Shell* tab),
or from here with the production connection string for this one command
(Render: the database's *External Database URL*; it answers only addresses
listed under *Networking*, so add yours for this and remove it afterwards):

```
node run.mjs user-create --email <the user's address> --role owner --apply
```

Then have them sign in once — through the real mail. If no mail arrives, run
step 9's `node run.mjs health --url` and read its `mail` line before looking
anywhere else: on a host that blocks SMTP the sign-in simply waits.

## 9. Prove it

```
https://YOUR-DOMAIN/api/healthz     → {"status":"ok"}
https://YOUR-DOMAIN/api/readyz      → {"status":"ready"}   (this one asks the
                                      database, and answers 503
                                      {"status":"not-ready"} when it cannot)
DATABASE_URL="postgres://…" node run.mjs smoke-account --apply    # once
node run.mjs smoke --url https://YOUR-DOMAIN
node run.mjs health --url https://YOUR-DOMAIN                    # read the `mail` line
```

**Read `health`'s `mail` line even when everything else is green.** It is the
one probe that asks whether the sign-in mail can leave the server; a HIGH there
means nobody will be able to sign in, while every page still answers 200.

🚨 **`/api/healthz` and `/api/readyz` are also what an uptime checker gets pointed
at later, and the obvious way to configure one is wrong.** Bind such a check to the **status code**,
and where a body match is offered as well, match `"status":"ready"` **with its
quotes and its colon** — never the bare word `ready`, which is a substring of
`not-ready` and therefore matches the failure body too, for ever and in silence.
Say which way round the rule points, too: the alarm fires when `"status":"ready"`
is **ABSENT**, and the providers name that polarity opposite ways (UptimeRobot's
`keyword_type` wants *not exists*; Better Stack's plain `keyword` type is already
right and its `keyword_absence` is the inverse). Setting it up is
`setup-monitoring` step 4, not this skill — copy nothing from memory.

`smoke-account` runs against the production `DATABASE_URL` exactly like
`user-create` in step 8 — it provisions the member account smoke signs in as
on the live app (the development login does not exist there) and writes its
random password into the local `.env`. Without it, smoke can only watch the
protected pages redirect — and it will say so; **read the sign-in line** of
its output, "NOT checked" is not a pass.

No 5xx. Production runs into errors that never appeared locally — a missing
variable, a migration that did not run — and this is where they surface. A
remote run does not read the server log and never renders owner-only pages
(the output says both) — the local `node run.mjs smoke` remains the fuller
half.

🚨 **And no line saying a route *"redirects to `http://localhost:…`, which only
this server can reach"*.** That one is a correct status code on a correct path,
handing a customer an address that exists only inside the container — the shape
this script used to print and tick. It means `APP_URL` at the host is wrong,
never `AUTH_TRUST_HOST`.

Then read the host's log once with your own eyes (Render: the service's *Logs*). `✓ Environment: PRODUCTION` in it means the environment check passed;
its absence means the app is not the one answering.

## 10. Hand back

The app is online. What makes it *sell* is the next thing, and it belongs to
**`go-live`**: `node run.mjs ds24-sync --env prod` (with `APP_URL_PROD` set)
to create the LIVE product set and point its IPN at the real domain — the
`[DEV]` products the user tested with stay local — then product approval, the
IPN secrets put at the host (`node run.mjs ds24-ipn-secrets --env prod`, on
Render with `--host render --apply`, elsewhere `--set-command` or `--to-file`;
it also proves the live app accepts them), and a test purchase played through end to end.
Say that in one sentence and start it.

## The rules

1. **Say the price before they book.** Once, in a sentence, without drama.
2. **Never a free tier without naming what it costs them** — a sleeping app and
   an expiring database, both discovered late.
3. **Render unless the user already has a host** — and then that host
   RESEARCHED before anything is booked, by
   [`references/other-host.md`](references/other-host.md): the five needs with
   sources, the account and the price, every runbook row on that host, written
   into `docs/hosting.md` — said plainly to be one the template does not test.
4. **A hosting token never touches the repo or the chat**; `RENDER_API_KEY`
   goes into `.env` by the user's own hand.
5. **The migration belongs in the deploy**, not in your good intentions.
6. **Verify before you report.** healthz, readyz, smoke, `health --url` with its
   `mail` line, and a look at the log.
   "It deployed" is not the same sentence as "it works".
7. **Secrets go to the host, and stay there.** They are not in the commit that
   sets everything else up.
8. **The domain comes before the host, the mail service before the deploy.** A
   test go-live without a domain has no sender, and a mail service chosen before
   the host may be the one the host blocks.
