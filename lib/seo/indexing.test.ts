// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { posixRelative } from "@/scripts/lib/posix-path.mjs";
import { INDEXED_PAGES, NOT_INDEXED, buildRobots, buildSitemap, indexableOrigin } from "./indexing";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const APP = join(ROOT, "app");

const PROD = { APP_ENV: "production", APP_URL: "https://kraftwerk.example" };

describe("whether anything is indexed", () => {
  it("only in PRODUCTION, on a real address", () => {
    expect(indexableOrigin(PROD)).toBe("https://kraftwerk.example");
    expect(indexableOrigin({ ...PROD, APP_ENV: "staging" })).toBeNull();
    expect(indexableOrigin({ ...PROD, APP_ENV: "development" })).toBeNull();
    expect(indexableOrigin({ ...PROD, APP_URL: "http://localhost:3000" })).toBeNull();
    expect(indexableOrigin({ APP_ENV: "production" })).toBeNull();
  });

  it("🚨 a STAGING app tells every crawler to stay out, and lists nothing", () => {
    const env = { APP_ENV: "staging", APP_URL: "https://test.kraftwerk.example" };
    expect(buildRobots(env)).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    expect(buildSitemap(env)).toEqual([]);
  });

  it("in PRODUCTION, robots points at the sitemap and keeps the members' area out", () => {
    const robots = buildRobots(PROD);
    expect(robots.sitemap).toBe("https://kraftwerk.example/sitemap.xml");
    expect(JSON.stringify(robots.rules)).toContain("/dashboard");
    expect(buildSitemap(PROD).map((entry) => entry.url)).toContain("https://kraftwerk.example/plans");
  });

  it("drops a path from APP_URL — only the origin counts", () => {
    expect(indexableOrigin({ ...PROD, APP_URL: "https://kraftwerk.example/app/" })).toBe("https://kraftwerk.example");
  });
});

/** Every page file outside /dashboard, as its URL (`app/optin/[orderId]/page.tsx` → `/optin/[orderId]`). */
function publicPages(dir = APP): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "dashboard" || entry.name === "api") continue;
      out.push(...publicPages(full));
    } else if (/^page\.(tsx?|jsx?|mdx)$/.test(entry.name)) {
      const segments = posixRelative(APP, dir)
        .split("/")
        .filter((s) => s !== "" && !(s.startsWith("(") && s.endsWith(")")));
      out.push("/" + segments.join("/"));
    }
  }
  return out;
}

const covered = (url: string) =>
  INDEXED_PAGES.includes(url) || NOT_INDEXED.some((prefix) => url === prefix || url.startsWith(`${prefix}/`));

describe("every public page is decided — listed, or kept out", () => {
  const pages = publicPages();

  it("walked app/", () => {
    expect(pages).toContain("/");
    expect(pages).toContain("/plans");
    expect(pages.length).toBeGreaterThan(5);
  });

  it("🚨 the check can see an undecided page (needle)", () => {
    expect(covered("/guide/fishing-license")).toBe(false);
    expect(covered("/optin/ABC123")).toBe(true);
  });

  it("finds none undecided", () => {
    expect(
      pages.filter((url) => !covered(url)),
      "A public page that is neither in INDEXED_PAGES nor under NOT_INDEXED (lib/seo/indexing.ts). " +
        "Decide: should a search engine list it? Add it to one of the two lists — a dynamic page " +
        "([slug]) goes under NOT_INDEXED or lists its entries in app/sitemap.ts.",
    ).toEqual([]);
  });

  it("lists only pages that exist, and none behind sign-in", () => {
    for (const url of INDEXED_PAGES) {
      expect(pages, `${url} is in INDEXED_PAGES but no page exists for it`).toContain(url);
      expect(url.startsWith("/dashboard"), `${url} is behind sign-in`).toBe(false);
      expect(NOT_INDEXED.some((prefix) => url.startsWith(prefix)), `${url} is in both lists`).toBe(false);
    }
  });

  it("the two Next files read from here", () => {
    expect(existsSync(join(APP, "sitemap.ts"))).toBe(true);
    expect(existsSync(join(APP, "robots.ts"))).toBe(true);
  });
});
