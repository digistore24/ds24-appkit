---
name: embeds
description: Puts another website's widget into this app, or this app into another. Use this when the user says "my app should run on my WordPress page", "I want Calendly / a YouTube video / a map in my app", "the video stays empty", "it is blocked", "refused to connect", or mentions an iframe or a widget.
---
<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Embeds: other websites in this app, and this app in others

The reference is [`docs/embeds.md`](../../../docs/embeds.md). Read it first; this is the
order of the work. You run every command yourself.

## 1 · Which direction?

| They want | Go to |
|---|---|
| something from elsewhere **in** their app | 2 |
| their app, or a part of it, **on another website** | 3 |
| "it is empty", "it says blocked", "refused to connect" | 4 |

Their sentence usually says it. Only when it does not, ask: *"Should the calendar appear
in your app, or your app on your website?"*

## 2 · Something from elsewhere in this app

1. **Run `node run.mjs embed`.** It shows what is allowed already.
2. **Get the iframe address.** From the embed code they pasted, take the `src` of the
   `<iframe>`. Is there only a `<script>`, look up the provider's iframe address. A
   YouTube link `watch?v=ID` becomes `https://www.youtube-nocookie.com/embed/ID`.
3. **Allow it:** `node run.mjs embed allow <name>`, or with the address. Never edit the
   policy, and never allow more than this one address.
4. **Put `<Embed>` on the page**, never an `<iframe>`. It asks the visitor before
   anything is contacted. Tell the user in one sentence why: *"Visitors click once before
   the video loads, because German law wants their yes before YouTube learns their
   address."* If they want it without the click, the answer is hosting the file
   themselves (skill `visuals`).
5. **Add the provider to `docs/data-protection.md`** and tell the user that the privacy
   policy needs it too (skill `compliance-check`).
6. **Look at it**: open the page, click, see the content. Then `node run.mjs errors` and
   `node run.mjs ux-check`.

**Analytics, pixels, chat widgets** are a different question: they need a consent before
they load and run as a script with full access to the page. Settle it with
`compliance-check` before you allow anything.

## 3 · This app on another website

1. **Ask what should be visible there**, when it is open, in their words: the calculator,
   the price list, a sign-up box? Only a public part can be shown, never the members'
   area. If they want the members' area on their website, say so and why: *"Another
   website could then trick your customers into clicking things in their account. What
   works well: a button there that opens your app."*
2. **Ask for the address of the website.** It is the one thing you cannot know.
3. **Build `app/embed/<name>/page.tsx`** as docs/embeds.md → *Showing this app on another
   website* says, with its line in `app/route-protection.test.ts`. Everything that needs
   an account is a link with `target="_blank"`.
4. **`node run.mjs embed allow-site https://…`**, and a second time if their website
   answers both with and without `www.`.
5. **Check it here**: open `/embed/<name>` at 380 px and wide, signed out.
6. **Hand over** the `<iframe>` snippet with the real address filled in, and where it goes
   (WordPress: a block *Custom HTML*). It works only after the next deploy: say that
   first, and offer `go-live` when there is no live app yet.

## 4 · It stays empty

1. `node run.mjs errors`, or with `--url https://…` for the live app.
2. **It names an address.** Search the code for it. It is there and wanted: step 2.3. It is
   not there: do **not** allow it, see docs/embeds.md → *When something stays empty*.
3. **It names nothing**, and the frame says *refused to connect*: the other website
   forbids it. Find its embed address, or make it a link.
4. **Their own app on their website stays empty**: compare the address in the browser with
   `node run.mjs embed`, character by character, and check that the change is deployed.

## Done when

The content was seen on the page, `node run.mjs embed` shows nothing missing, and
`docs/app.md` has its line, with what is embedded where or which website shows which page:

```
- **Embeds:** Calendly on /dashboard/termine; https://www.example.com shows /embed/rechner
```
