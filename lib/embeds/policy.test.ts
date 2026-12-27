// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The page policy: what it allows, and that nothing can quietly open it.
//
// 🚨 A blocked embed has one obvious "fix", and it is the wrong one: a wildcard in
// the config, or `unsafe-inline` in the policy. Both make the empty space go away
// and the protection with it, and no page looks different afterwards. So the
// refusals are measured here, and so is who else writes this header.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

import shipped from "@/config/embeds.json";
import { mediaOrigins } from "@/lib/media/origins.mjs";
import { blankComments } from "@/scripts/lib/source-text.mjs";
import {
  contentSecurityPolicy,
  embedConfigFrom,
  embedProblems,
  originProblem,
  permissionsPolicy,
  policyHeaders,
} from "./policy.mjs";
import { PROVIDERS } from "./providers.mjs";

const EMPTY = { mode: "enforce", embeds: [], embeddedBy: [] };

function policy(raw: unknown, over: { pathname?: string; devServer?: boolean; media?: string[] } = {}) {
  const text = contentSecurityPolicy({
    config: embedConfigFrom(raw),
    nonce: "abc",
    pathname: "/",
    devServer: false,
    ...over,
  });
  return new Map(text.split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]));
}

describe("this app's own config/embeds.json", () => {
  it("🚨 has nothing wrong with it; a wrong entry switches ALL of them off", () => {
    expect(embedProblems(shipped)).toEqual([]);
  });
});

describe("what an entry may be", () => {
  it.each([
    ["*"],
    ["https:"],
    ["https://*"],
    ["https://*.example.com"],
    ["http://example.com"],
    ["https://example.com/page"],
    ["https://localhost"],
    ["'unsafe-inline'"],
    ["https://a.example.com; script-src *"],
    ["https://a.example.com https://b.example.com"],
    // The URL parser takes both of these for a host name.
    ["https://a;b.example.com"],
    ["https://$({curl,-s,evil.example}).example.com"],
    ["data:"],
    ["javascript:alert(1)"],
    [""],
    [null],
  ])("🚨 refuses %j as an address", (value) => {
    expect(originProblem(value)).not.toBeNull();
    expect(embedProblems({ embeds: [{ origin: value, for: ["script"] }] })).not.toEqual([]);
    expect(embedProblems({ embeddedBy: [value] })).not.toEqual([]);
  });

  it("takes one plain https address", () => {
    expect(originProblem("https://widget.example.com")).toBeNull();
    expect(embedProblems({ embeds: ["youtube", { origin: "https://a.example.com", for: ["frame"] }] })).toEqual([]);
  });

  it.each([
    [{ mode: "off" }],
    [{ embed: [] }],
    [{ embeds: ["nobody-knows-this"] }],
    [{ embeds: ["toString"] }],
    [{ embeds: [{ origin: "https://a.example.com" }] }],
    [{ embeds: [{ origin: "https://a.example.com", for: ["everything"] }] }],
    [{ embeds: [{ origin: "https://a.example.com", for: ["frame"], permissions: ["payment"] }] }],
    [[]],
  ])("names what is wrong with %j, and allows nothing while it stands", (raw) => {
    expect(embedProblems(raw)).not.toEqual([]);
    const config = embedConfigFrom({ ...(Array.isArray(raw) ? {} : raw), ...(Array.isArray(raw) ? { embeds: 1 } : {}) });
    expect(Object.values(config.sources).flat()).toEqual([]);
    expect(config.embeddedBy).toEqual([]);
  });
});

describe("the policy", () => {
  const everything = {
    mode: "enforce",
    embeds: [
      ...Object.keys(PROVIDERS),
      { origin: "https://all.example.com", for: ["frame", "script", "style", "image", "media", "connect", "font"] },
    ],
    embeddedBy: ["https://www.example.com"],
  };

  it("🚨 never lets inline script, eval or every website in, whatever is allowed", () => {
    for (const raw of [EMPTY, everything]) {
      const scripts = policy(raw, { media: ["https://bucket.example.com"] }).get("script-src")!;
      expect(scripts).toContain("'nonce-abc'");
      expect(scripts).not.toContain("'unsafe-inline'");
      expect(scripts).not.toContain("'unsafe-eval'");
      for (const values of policy(raw).values()) {
        expect(values.some((value) => value === "*" || value === "https:" || value === "http:")).toBe(false);
      }
    }
  });

  it("allows eval under `next dev` and nowhere else", () => {
    expect(policy(EMPTY, { devServer: true }).get("script-src")).toContain("'unsafe-eval'");
  });

  it("puts an address under what it is for, and under nothing else", () => {
    const rules = policy({ embeds: [{ origin: "https://a.example.com", for: ["frame"] }] });
    expect([...rules].filter(([, values]) => values.includes("https://a.example.com")).map(([name]) => name)).toEqual([
      "frame-src",
    ]);
    expect(policy({ embeds: ["youtube"] }).get("frame-src")).toContain("https://www.youtube-nocookie.com");
  });

  it("lets uploads and pictures reach the bucket, when there is one", () => {
    const env = {
      MEDIA_DRIVER: "s3",
      MEDIA_S3_ENDPOINT: "https://fra1.example.com/",
      MEDIA_S3_PUBLIC_BASE_URL: "https://media.example.com/files",
    };
    const media = mediaOrigins(env);
    expect(media).toEqual(["https://fra1.example.com", "https://media.example.com"]);
    const rules = policy(EMPTY, { media });
    for (const name of ["img-src", "media-src", "connect-src"]) {
      expect(rules.get(name), name).toEqual(expect.arrayContaining(media));
    }
    expect(rules.get("script-src")).not.toContain(media[0]);
    expect(mediaOrigins({ ...env, MEDIA_DRIVER: "local" })).toEqual([]);
  });
});

describe("who may show this app in an iframe", () => {
  const raw = { ...EMPTY, embeddedBy: ["https://www.example.com"] };

  it("🚨 nobody, on every page outside /embed, whatever the list says", () => {
    for (const pathname of ["/", "/dashboard", "/dashboard/embed/x", "/embedded", "/login", "/account/confirm-email"]) {
      expect(policy(raw, { pathname }).get("frame-ancestors"), pathname).toEqual(["'none'"]);
    }
  });

  it("the listed websites and the app itself, under /embed", () => {
    expect(policy(raw, { pathname: "/embed/calculator" }).get("frame-ancestors")).toEqual([
      "'self'",
      "https://www.example.com",
    ]);
    expect(policy(EMPTY, { pathname: "/embed/calculator" }).get("frame-ancestors")).toEqual(["'self'"]);
  });
});

describe("reporting before blocking", () => {
  const input = (mode: string, devEnvironment: boolean) => ({
    config: embedConfigFrom({ ...EMPTY, mode }),
    nonce: "abc",
    pathname: "/",
    devEnvironment,
    devServer: false,
  });

  it("🚨 only reports in report mode, with no second policy to hide the nonce from Next", () => {
    const headers = policyHeaders(input("report", false));
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("script-src");
    expect(headers["Content-Security-Policy"]).toBeUndefined();
  });

  it("blocks in enforce mode, and in DEV always", () => {
    for (const headers of [policyHeaders(input("enforce", false)), policyHeaders(input("report", true))]) {
      expect(headers["Content-Security-Policy"]).toContain("script-src");
      expect(headers["Content-Security-Policy-Report-Only"]).toBeUndefined();
    }
  });
});

describe("device features", () => {
  it("lends one to the address that asked and to nobody else", () => {
    expect(permissionsPolicy(embedConfigFrom(EMPTY))).toBe("camera=(), microphone=(), geolocation=(), payment=()");
    const raw = { embeds: [{ origin: "https://meet.example.com", for: ["frame"], permissions: ["camera"] }] };
    expect(permissionsPolicy(embedConfigFrom(raw))).toBe(
      'camera=(self "https://meet.example.com"), microphone=(), geolocation=(), payment=()',
    );
  });
});

describe("the policy has one author", () => {
  const ROOT = join(import.meta.dirname, "..", "..");
  const SKIP = new Set(["node_modules", ".next", ".git", ".dev", ".data", "repo"]);
  /** Who may name the header, and why. */
  const MAY: Record<string, string> = {
    "lib/embeds/policy.mjs": "builds it",
    "proxy.ts": "sends it, and hands its nonce to the page",
    "next.config.ts": "the framing refusal for what the proxy never sees, and the /brand/ sandbox",
    "scripts/security/rungs/live.mjs": "reads it off the deployed app",
  };
  const WRITES = /["'`]content-security-policy(?:-report-only)?["'`]/i;

  function files(dir: string, found: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) files(path, found);
      else if (/\.(ts|tsx|mjs|js)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(path);
    }
    return found;
  }

  it("🚨 and every other file that names the header is a finding", () => {
    const named = files(ROOT)
      .map((path) => relative(ROOT, path).split(sep).join("/"))
      .filter((path) => WRITES.test(blankComments(readFileSync(join(ROOT, path), "utf8"))));
    // The walk and the pattern both work: the real author is among them.
    expect(named).toContain("lib/embeds/policy.mjs");
    expect(
      named.filter((path) => !Object.hasOwn(MAY, path)),
      "set what the app may load in config/embeds.json (node run.mjs embed), not in a header of your own",
    ).toEqual([]);
  });
});
