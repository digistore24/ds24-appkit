<!-- Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA — SPDX-License-Identifier: MIT -->

# Embeds — other websites in this app, and this app in others

Two questions that look alike and are not:

| | Where the answer lives |
|---|---|
| What may **this app load** from another website? A video, a booking calendar, a map, a form | `embeds` in `config/embeds.json` |
| Which other website may **show this app** inside its own page? | `embeddedBy` in the same file, for pages under `/embed/` |

The browser enforces both. `proxy.ts` sends every page with a
**Content-Security-Policy**, a list of what the page may load, built from that file by
`lib/embeds/policy.mjs`. Whatever is not on the list is refused: if a foreign script
ever got into a page, it would not run.

## The command

```bash
node run.mjs embed                                   # where it stands, and what is missing
node run.mjs embed allow youtube                     # a provider it knows
node run.mjs embed allow https://widget.example.com  # any other address, in an iframe
node run.mjs embed remove youtube
node run.mjs embed allow-site https://www.example.com   # may show the /embed/ pages
node run.mjs embed remove-site https://www.example.com
node run.mjs embed enforce                           # the live app blocks from now on
```

It knows `youtube`, `vimeo`, `loom`, `spotify`, `calendly`, `typeform`, `tally`
and `google-maps` (`lib/embeds/providers.mjs`). It writes one tracked file: the change
is in `git diff`, reaches the live app with the next deploy, and while building takes
effect on reload.

`--for` says what an address is for, when it is more than an iframe: `frame` (the
default), `script`, `style`, `image`, `media`, `connect`, `font`, separated by
commas. `--permissions camera,microphone` lends a framed page a device, a video call for
example; the same has to stand in the `allow` of its `<Embed>`.

## Putting something on a page

```tsx
import { Embed } from "@/components/ui/embed";

<Embed src="https://www.youtube-nocookie.com/embed/VIDEO_ID" title="Welcome" />
<Embed src="https://calendly.com/you/30min" title="Book a call" height={700} />
```

`<Embed>` shows a note and a button first and contacts the other company only after the
click: § 25 TDDDG wants the yes before the contact ([`docs/compliance.md`](compliance.md)
§ 2). There is no setting that skips it, and `node run.mjs ux-check` refuses an
`<iframe>` written by hand. The provider also belongs in the privacy policy and in
[`docs/data-protection.md`](data-protection.md), because it receives the visitor's
address.

**Many providers offer a script instead of an iframe.** Take the iframe address; nearly
all have one. A script from elsewhere can do on the page whatever the signed-in visitor
can do. Where there really is no other way: `--for script`, plus whatever the log names
next, and only on public pages, loaded after a click of its own.

## Showing this app on another website

Only pages under `app/embed/` can be framed, by the app itself and by the websites in
`embeddedBy`. No entry opens any other page, and that is deliberate: a page around a
dashboard can lay a button over it and have a signed-in member click what they do not see.

1. Build the page as `app/embed/<name>/page.tsx`. It is public and the same for
   everybody: no sign-in, no account, nothing about a member.
   `app/embed-boundary.test.ts` fails the build when it asks who is looking, and
   `app/route-protection.test.ts` wants a line saying that it is public on purpose.
2. Anything that needs an account is a link with `target="_blank"`, so it opens in a tab
   of its own. Sign-in and checkout do not work inside a frame.
3. `node run.mjs embed allow-site https://www.example.com`, the address exactly as
   visitors see it. With and without `www.` are two addresses.
4. Deploy. Then paste this into the other website, in WordPress as a block *Custom HTML*:

```html
<iframe src="https://YOUR-APP/embed/NAME" title="NAME" style="width:100%;height:600px;border:0"></iframe>
```

## When something stays empty

- **While building**, the page says what was refused, and `node run.mjs errors` shows it
  with the command that allows it. `ux-check` and `node run.mjs embed` find an address
  written in the code before anybody opens the page.
- **On the live app**: `node run.mjs errors --url https://…` shows the same, each address
  once per start of the app.
- **An address nobody here recognises is not a reason to allow it.** Anybody can send
  such a report, and a visitor's browser extension causes them too. Search the code for
  the address first. Not there: leave it blocked.
- **"refused to connect" inside the frame, and nothing in the log**: the other website
  does not let itself be embedded. That is its decision and no entry changes it. Ask the
  provider for its embed address, or link to it.

## From reporting to blocking

While building, everything that is not allowed is blocked. The **live** app starts with
`"mode": "report"`: nothing is blocked, and what would have been is in the log. That way
an embed somebody forgot cannot empty a page in front of customers.

When the live app has been used for a few days and
`node run.mjs errors --url https://…` names no embed of yours any more:
`node run.mjs embed enforce`, commit, deploy. Until then
`node run.mjs security-check --url https://…` reminds you, as a LOW finding. Who may
frame the app is enforced from the first day, in both modes.

## What never goes in

No wildcard, no `http://`, no `unsafe-inline`. The command refuses them, the app
ignores a file that contains one **as a whole**, and `lib/embeds/policy.test.ts` fails the
build. Each of them makes an empty space go away by switching the protection off, and
nothing on any page would show it. The same test refuses a second place that writes this
header.
