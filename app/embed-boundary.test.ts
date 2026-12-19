// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// A page under /embed may stand inside another website, so it must not know who
// is looking.
//
// 🚨 The browser withholds the sign-in cookie from a frame on a FOREIGN website,
// which makes a signed-in embed look harmless: it simply shows nobody signed in.
// On the operator's own domain it does not withhold it (`www.example.com` showing
// `app.example.com`), and there a page around the frame can trick a signed-in
// member into clicking what they cannot see. So nothing under app/embed/ asks for
// the session, and that is held here rather than remembered.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { blankComments } from "@/scripts/lib/source-text.mjs";

const DIR = join(import.meta.dirname, "embed");
const KNOWS_WHO =
  /from\s+["']@\/(?:auth|lib\/(?:authz|entitlements|tokens|users|credentials)\b[^"']*)["']|\b(?:useSession|currentActiveUser|requireActiveUser|requireOwner|hasPlan|entitlementsFor)\b/;

describe("pages under /embed", () => {
  it("recognises a page that asks who is looking", () => {
    expect(KNOWS_WHO.test('import { auth } from "@/auth";')).toBe(true);
    expect(KNOWS_WHO.test("const user = await currentActiveUser();")).toBe(true);
    expect(KNOWS_WHO.test('import { Button } from "@/components/ui/button";')).toBe(false);
  });

  it("🚨 never ask for the session", () => {
    if (!existsSync(DIR)) return; // none yet; the probe above is what holds the pattern
    const guilty = readdirSync(DIR, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => KNOWS_WHO.test(blankComments(readFileSync(join(DIR, file), "utf8"))));
    expect(guilty, "a page that can be shown inside another website must be the same for everybody").toEqual([]);
  });
});
