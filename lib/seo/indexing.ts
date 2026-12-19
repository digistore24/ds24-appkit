// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What a search engine may list, and when — the single source for
// `app/sitemap.ts` (→ /sitemap.xml) and `app/robots.ts` (→ /robots.txt).
//
// Two questions, answered in two different ways on purpose:
//
//   · WHICH pages — a decision, so it is a LIST: `INDEXED_PAGES` and
//     `NOT_INDEXED`. `lib/seo/indexing.test.ts` walks `app/` and refuses a
//     public page that is in neither, so a new page cannot slip into the index
//     (or out of it) without somebody deciding.
//   · WHETHER at all — derived, never configured: only PRODUCTION on a real
//     address. A STAGING app on `test.<domain>` that Google lists competes with
//     the live one and leaks unfinished copy; DEV has nothing to list.
//
// Field report 2026-11 (Inventurklar): no sitemap shipped, and an app with 25
// guide pages had to build one by hand.
import type { MetadataRoute } from "next";

import { urlOrigin } from "@/lib/auth/auth-url.mjs";
import { appEnv } from "@/lib/env-guard";

/**
 * The pages a search engine should find. Static paths only — a dynamic page
 * (`/guide/[slug]`) lists its own entries in `app/sitemap.ts`, from wherever
 * its slugs come from.
 */
// `/partner` only while it exists — `app/sitemap.ts` drops it when no product
// pays partners a commission (lib/digistore/partner.ts), so the sitemap never
// lists a 404.
export const INDEXED_PAGES: readonly string[] = ["/", "/plans", "/impressum", "/datenschutz", "/partner"];

/**
 * Public, but nothing a stranger should land on from a search: sign-in, the
 * post-purchase pages, token links, the connect callback, the members' area,
 * the API and pages built to be embedded elsewhere. A PREFIX each — it covers
 * everything under it.
 */
export const NOT_INDEXED: readonly string[] = [
  "/dashboard",
  "/api",
  "/login",
  "/optin",
  "/account",
  "/ds24-connected",
  "/embed",
];

type Env = Record<string, string | undefined>;

/** The public origin a search engine may index, or null: not PROD, or no real address. */
export function indexableOrigin(env: Env = process.env): string | null {
  if (appEnv(env.APP_ENV) !== "production") return null;
  const origin = urlOrigin(env.APP_URL);
  if (!origin) return null;
  const { hostname } = new URL(origin);
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return null;
  return origin;
}

export function buildRobots(env: Env = process.env): MetadataRoute.Robots {
  const origin = indexableOrigin(env);
  if (!origin) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...NOT_INDEXED] },
    sitemap: `${origin}/sitemap.xml`,
  };
}

/**
 * No `lastModified`: the app does not know when a page's text last changed,
 * and a date that is merely "now" on every request teaches the crawler to
 * ignore the field.
 */
export function buildSitemap(env: Env = process.env): MetadataRoute.Sitemap {
  const origin = indexableOrigin(env);
  if (!origin) return [];
  return INDEXED_PAGES.map((path) => ({ url: path === "/" ? `${origin}/` : `${origin}${path}` }));
}
