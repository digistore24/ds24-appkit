// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What every response of this app carries, read as DATA from the real config
// rather than asserted about the source text.
//
// 🚨 The reason this file exists at all: three of these headers were simply
// ABSENT from the running app and nothing in this tree said so. Finding M-8 of
// the 2026-08-18 scan found `Permissions-Policy`, `Cross-Origin-Opener-Policy`
// and a `frame-ancestors` directive missing, and L-5 found `X-Powered-By:
// Next.js` being sent — all four by curling the app, because the header list
// is exactly the kind of thing that is right in the source and wrong on the
// wire, and the kind of thing a merge drops one entry from in silence.
//
// It imports the config the way Next does — through the next-intl plugin, the
// default export — so a plugin that stopped passing an option through would be
// caught here and not on a production response.

import { describe, expect, it } from "vitest";

import config from "@/next.config";

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

async function headerRules(): Promise<HeaderRule[]> {
  const rules = await config.headers!();
  return rules as HeaderRule[];
}

/** The blanket rule — the one that has to match every path. */
async function blanket(): Promise<Map<string, string>> {
  const rule = (await headerRules()).find((r) => r.source === "/:path*");
  expect(rule, "the blanket /:path* rule is gone — every header below it is now unsent").toBeTruthy();
  return new Map(rule!.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

describe("the headers on every response", () => {
  it("sends the three that were already measured as arriving", async () => {
    const headers = await blanket();
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    // Presence is not effect: `max-age=0` is a header that is there and that
    // switches HSTS off, which is the shape `scripts/security/rungs/live.mjs`
    // learned to rate rather than count.
    const hsts = headers.get("strict-transport-security") ?? "";
    expect(Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0)).toBeGreaterThan(0);
  });

  it("🚨 denies the four device capabilities the app never asks for (M-8)", async () => {
    const value = (await blanket()).get("permissions-policy") ?? "";
    // Each one denied by an EMPTY allow-list. `camera=(self)` would be a
    // header that is present and grants exactly what it looks like it forbids.
    for (const feature of ["camera", "microphone", "geolocation", "payment"]) {
      expect(value, `${feature} is not denied`).toContain(`${feature}=()`);
    }
    expect(value).not.toContain("*");
    expect(value).not.toContain("self");
  });

  it("🚨 cuts the window.opener link (M-8)", async () => {
    expect((await blanket()).get("cross-origin-opener-policy")).toBe("same-origin");
  });

  it("🚨 refuses to be framed, everywhere but under /embed (M-8)", async () => {
    const framing = (await headerRules()).filter((r) => r.headers.some((h) => h.key === "X-Frame-Options"));
    for (const { headers } of framing) {
      const values = new Map(headers.map((h) => [h.key.toLowerCase(), h.value]));
      expect(values.get("x-frame-options")).toBe("DENY");
      expect(values.get("content-security-policy")).toContain("frame-ancestors 'none'");
    }
    // Read the way Next reads a source: anchored, against the path with its slash.
    const covered = (path: string) =>
      framing.some((r) => r.source === path || (r.source !== "/" && new RegExp(`^${r.source}$`).test(path)));
    for (const path of ["/", "/dashboard", "/plans", "/api/chat", "/embedded", "/dashboard/embed/x", "/brand/logo.svg"]) {
      expect(covered(path), `${path} could be framed`).toBe(true);
    }
    for (const path of ["/embed", "/embed/calculator"]) expect(covered(path)).toBe(false);
    // And those still say who may: never silence, which would mean everybody.
    const embed = (await headerRules()).find((r) => r.source === "/embed/:path*");
    expect(embed?.headers[0].value).toContain("frame-ancestors 'self'");
  });

  it("🚨 holds no script or style rule: without a nonce it could only be a facade", async () => {
    // The page policy is `lib/embeds/policy.mjs`, sent by proxy.ts with a nonce.
    const rules = (await headerRules()).filter((r) => r.source !== "/brand/:path*");
    const csp = rules.flatMap((r) => r.headers).filter((h) => h.key === "Content-Security-Policy");
    expect(csp.length).toBeGreaterThan(0);
    for (const { value } of csp) expect(value).not.toMatch(/script-src|default-src|unsafe-/);
  });

  it("🚨 leaves the /brand/* policy standing AFTER the blanket one (M-8)", async () => {
    // Next applies `headers()` entries additively, so `/brand/logo.svg` gets
    // both CSP headers and a browser ANDs them — the strict sandbox policy is
    // tightened by `frame-ancestors 'none'`, never replaced by it. What would
    // break that is ORDER or ABSENCE, so both are pinned here.
    const rules = await headerRules();
    const blanketAt = rules.findLastIndex((r) => r.headers.some((h) => h.key === "X-Frame-Options"));
    const brandAt = rules.findIndex((r) => r.source === "/brand/:path*");
    expect(brandAt).toBeGreaterThan(blanketAt);

    const brand = new Map(rules[brandAt].headers.map((h) => [h.key.toLowerCase(), h.value]));
    const csp = brand.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("sandbox");
  });
});

describe("what the app does NOT say about itself", () => {
  it("🚨 sends no X-Powered-By (L-5)", () => {
    // Next's default is `true`. Absent-and-default is the state that was
    // measured on the running app, so the assertion is on the explicit false
    // rather than on "not true".
    expect(config.poweredByHeader).toBe(false);
  });
});
