<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Deployment — putting the app on a server

This is the reference. **The list of every task a deploy owes, in order, on any
host — with the command and the exit condition of each — is
[`deploy-runbook.md`](deploy-runbook.md).** The guided way through it is the
skills **`setup-hosting`** and **`go-live`** (`node run.mjs`-driven, they do the
work and hand the user the few things only they can do). Read this file when you
want to know *why* a step is there.

## What this app needs from a host

Five things, and they are what rules most hosts in or out:

1. **Node ≥ 20 and a process that keeps running.** The app schedules its own
   jobs while it is up (`docs/cron.md`) and holds a database pool. A platform
   that freezes the process between requests breaks both — see the warning about
   free tiers below.
2. **A Postgres it can reach**, with a connection string. Managed is the point
   here: nobody building their first SaaS should also be running a database.
3. **A domain of its own, with https — already for the first test go-live.**
   Not a nicety, for two reasons. Digistore24 refuses to store any other kind of
   URL, so without one there is no IPN and no purchase reaches the app. And the
   sign-in mails need a sender on the app's own domain (`docs/auth-setup.md` →
   the sender rule): nobody can send as the host's own `…onrender.com`, and no mail service
   takes a public mailbox address as a sender. Without a domain there is no
   sign-in in STAGING either.
4. **A way for the sign-in mail to leave the server.** An HTTPS mail API works
   on every host; SMTP works only where the host lets it out, and several do
   not on their cheaper plans (the host table below).
5. **Somewhere to put secrets** that is not the repository.

Two things it does **not** need, and it is worth knowing before somebody sets
out to build them: **no Docker** (the hosts below build it themselves — the
`Dockerfile.selfhost` that ships is a building block for a host that runs containers,
*The host*, below) and **no
special production build**. `npm run build` and `npm run start` are the whole
contract. `output: "standalone"` is available in `next.config.ts` and switched
off deliberately — it only pays for itself when you build your own image.

If you do switch it on, the content machinery travels with it: `next.config.ts`
traces `config/modules.json`, the module manifests, `scripts/content/` and the
whole `content/` tree for `/api/setup`, so `node run.mjs content-check` keeps
answering from inside the image instead of reporting *"I could not look"*. An
installed module's own applier directory comes from its manifest, so a module
you add later needs nothing here. The handbook has the same protection
([`ai-chat.md`](ai-chat.md)). What is **not** copied is what a standalone build
never copies — `.next/static` and `public/` go into the image beside
`server.js` by hand, as the Next docs describe.

**`npm run db:migrate` runs in production.** It uses the migrator from
`drizzle-orm`, a runtime dependency, so it still works in an image that dropped
its devDependencies — which every one of these hosts does. (It used to be
`drizzle-kit migrate`, and that one is gone from the image by the time you need
it.)

## The host — Render, and what any other host owes

**This guide names one host: [Render](https://render.com).** It is the one the
template ships a configuration for (`render.yaml`), and the one whose database
is backed up without anybody having to remember it: every paid Render Postgres
can be restored to any moment of the last days (3 on a Hobby workspace, 7 on
Pro — Render's own backup documentation; look it up again, it changes). The
Blueprint creates the app and its database in one go, in Frankfurt, wires the
connection string, runs the migration before every new version and generates
the app's three secrets. What it cannot do is the part only the user can: the
account, the domain, the mail service, and the clicks in the dashboard.

**Every other host works too, and gets no section here on purpose.** What a
host has to offer is the list under *What this app needs from a host* above;
what a deploy has to do, in order, with the command for each step and how to
know it is done, is [`deploy-runbook.md`](deploy-runbook.md) — written so that an
agent can carry it out on whichever host the user already has. The image in
`Dockerfile.selfhost` is a building block for a host that runs containers; we
have not tested it on any host, and a deploy built on it is the operator's to
verify (`node run.mjs health --url …`).

Render also hands out an https address of its own (`…onrender.com`) — good for
seeing that the deploy answers, and not an address the app can live on: the
sign-in mails need a sender on the app's own domain, so `APP_URL` is a domain of
the user's from the first STAGING deploy on.

### What it costs — look it up, never quote it from memory

**There are deliberately no prices in this repository.** They change, a stale
number in a document is worse than no number (somebody budgets on it), and the
one thing that must be right is the figure the user hears *before* they book
anything.

So: **read the host's own pricing page at the time**, and give one rough monthly
estimate for what this app actually needs — **one small always-on instance plus
one small Postgres**. Both parts, not just the app; the database is regularly the
larger half.

**And two more lines belong in the same sentence, because neither is optional:**

- **The domain.** A yearly cost, the one no plan of any host removes, and the
  one that gets forgotten because it is small — until the first STAGING deploy
  refuses to start over a sender it cannot have. Look up what the user's
  registrar charges for the name they want.
- **The mail service** — Brevo or Postmark (`docs/auth-setup.md`). Look up the
  plan that covers the app's sign-in volume; do not promise that it costs
  nothing.

One thing about the shape of it is stable enough to say without looking:
**nothing here is free**, and the free tiers that exist are not a saving (next
section).

**The order that works: domain → mail service → host → deploy.** The domain
first, because the sender has to live on it; the mail service second, because
the host decides whether SMTP is even possible; the host third. The order that
does not work is the tempting one — host, deploy, then mail, then a domain
"later" — because it discovers the domain question with three accounts already
created and the app on a server, refusing to start.

**Which one?** Render, unless the user already pays for a host that meets the
list at the top of this page — then that one, by [`deploy-runbook.md`](deploy-runbook.md).

### The free tiers, and why this app should not be on one

Two of them will happily hand you something free, and both fail in a way that
looks like a bug in your app three weeks later:

- **A web service that spins down when idle.** Render's free plan stops the
  process after **15 minutes** without traffic, and waking it up takes about a
  minute. With the process stop the scheduled jobs — the ones that delete buyer
  data after 60 days (`docs/cron.md`) — and a Digistore24 IPN that runs into a
  minute of cold start is a purchase that unlocked nothing.
- **A database that expires.** Render's free Postgres expires **30 days after
  creation**, with a 14-day grace period to upgrade it; after that Render
  deletes it *and all of its data*. That is customers, orders and grants, gone
  on a date nobody wrote down.

Say this once, plainly, and let the user decide. It is their money and their
risk — but nobody should discover either of these from a support mail.

### Vercel and Netlify — not a host for this app

They run an app as functions that start per request and stop afterwards. The
pages answer, and that is exactly what makes it treacherous: **nothing here runs
between requests.** The scheduler that deletes the IPN log's buyer data after 60
days (`docs/cron.md`), the operations watchdog that mails you when payments stop
arriving and the course digests all live in a process that keeps running — on
these platforms there is none, and nothing says so.
`node run.mjs doctor --deploy` warns when it finds a `vercel.json`, a `netlify.toml` or their
folders. If you must, the timing can come from outside (*If you would rather
your platform did the timing*, below) — but that is one more thing to keep
alive, for a problem the five hosts in this document do not have.

## What has to be in the environment

Everything below is set **at the host**, never in the repository. The values are
the ones from `.env.example`; `.env` itself is never deployed.

**Required — the app refuses to start without them** (`lib/env-guard.ts` checks
this at startup and aborts, deliberately, rather than running an app nobody can
sign in to):

| Variable | Value |
|---|---|
| `DATABASE_URL` | from the host's Postgres — usually injected for you |
| `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `AUTH_TRUST_HOST` | `true` — every host runs the app behind a proxy |
| `APP_URL` | the live domain, `https://…`, no trailing slash. **This is where the sign-in link points** — `AUTH_TRUST_HOST` only says which `Host` values are accepted, and behind a router that is `localhost:8080`. `AUTH_URL` is derived from this and must not be set to anything else (`docs/auth-setup.md`) |
| `APP_ENV` | `production` (or `staging`) |

**Strongly recommended — the brakes are only as good as this** (see *Who the
caller is* below):

| Variable | Value |
|---|---|
| `TRUSTED_CLIENT_IP_HEADER` | the header your host sets and a client cannot forge — on Render `true-client-ip`. Set this where it exists and nothing else is needed |
| `TRUSTED_PROXY_HOPS` | the fallback when there is no such header: how many entries at the RIGHT end of `x-forwarded-for` your infrastructure added. Default `1` |

| **mail — one of the three** | `BREVO_API_KEY` + `BREVO_SENDER`, **or** `POSTMARK_SERVER_TOKEN` + `POSTMARK_SENDER`, **or** `SMTP_HOST` + `SMTP_USER` + `SMTP_PASSWORD` (+ `SMTP_FROM`) — SMTP only where the host lets it out |
| `EMAIL_FROM` | the sender address (fallback when no `BREVO_SENDER`/`POSTMARK_SENDER`/`SMTP_FROM`) — **must live on the app's own domain** (boot-enforced; `docs/auth-setup.md` → the sender rule; deliberate exception: `EMAIL_FROM_FOREIGN_DOMAIN`) |
| `MEDIA_DRIVER` | `s3` — see below. Anything else and the app refuses to start |
| `MEDIA_S3_ENDPOINT` | your bucket provider's endpoint |
| `MEDIA_S3_BUCKET` | the bucket's name |
| `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` | its credentials |
| `MEDIA_S3_REGION` | **required on everything except Cloudflare R2** — see the note below |

> **Mail is not optional in production, and this is the mistake that costs the
> first deploy.** In DEV you can sign in without it (the development login); in
> STAGING and PROD that route does not exist, because it is an auth bypass. So an
> app deployed without a mail transport starts, checks, and stops with
> `✗ Startup aborted`. Set it up *before* the first deploy —
> `node run.mjs mail-setup` walks through it locally, `docs/auth-setup.md` has
> the detail.
>
> **And SMTP is the wrong choice on a host that blocks it.** Several hosts do on
> their cheaper plans. There the app does NOT abort — it starts, logs
> `[mail] SMTP … is not reachable from this server` once, and every sign-in
> after that fails with `Connection timeout`. `mail-setup`'s test mail cannot
> see this, because it leaves from your own machine;
> `node run.mjs health --url` can, because it asks the server. Take Brevo or
> Postmark there — both are HTTPS APIs, which no host blocks that way.
>
> **Where the mail provider sits is a data protection question too.** Brevo is
> EU-hosted (Paris). Postmark is US-hosted, which makes every sign-in mail a
> third-country transfer for an EU operator (`docs/data-protection.md`,
> `docs/compliance.md`).

> **Files go in a bucket, and this is the mistake that costs the first
> redeploy.** In DEV uploads land on your own disk and everything works. On a
> host that is not storage: the next deploy replaces the machine and every file
> with it, and a second instance has its own disk — so an upload lands on one,
> the next request is answered by the other, and a customer's picture is there
> about half the time. Because none of that shows up while you are testing on
> one machine, the app **refuses to start** rather than warning.
>
> **Seven providers are carried and one big one is not.** Amazon S3,
> DigitalOcean Spaces, Cloudflare R2, Backblaze B2, Hetzner Object Storage,
> MinIO and Wasabi. **Google Cloud Storage does not work** — the app signs its
> own requests and GCS wants a different algorithm value and `x-goog-*` copy
> headers, which is a second signer rather than a setting. The reasoning, the
> three exact mismatches and the one measurement that would overturn the answer
> are in `docs/visuals.md` → *Seven providers*. The per-host instructions below
> say which of the seven is closest to hand.
> `node run.mjs media-check` writes, reads, copies and deletes a test object to
> prove whichever you picked.
>
> 🚨 **`MEDIA_S3_REGION` is required on everything except R2.** It defaults to
> `auto`, which is what Cloudflare R2 documents and what MinIO ignores — and
> **AWS S3, Backblaze B2 and Wasabi validate it and answer 403 without it.** Left
> unset against one of those, the app starts, every check passes, and the first
> upload fails after your customer has waited for their file to travel. The app
> deliberately does not refuse to start over it: it cannot tell which provider an
> endpoint belongs to, so the guard would have to guess and a wrong guess would
> refuse a working R2 setup. `node run.mjs media-check` says it in words instead.
>
> `MEDIA_S3_PUBLIC_BASE_URL` is genuinely optional — set it to a CDN or a custom
> domain on the bucket and public images reach visitors without touching your
> app at all.

**Required as soon as the app sells anything** — written into the local `.env`
by `node run.mjs ds24-connect` and `node run.mjs ds24-sync --env prod` (there
as `…_PROD` reference copies), and copied from there to the host under the
**unsuffixed** names:

`DIGISTORE_API_KEY` · `DIGISTORE_IPN_PASSPHRASE` · `DIGISTORE_IPN_DOMAIN_ID`

**Optional, by what the app does:**

| Variable | When |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | sign-in with Google (`docs/auth-setup.md`) |
| one of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` | the assistant or any other AI task (`docs/ai-providers.md`) |
| `CRON_SECRET` | to check from your machine whether the scheduled jobs are running (`node run.mjs cron --list --url …`, below), and if the host does the timing instead of the app. Without it that endpoint refuses to run at all |
| `DIAGNOSTICS_SECRET` | to read this app's own error window from your machine with `node run.mjs errors --url …` (below). Without it that endpoint answers 404 like a route that was never built |
| `APP_TIME_ZONE` | the zone dates are rendered in (default `Europe/Berlin`) |
| `DB_POOL_MAX` | lower than 10 on a small database — if the log says `too many clients`, set `5` |
| `NEXT_PUBLIC_APP_NAME` | the app's name in the interface |
| `MEDIA_S3_PUBLIC_BASE_URL` | where a browser reads public files — a CDN or a custom domain on the bucket (`docs/visuals.md`) |

> **`NEXT_PUBLIC_…` is baked in at build time, not read at run time.** Setting it
> after the build changes nothing and looks like the host ignoring your variable.
> Set it before the build, then redeploy.

## Who the caller is — and why the header lied to us

Every brake in this app (failed sign-ins per origin, address lookups, the setup
door's failure meter, the IPN's pre-auth log) counts against the caller's
address, and the only thing that can tell the app who that is behind a proxy is
a header. `lib/setup/rules.ts` → `clientAddress()` is the one place that reads
one.

🚨 **The tree used to say "the app runs behind a proxy that OVERWRITES
`x-forwarded-for` (the big platforms all do)" and read the LEFTMOST entry on
that basis. Nobody had measured it, and it is false.** Checked against the
vendors' own words on 2026-09-10 (finding M-5): the leftmost entry is exactly
the part a caller writes for themselves, so the meters could be handed a fresh
bucket per request. The reading now counts from the RIGHT, and two variables say
how far.

| Host | What arrives | Set this |
|---|---|---|
| **nginx, Caddy, Traefik or any single reverse proxy of your own** | **appends the client only** — the usual `proxy_add_x_forwarded_for` shape: a request sent with `X-Forwarded-For: 1.2.3.4` arrives as `1.2.3.4, <real client>`. Nothing of the proxy itself is in the chain, so the real client is the RIGHTMOST entry | `TRUSTED_PROXY_HOPS=0` — the default of 1 is written for platforms that append their own address as well, and behind a plain proxy it would read the forged entry |
| **any other host** | unknown until measured — platforms append, strip or use a header of their own, and their staff answers have contradicted each other | **Measure it yourself, once, after the first deploy** (below). Until you have, `TRUSTED_PROXY_HOPS=1` is the default and the brakes are approximate |
| **Render** | **appends**, with Cloudflare in front of Render's load balancer (Cloudflare documents appending). A real chain looked like `<client>, <cloudflare>, <render lb>`. Cloudflare's own header carries the client and cannot be forged through their edge | `TRUSTED_CLIENT_IP_HEADER=true-client-ip` — or, without it, `TRUSTED_PROXY_HOPS=2`. ⚠️ Render's own documented snippet (`trust proxy 1` plus `split(',')[0]`) is wrong in both halves |

**How to measure it yourself — five minutes, and it beats any table.** Against
your own deployed app:

```bash
curl -sS -H "X-Forwarded-For: 1.2.3.4" https://your-app.example/api/diagnostics/health \
  -H "Authorization: Bearer $DIAGNOSTICS_SECRET" -D - -o /dev/null
```

then look at what the app received. If `1.2.3.4` is still in the chain, the host
**appends** and everything to the left of the infrastructure's own entries is
forged. Count the entries your host added on the right — that number is
`TRUSTED_PROXY_HOPS`. If the host offers a header of its own, prefer it and set
`TRUSTED_CLIENT_IP_HEADER` instead: no counting, and nothing to get wrong when
the host adds a hop.

⚠️ **What this is and is not.** These meters withhold; they never grant. A
forgeable key makes a brake useless, it does not make it a way in — which is why
this was a MEDIUM and not worse. And with no forwarded header at all, every
caller shares one bucket named `unknown`: right on a laptop, a self-DoS behind a
proxy that sets nothing, and the reason to set one of the two variables.

## Migrations — the step to get right once

The rule: **the schema is migrated before the new version serves a request.**
Every host below has a hook for exactly that, and using it is the difference
between a deploy and an outage — a new version querying a column its migration
has not created yet answers 500 to everybody.

The command is always the same:

```
npm run db:migrate
```

It is idempotent (it applies what has not run yet and nothing else), it is safe
to run twice, and it is safe to run while the old version is still serving —
provided the migration itself is written that way. `docs/database.md` has the
two rules for that: new columns nullable or with a default, and a removal only
after the version that stopped using them is live.

**After the very first deploy, two things are still missing — and neither
arrives by itself.** The migration creates every TABLE; it fills none of them.
A fresh production database is empty, and so is a fresh production bucket.

**First, the operator account.** The first person to sign in becomes a
customer — **not** an operator. So create the account yourself, before you
announce the app:

```
node run.mjs user-create --email you@example.com --role owner --apply
```

against the production `DATABASE_URL`. (The "first account becomes owner" rule
is DEV-only, on purpose: a fresh production database is empty in exactly the
same way, and there the first person through the door is a stranger.)

**Second, your content.** Rows written into the local database and files put
into the local media store stayed on your machine — a course built and tested
locally goes live EMPTY unless its content is applied to production, and every
local gate stays green while it does. If this app ships content
(`content/media-manifest.json`, `scripts/content/appliers/`), the go-live step
is:

```
node run.mjs content-media-sync --env prod --apply    # staged media → prod bucket
node run.mjs content-apply --env prod                 # rows + shipped media
node run.mjs content-check --env prod                 # green = prod holds it
```

with the production `DATABASE_URL` set the same way as for `user-create`. The
whole story — what travels with a deploy and what never does — is
[`docs/content.md`](content.md); the guided version is the `go-live` skill.

---

## Render — the steps

**What the user books:** a Render account, a **Starter** web service (not Free —
see above) and a **paid Postgres** (the free one expires after a month).

**How the agent gets in:** it largely does not, and that is the honest answer.
Render is set up in the dashboard; the user clicks. There is an API and a CLI,
but the first-time setup is a browser flow (authorising GitHub, picking plans),
so plan for guiding rather than doing.

**The short way: the Blueprint.** The app ships a `render.yaml` that creates
the web service AND its Postgres in Frankfurt, wires `DATABASE_URL` to the
database's internal address, sets the migration as the pre-deploy command and
generates `AUTH_SECRET`, `CRON_SECRET` and `DIAGNOSTICS_SECRET`. In the
dashboard: *New → Blueprint*, connect the repository, rename `my-app` if you
like, and Render asks once for every value marked `sync: false` — `APP_URL`,
mail, bucket, Digistore24. Both plans in it are paid on purpose (*The free
tiers*, above); look the prices up before you click *Deploy Blueprint*. The
file was checked against Render's own JSON schema on 2026-12-19 and has not yet
been run against Render itself — the click path below is the one that has.
Its database takes **no connection from outside** (`ipAllowList: []`). A command
run from your own machine against it needs your IP address on that list first:
the database's page → *Networking*; take it off again afterwards.

**The deploy, by hand:**

1. *New → Web Service* → connect the repo.
   - Build command: `npm ci && npm run build`
   - Start command: `npm run start`
2. *New → Postgres*, then copy its **Internal Database URL** into the web
   service as `DATABASE_URL`. Internal, not external: same data centre, no
   public hop, and no SSL to configure. Then close the external address: a new
   Render database accepts connections from everywhere, so remove `0.0.0.0/0`
   under its *Networking* settings. The app does not use that address.
3. Environment: everything from the table above, under *Environment*.
4. **Pre-Deploy Command:** `npm run db:migrate`. It exists on paid instance
   types only — one more reason Free is not a saving here. On a plan without it,
   run the migration in the shell after each deploy that carries a schema change,
   and know that this is the manual step you will eventually skip.
5. Domain: `…onrender.com` answers straight away; the app's own domain goes on
   under *Settings → Custom Domain*, and that one goes into `APP_URL`.

## Connecting Digistore24

1. `node run.mjs ds24-connect` in the terminal. The browser opens, the user
   confirms at Digistore24 — the API key lands in the local `.env`
   (`DIGISTORE_API_KEY`). There is deliberately **no** UI for entering keys.
2. Once the app is deployed and answers, sync the **prod product set**: set
   `APP_URL_PROD=https://YOUR-DOMAIN` in the local `.env` and run
   `node run.mjs ds24-sync --env prod`. It creates the live products (their
   own set — your local `[DEV]` products stay untouched) **and** registers the
   prod IPN connection via API (the URL is always
   `https://YOUR-DOMAIN/api/ipn`, signature SHA512). `APP_URL` itself stays
   local — changing it kills the development login. The generated passphrase
   and the stable domain id are written into the `.env` as
   `DIGISTORE_IPN_PASSPHRASE_PROD` / `DIGISTORE_IPN_DOMAIN_ID_PROD`
   (reference copies). Nothing has to be entered by hand in the Digistore24
   interface. (Running the sync **on** the host works too — there `APP_ENV` is
   `production`, so a plain `node run.mjs ds24-sync` targets prod and writes
   the unsuffixed keys.)
3. Put the values into the host's secrets — **unsuffixed**, that is what the
   app reads: `DIGISTORE_API_KEY`, `DIGISTORE_IPN_PASSPHRASE` (= the `_PROD`
   value), `DIGISTORE_IPN_DOMAIN_ID` (= the `_PROD` value) — and the app has to
   be redeployed before it reads them. **One command does it, on any host, and
   checks it:** `node run.mjs ds24-ipn-secrets --env prod` shows the target and
   the keys — never a value. Then one of three ways:
   - **Render:** `--host render --apply` (`RENDER_API_KEY` in `.env`; `--service
     <name>` when the workspace has more than one web service) sets each key,
     starts the deploy Render needs to read them, and waits for it.
   - **Any host with a CLI:** `--apply --set-command "<its command> {key}={value}"`
     runs that command once per key, without a shell, and prints no value.
   - **Any host with only a dashboard:** `--to-file .dev/host-secrets.env`
     writes the three lines for pasting there — delete the file afterwards.

   Every way ends in the same proof, also on its own as `--check`: a connection
   test signed with the local `_PROD` passphrase, and one of three verdicts —
   accepted, **no passphrase at the host**, or **a different one**. `--url
   https://…` names the live address when `APP_URL_PROD` is not the one.
4. Trigger "test connection" in Digistore24 → the IPN must answer `200`.

## Scheduled cleanup

**There is nothing to set up.** The app schedules its own jobs while it is
running — see [`docs/cron.md`](cron.md). Two ship, both daily:

| Job | What it deletes | Window |
|---|---|---|
| `prune-ai-usage` | AI-usage rows — the cost history | 12 months |
| `prune-ipn-log` | IPN-log rows — raw webhook payloads, i.e. buyer PII | 60 days |

Both windows are one number in `config/cron.json`.

This used to be a manual step: an endpoint, and a line here telling you to point
your host's scheduler at it. It was the most skippable line in this document,
and skipping it left buyer data in the log for ever with nothing to say so.

**Two things to check after the first deploy**, because "it runs by itself" is
worth verifying once rather than assuming for a year:

```bash
node run.mjs cron --list --url https://YOUR-DOMAIN
```

and the `[cron]` lines in the app's log. There is nothing to install on the
host: this reads the same `GET /api/cron?list` from your machine, prints every
job with when it last ran and what it said, and marks the two states that mean
something — an **enabled** job that has never run, and any job with a failed run
behind it — ending on one line saying how many there are.

It needs two values in your local `.env`, and neither is generated for you:

```
APP_URL_PROD=https://YOUR-DOMAIN
CRON_SECRET_PROD=…            # the SAME value you set in the host's secrets
```

The secret is picked by matching the address against `APP_URL_PROD` /
`APP_URL_STAGING`, so it is never sent to a host it was not provisioned for —
a mistyped domain gets a refusal rather than your token. Unreachable, "the host
has a different secret" and "the host has no `CRON_SECRET` at all" are three
different messages; `last run: never` a week in means the scheduler is not
running — most likely the app is being restarted more often than the interval,
or `config/cron.json` has `"enabled": false`. Full reference:
[`cron.md`](cron.md).

### If you would rather your platform did the timing

Some hosts stop a container between requests, and some Operators simply want the
cleanup at 03:00 and not "24 h after last time". Both are handled the same way:

1. `"enabled": false` in `config/cron.json` — the in-app timer stops, the jobs
   stay.
2. Set `CRON_SECRET` in the host's secrets
   (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
3. Have the scheduler call it once a day:

   ```
   POST https://YOUR-DOMAIN/api/cron
   Authorization: Bearer <CRON_SECRET>
   ```

   - **Render, or any platform with scheduled jobs:** a cron job running
     `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" \
     https://YOUR-DOMAIN/api/cron`.
   - **A plain server / crontab:** the same `curl` line — or, with database
     access and no running app, `node run.mjs db-prune-ai` and
     `node run.mjs db-prune-ipn`.

Without `CRON_SECRET` the endpoint refuses to run (503, fail closed), so it can
never be left open as a "delete my data" URL. The in-app scheduler needs no
secret — it is not making a request.

## Proving it works

A deploy that finished is not a deploy that works. In order:

```
node run.mjs health --url https://YOUR-DOMAIN                    # one verdict — see below
DATABASE_URL="postgres://…" node run.mjs smoke-account --apply   # once — see below
node run.mjs smoke --url https://YOUR-DOMAIN
```

`health` is the one command to run first, and the one to run again a week later.
It asks seven things and gives you **one verdict**: is the app answering
(`/api/healthz`), does its database answer (`/api/readyz`), is anything
scheduled failing or stalled, what are its pages hiding behind a 200, does the
media store answer, when did the last payment notification arrive, and can the
sign-in mail leave the server. That last one is the question no test from your
own machine answers: for SMTP the app opens a connection to its mail server
itself — at boot and again when the answer is older than five minutes — and a
host that blocks the port shows up as a HIGH finding naming the server. Each
answers `✓`, a finding, or `⏭ NOT ASKED` **with a reason** — a probe that could
not look never counts as a pass. Three exit codes: **0** nothing found, **1**
something at HIGH or CRITICAL is open, **2** there was no address to ask, which
is *"I could not look"* and never *"it passed"*. `--json` gives an agent the
same facts, and every run leaves `.dev/health-check.json` behind. It needs the
two secrets below (`CRON_SECRET`, `DIAGNOSTICS_SECRET`) for five of its seven
probes — without them those five say so by name instead of passing quietly.

The two public URLs it asks are still yours to point an **uptime checker** at,
and that is what they are for — they need no credential:

```
https://YOUR-DOMAIN/api/healthz      → {"status":"ok"}
https://YOUR-DOMAIN/api/readyz       → {"status":"ready"}   (this one talks to
                                       the database, and answers 503
                                       {"status":"not-ready"} when it cannot)
```

🚨 **Point the checker at the STATUS CODE, and match the body only with the
quotes**: `"status":"ready"`, never the bare word `ready` — it is a substring of
`not-ready`, so a keyword check written on it reports green while the database
is unreachable. And "any response counts as up" is the same bug in another
place, because readiness answers 503 deliberately.

🚨 **And write down which way round the keyword rule points**, because that field
is the same defect a second time. The alarm has to fire when `"status":"ready"`
is **ABSENT** — never when it is present. Providers spell that polarity opposite
ways and neither wording is guessable: UptimeRobot's `keyword_type` takes an
*exists* / *not exists* value and the intent here is *not exists*; Better Stack's
plain `keyword` type means *up while the keyword is present*, which is the one
you want, while its `keyword_absence` type is the inverse and is wrong here. Read
the field's own wording rather than copying a value out of a document — chosen
the wrong way round it is a check that is green exactly while the app is down.
The skill that sets this up, provider by provider, is `setup-monitoring` (step 4).

`smoke-account` gives smoke a way IN on the deployed app: the development
login does not exist there, so it provisions a member account with a random
password (into your local `.env`) that smoke uses through the real password
sign-in. It runs locally against the production `DATABASE_URL` — the same
procedure as `user-create` above. Once is enough; a re-run rotates the
password.

**Know what a remote smoke run covers, and what it cannot:** it renders the
member-visible pages with a real session — that is most of the app, and it is
the pass that catches the query that only breaks with production data. It does
NOT render owner-only pages (a member's redirect there is the correct answer),
and dynamic `[id]` pages are skipped as always. The log check DOES run remotely
once `DIAGNOSTICS_SECRET` is set (next section) — and where it is not, the
output says the check did not run and names the command, rather than passing in
silence. The output says all of this; read those lines rather than the green
alone, and keep running smoke locally too.

### The errors a 200 hides, from the deployed app

A page that answers 200 can still be broken: next-intl catches a bad date,
writes the error to stderr and renders the raw value. Locally
`node run.mjs errors` reads `.dev/dev.log` — a host has no such file, because
nobody runs `node run.mjs start` there. So every deployed app keeps a **bounded,
redacted window of its own stderr in memory** (500 lines / 64 KB) and answers
one endpoint with what the *same parser* finds in it.

1. Generate a secret:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Set it as `DIAGNOSTICS_SECRET` **in the host's secret storage**, and put the
   same value in your local `.env` (as `DIAGNOSTICS_SECRET_PROD` for the
   production host — the plain name is this machine's own environment).
3. Redeploy, then ask:

```
node run.mjs errors --url https://YOUR-DOMAIN
```

**What an empty answer does and does not mean.** It prints the window it looked
at — `✓ No errors in the last 34 line(s), oldest 09:02 … (instance ab12cd, up
since 09:00)` — and never a bare tick, because three things bound it:

- **It empties on every restart.** Every deploy, crash-restart and
  host-initiated recycle resets the ring. An empty window five seconds after a
  redeploy is not health, which is why the boot time is in every answer.
- **It is ONE instance's.** Behind a load balancer the answer comes from
  whichever instance took the request, and calling again may sample another.
  Aggregating across instances is what an APM does.
- **Browser-side errors are not in it.** `[browser] Uncaught …` blocks in a dev
  log are the dev server forwarding what the BROWSER said; a production build
  has no such channel, so the remote answer covers server-side output only.

The exit codes are the point: **1** means it found something, **2** means it
could not look (unreachable, 404, rate-limited, an answer that was not this
app's). A 404 has exactly two causes and they are indistinguishable from
outside on purpose — either that host has no `DIAGNOSTICS_SECRET`, or yours
does not match it. Nothing on the *could not look* path ever prints a `✓`.

**No payload ever leaves the app.** Redaction runs at capture time
(`lib/diagnostics/redact.mjs`), so the process never retains an address, a
token or a connection string — see `docs/data-protection.md` §4a. The host's own
log still has the full text for whoever has shell access there, which is the
right way round. `DIAGNOSTICS_CAPTURE=off` removes the collector entirely.

**The same secret opens one more read, and only reads.**
`GET /api/diagnostics/health` answers the three questions nothing outside the
app can: does the media store answer, when did the last payment notification
arrive, and can the sign-in mail leave. It is what `node run.mjs health` asks
for its `media`, `ipn` and `mail` probes,
it is behind the same guard and the same bodiless 404, and it holds and stores
nothing. 🚨 This credential never gains a surface that WRITES — anything that
changes a row is `/api/setup`, with its own database-backed key, its two-act
confirmation and its audit row.

Then by hand, because no script can: sign in, buy something (test purchase), and
check that the order arrived and the access was unlocked. `docs/environments.md`
explains the environment split — every environment has its own Digistore24
product set and IPN connection — and the skill `go-live` walks the whole
sequence.

## Where the secrets live

At the host, in its own secret storage, and nowhere else. Not in the repo, not
in `.env` on a server, not in an app spec that is committed, not in a chat
message. The hosting **token** — `RENDER_API_KEY`, or whatever your host calls
its API key — is the sharpest of them: it is not one app's secret, it is
the account. It belongs in the shell of whoever is deploying, for as long as the
deploy takes, and it is revocable at the host the moment it has been somewhere
it should not be.
