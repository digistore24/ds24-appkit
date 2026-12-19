<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# The `docs/plan.md` template

_Read from `build-app`, step 1f, and from `market-research`, phase 5: the shape
of the file that says what is still TO be built. Copy it when creating the file,
and keep it, so the list reads the same in every session._

```markdown
# <App name> — what is still to be built

_The agreed picture, in plain words. A line here is something the customer will
be able to DO — never a task, a file or a table. It moves to docs/app.md the
moment it exists and its tests are green, so what is left in this file is
always what is still ahead. docs/product-brief.md says what the product is;
this says what is not there yet. Written down by your assistant from the
conversation, in your words where it could — read back to you, it is a note to
check, not a promise you made._

## Settled before the first page

- **Sells:** <what a customer buys — docs/product-brief.md carries it in full>
- **For:** <who>
- **Archetype:** <from step 1 — the label and what it means here: "Content-Access
  — unlocks the course after purchase">
- **Bills:** <one purchase | subscription | by usage>
- **Look:** <"docs/design.md — <the direction chosen>", or "the shipped look,
  decided <date>">
- **Pace:** <"in stages" (the default: one line below per turn, the app opens
  after each), or "run through without stopping — asked for on <date>">

## What the customer will be able to do

- [x] sign in and find their own dashboard (built <date>)
- [ ] buy <the plan> and reach <what it unlocks>
- [ ] hand in <the thing> and get <the finished thing> back
- [ ] <one line per thing the customer will be able to do, in the order they
      will be built>

## Not in the first version (decided, not forgotten)

- **<the thing that was asked for>** — <date>: <why not, in the words it was
  said in: "the vendor writes those themselves", "it costs money on every use
  and is not wanted yet">
- **<the thing>** — <date>: <the reason>
- **Ready for later, already built:** <the "also ready" half of the end
  picture's line, in their words: "a members' place for discussions"> — one
  sentence moves it up, nothing has to be built
```

**The preamble's last sentence is load-bearing, and it is the one a
translation drops.** *"Written down by your assistant … a note to check, not a
promise you made"* is what lets a later session read the file back without
turning it into the customer's own words (`docs/guidance.md` → *A recorded
decision is read back as a note*). Measured 2026-09-08: a session translated
the preamble into German, kept "the agreed picture, in plain words" and lost
that sentence. Translate it whole, keep both halves.

**The last section is why this file exists twice over.** `docs/app.md`'s
*Decisions worth remembering* holds a declined **skill** — no custom identity,
no companion. Declined **scope** had nowhere to go: a feature the user said no
to while the end picture was being agreed left no trace at all, so it came back
as a proposal three sessions later, from an agent with no way of knowing it was
settled. The rule `coach` works by — **a recorded "no" is an answer** — can only
reach what somebody wrote down.

**Each unticked line is one STAGE of the build** — built, opened, handed back,
and only then ticked (`build-app` → *After the yes*, and
[`stages.md`](stages.md)). So a session that finds unticked lines and
uncommitted files knows exactly where the last one stopped. The `Pace:` line is
the one place "run through without stopping" is recorded; a session that reads
it there does not ask again.

**And what is deliberately NOT in here.** No ids, no estimates, no acceptance
criteria, no file per heading, and no status vocabulary beyond the checkbox: the
`##` headings and the `- [ ]` lines are the whole structure, and the user never
has to learn a word for either. The audience is somebody whose whole promise is
*"say 'Build my app' and it happens"* (`README.md`) — every line is a sentence
they could read out loud, or it does not belong in the file.
