<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# A host that is not Render — research it first, write it down, then deploy

_Read from `setup-hosting`, rule 3: the user already has a host, or insists on
one, and it is not Render._

The template ships a configuration for Render and tests nothing else. That is
not a reason to refuse another host — it is a reason to **find out, before
anything is booked, whether this host can carry the app, what it costs and how
each step is done there**, and to write the answer down where the next session
finds it. Improvised, the same research is done again at every redeploy, every
rollback and every key rotation, and the step nobody looked up is the one that
breaks.

**The output is one file, `docs/hosting.md`, in the user's project** — the
shape is at the end of this page. It is theirs, it is committed, and every later
session (`go-live`, `operate`, a rollback at night) reads it instead of
searching again.

**Nothing is booked, and no account is created, before step 3's yes.** Steps 1
and 2 are reading only.

## 1. Can this host carry the app? Five questions, each with a source

Search the web and read the host's **own current documentation** — not a blog,
not your memory: hosts rename products and change plans, and a stale answer here
is a broken deploy later. For each of the five needs in
[`docs/DEPLOY.md`](../../../../docs/DEPLOY.md) → *What this app needs from a
host*, write one row: the host's product that provides it, **yes / no / only
on plan X**, the URL you read and today's date.

| # | Need | What to look for — and the trap |
|---|---|---|
| 1 | Node ≥ 20 in a **process that keeps running** | a web service / app / container that is always on. 🚨 Serverless functions, "scale to zero", "sleeps after N minutes of inactivity" and most free plans are a **no**: the app's scheduler lives in the process |
| 2 | a **managed Postgres with backups** | the backup schedule and how far back it reaches, on the plan you will name. "You can take a dump yourself" is not a backup |
| 3 | **https on the user's own domain** | custom domain + automatic certificate, and which DNS record the host asks for (CNAME, A, ALIAS) |
| 4 | a **secret store** | environment variables marked secret/encrypted, set in a dashboard or by CLI — and whether changing one redeploys by itself or needs a deploy |
| 5 | a command **before a new version takes traffic** | a pre-deploy / release command or job. If the host has none, the one honest alternative is the container in `Dockerfile.selfhost`, which migrates on start — say that this path is untested |

Two more rows, not needs but facts the user will ask about:

- **Region** — is there one in the EU (Frankfurt, Amsterdam, …)? The data-protection
  inventory names where data lives (`docs/data-protection.md`).
- **How the app is built** — from the GitHub repository with `npm ci && npm run
  build` / `npm run start`, or from a Dockerfile. 🚨 If the host picks up a file
  named `Dockerfile` by itself, this app has none on purpose: point it at
  `Dockerfile.selfhost` explicitly, or use the Node build.

**A single "no" ends the research.** Say which need is missing and what it
breaks, in one sentence, and offer Render — never a workaround that leaves the
app half-working (a cron job from outside, a database without backups "for now").

## 2. The account and the price

Still reading, still nothing booked. From the host's pricing pages, today:

1. **Where the account is made** — the sign-up URL, whether a payment method is
   required up front, whether a team/project has to be created first.
2. **What exactly gets booked** — the product and plan name for the app
   (smallest always-on size with at least 512 MB memory) and for the database
   (smallest plan WITH backups), in the region from step 1.
3. **The monthly total** — app + database + anything billed separately (backup
   storage, bandwidth, a static IP), plus the domain, the mail service and the
   bucket that `setup-hosting` step 2 lists for every host. Say it in the
   conversation, and write it into `docs/hosting.md` **only with the date it was
   read and the pricing page it came from** — a price without both is a number
   somebody budgets on long after it changed.
4. **The free-tier traps on this host** — what sleeps, what expires, what is
   deleted after N days.
5. **How to authenticate a CLI or API, if the host has one** — the token's name
   and where the user creates it. It goes into `.env` by their own hand, never
   into the chat (`setup-hosting` step 5).

## 3. Say it, and wait for the yes

Three sentences, in their language: this host can carry the app (or: cannot,
because …); it costs this much a month for these plans; the template has not
been tested on it, so the checks at the end are what proves it works. **Then
wait.** The yes is what lets the user create the account and book.

## 4. Part C of the runbook, translated into this host

Go through [`docs/deploy-runbook.md`](../../../../docs/deploy-runbook.md) → *On
any other host* (C1–C6) and *Both* (C7–C10), and write for every row the
concrete action on THIS host: the dashboard path (*Apps → Create → …*) or the
CLI command. Three of them are needed again later, so get them exactly:

- **Setting a secret** — as a `--set-command` template for
  `node run.mjs ds24-ipn-secrets`, with `{key}` and `{value}` in it, e.g.
  `<cli> <set-env-subcommand> --app <name> {key}={value}`. Check against the
  host's CLI reference that it sets ONE variable and does not replace the whole
  set — a bulk "set all variables" call deletes the ones it was not given. No
  CLI: `--to-file`, the user pastes, the file is deleted.
- **Rolling back** — where the previous deploy is redeployed.
- **Restoring the database** — where a backup is restored, and whether it
  restores into a NEW database (safe to try) or over the running one.

And `TRUSTED_CLIENT_IP_HEADER` / `TRUSTED_PROXY_HOPS` (C10): note what the host's
documentation says about its proxy, but set it only from the measurement in
`docs/DEPLOY.md` → *Who the caller is*, after the first deploy.

## 5. Write `docs/hosting.md`, commit it, then deploy

Write the file in the shape below, commit it (it holds no secret; every price in it carries its date and source),
then work the runbook from C1 with it in hand. When F1–F7 are green, fill in its
*Proven* line. Then `setup-hosting` continues at step 8.

```markdown
# Hosting — <host>

Researched <date> from the host's own documentation; re-check a row before
relying on it after a few months. Not tested by the template — proven for this
app by the checks under *Proven*.

## The five needs

| Need | On <host> | Source (read <date>) |
|---|---|---|
| process that keeps running | <product, plan> — yes | <url> |
| Postgres with backups | <product, plan>: <schedule, retention> — yes | <url> |
| https on own domain | <how; DNS record type> — yes | <url> |
| secret store | <how; does a change redeploy?> — yes | <url> |
| command before a new version | <pre-deploy job / release command> — yes | <url> |

Region: <region>. Build: <Node build | Dockerfile.selfhost>.

## Cost — as read on <date>; check the pricing pages again before relying on it

| What | Plan | Per month | Source |
|---|---|---|---|
| App | <plan name> | <price> | <url> |
| Database | <plan name> | <price> | <url> |
| <storage, backups, …> | <plan name> | <price> | <url> |

## Booked

- App: <product> · <plan name> · <region>
- Database: <product> · <plan name> · backups: <schedule, retention>
- Account / project: <name>; CLI token in `.env` as `<NAME>` (if any)

## How things are done here

- Deploy: <push to main | command | button>
- Secret: `node run.mjs ds24-ipn-secrets --env prod --apply --set-command "<template>"`
- Logs: <where>
- Rollback: <where>
- Database restore: <where; into a new database or over the old one>

## Proven

<date>: health --url ✓ · smoke ✓ · sign-in mail ✓ · test purchase ✓ — or what is still open
```
