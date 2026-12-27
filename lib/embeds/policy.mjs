// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The Content-Security-Policy of this app's pages, built from config/embeds.json.
//
// 🚨 This is the ONE place that writes that header for a page. `proxy.ts` sends
// what comes out of here, `node run.mjs embed` and `ux-check` ask the same
// functions, and `policy.test.ts` refuses a second author. The way to allow
// something is an entry in the config, never a wider string in here.
//
// `.mjs` because the commands read it too, and a script cannot import a `.ts`.
// Pure: no file access and no environment of its own.

import { PROVIDERS } from "./providers.mjs";

/** @typedef {import("./providers.mjs").EmbedUse} EmbedUse */

/** What an entry may be for, and the directive each use widens. */
export const USES = /** @type {const} */ ({
  frame: "frame-src",
  script: "script-src",
  style: "style-src",
  image: "img-src",
  media: "media-src",
  connect: "connect-src",
  font: "font-src",
});

/** Device features a framed page may be lent. Everything else stays refused. */
export const PERMISSIONS = ["camera", "microphone", "geolocation"];

/** The only pages that can ever be shown inside another website. */
export const EMBED_PREFIX = "/embed";

/** @param {string} pathname */
export function isEmbeddablePath(pathname) {
  return pathname === EMBED_PREFIX || pathname.startsWith(`${EMBED_PREFIX}/`);
}

/**
 * Is this a host name made of nothing but letters, digits, dots and dashes?
 *
 * 🚨 `new URL()` does not promise that: it accepts `;`, `$`, `(`, `{`, quotes and
 * backticks in a host. A `;` ends a directive in the policy, and `$(…)` runs in
 * the shell of whoever pastes the address into `node run.mjs embed allow`.
 *
 * @param {string} hostname
 */
export function isPlainHost(hostname) {
  return /^[a-z0-9.-]{1,253}$/.test(hostname);
}

/**
 * Why a string is not an address this file accepts, or null when it is one.
 *
 * Exactly one https origin. No wildcard, no bare scheme, no keyword: each of
 * those turns the policy into a header that is there and stops nothing, and it
 * is what somebody reaches for when a page is blocked and they want it gone.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function originProblem(value) {
  if (typeof value !== "string") return "is not a text";
  if (value.includes("*")) return "contains a wildcard, which would let in websites nobody named";
  let url;
  try {
    url = new URL(value);
  } catch {
    return "is not a web address like https://widget.example.com";
  }
  if (url.protocol !== "https:") return "has to start with https://";
  if (!isPlainHost(url.hostname)) return "has characters in it that no web address needs";
  if (!url.hostname.includes(".")) return "is not a public web address";
  if (url.origin !== value) return `has to be the address alone, without a path: ${url.origin}`;
  return null;
}

const KNOWN_KEYS = ["mode", "embeds", "embeddedBy"];
const ENTRY_KEYS = ["origin", "for", "permissions", "why"];
const isComment = (/** @type {string} */ key) => key.startsWith("_");
const isObject = (/** @type {unknown} */ value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Everything wrong with a config, as sentences. Empty when it is coherent.
 *
 * @param {any} raw
 * @returns {string[]}
 */
export function embedProblems(raw) {
  if (!isObject(raw)) return ["the file is not a JSON object"];
  const problems = [];
  for (const key of Object.keys(raw)) {
    if (!isComment(key) && !KNOWN_KEYS.includes(key)) problems.push(`unknown key "${key}"`);
  }
  if (raw.mode !== undefined && raw.mode !== "report" && raw.mode !== "enforce") {
    problems.push('"mode" must be "report" or "enforce"');
  }

  if (raw.embeds !== undefined && !Array.isArray(raw.embeds)) problems.push('"embeds" must be a list');
  for (const entry of Array.isArray(raw.embeds) ? raw.embeds : []) {
    if (typeof entry === "string") {
      if (!Object.hasOwn(PROVIDERS, entry)) {
        problems.push(`"${entry}" is no known provider; known are ${Object.keys(PROVIDERS).join(", ")}`);
      }
      continue;
    }
    if (!isObject(entry)) {
      problems.push('an entry in "embeds" is neither a provider name nor an object');
      continue;
    }
    const name = `"${String(entry.origin)}"`;
    const wrong = originProblem(entry.origin);
    if (wrong) problems.push(`${name} ${wrong}`);
    for (const key of Object.keys(entry)) {
      if (!isComment(key) && !ENTRY_KEYS.includes(key)) problems.push(`${name} has an unknown key "${key}"`);
    }
    if (!Array.isArray(entry.for) || entry.for.length === 0) {
      problems.push(`${name} does not say what it is "for" (${Object.keys(USES).join(", ")})`);
    } else {
      for (const use of entry.for) {
        if (!Object.hasOwn(USES, use)) problems.push(`${name} is "for" an unknown use: ${String(use)}`);
      }
    }
    if (entry.permissions !== undefined) {
      const list = Array.isArray(entry.permissions) ? entry.permissions : [entry.permissions];
      for (const permission of list) {
        if (!PERMISSIONS.includes(permission)) {
          problems.push(`${name} asks for "${String(permission)}"; possible are ${PERMISSIONS.join(", ")}`);
        }
      }
    }
  }

  if (raw.embeddedBy !== undefined && !Array.isArray(raw.embeddedBy)) {
    problems.push('"embeddedBy" must be a list');
  }
  for (const origin of Array.isArray(raw.embeddedBy) ? raw.embeddedBy : []) {
    const wrong = originProblem(origin);
    if (wrong) problems.push(`"embeddedBy": "${String(origin)}" ${wrong}`);
  }
  return problems;
}

/**
 * @typedef {{
 *   mode: "report" | "enforce",
 *   sources: Record<EmbedUse, string[]>,
 *   permissions: Record<string, string[]>,
 *   embeddedBy: string[],
 * }} EmbedConfig
 */

/**
 * The config, resolved to addresses.
 *
 * A file with any problem counts as the closed default as a whole: half of
 * what somebody was writing is worse than none of it.
 *
 * @param {any} raw
 * @returns {EmbedConfig}
 */
export function embedConfigFrom(raw) {
  /** @type {Record<EmbedUse, string[]>} */
  const sources = { frame: [], script: [], style: [], image: [], media: [], connect: [], font: [] };
  /** @type {Record<string, string[]>} */
  const permissions = {};
  if (embedProblems(raw).length > 0) return { mode: "report", sources, permissions, embeddedBy: [] };

  const add = (/** @type {string[]} */ list, /** @type {string} */ value) => {
    if (!list.includes(value)) list.push(value);
  };
  for (const entry of raw.embeds ?? []) {
    if (typeof entry === "string") {
      for (const [use, origins] of Object.entries(PROVIDERS[entry].sources)) {
        for (const origin of origins) add(sources[/** @type {EmbedUse} */ (use)], origin);
      }
      continue;
    }
    for (const use of entry.for) add(sources[/** @type {EmbedUse} */ (use)], entry.origin);
    for (const permission of entry.permissions ?? []) add((permissions[permission] ??= []), entry.origin);
  }
  return { mode: raw.mode ?? "report", sources, permissions, embeddedBy: [...(raw.embeddedBy ?? [])] };
}

/**
 * Who may frame this page. Under /embed that is always the app itself too, so a
 * page of its own can show a preview of what the other website will show.
 *
 * @param {EmbedConfig} config
 * @param {string} pathname
 */
export function frameAncestors(config, pathname) {
  return isEmbeddablePath(pathname)
    ? ["frame-ancestors 'self'", ...config.embeddedBy].join(" ")
    : "frame-ancestors 'none'";
}

export const REPORT_PATH = "/api/csp-report";

/**
 * The whole policy for one response.
 *
 * Three choices that look like gaps and are not:
 *
 *  · `style-src 'unsafe-inline'`: React and Radix write `style` attributes, and
 *    a nonce does not cover an attribute. A style cannot run code.
 *  · No `form-action`: Chromium applies it to where a form REDIRECTS as well, so
 *    without JavaScript the buy button on /plans, which answers with a redirect
 *    to the Digistore24 checkout, would stop working.
 *  · `'unsafe-eval'` under `next dev` only: React's development build needs it,
 *    and a built app never gets it.
 *
 * @param {{ config: EmbedConfig, nonce: string, pathname: string, devServer: boolean, media?: string[] }} input
 */
export function contentSecurityPolicy({ config, nonce, pathname, devServer, media = [] }) {
  const { sources } = config;
  const rule = (/** @type {string} */ name, /** @type {(string | false)[]} */ ...values) =>
    `${name} ${[...new Set(values.filter(Boolean))].join(" ")}`;
  return [
    "default-src 'self'",
    rule("script-src", "'self'", `'nonce-${nonce}'`, devServer && "'unsafe-eval'", ...sources.script),
    rule("style-src", "'self'", "'unsafe-inline'", ...sources.style),
    rule("img-src", "'self'", "data:", "blob:", ...media, ...sources.image),
    rule("media-src", "'self'", "blob:", ...media, ...sources.media),
    rule("font-src", "'self'", "data:", ...sources.font),
    rule("connect-src", "'self'", ...media, ...sources.connect),
    rule("frame-src", "'self'", ...sources.frame),
    "object-src 'none'",
    "base-uri 'self'",
    frameAncestors(config, pathname),
    `report-uri ${REPORT_PATH}`,
  ].join("; ");
}

/**
 * The Permissions-Policy value. Empty lists refuse a feature to everybody; an
 * entry that asks for one gets it lent to its own address and to nobody else.
 *
 * @param {EmbedConfig} config
 */
export function permissionsPolicy(config) {
  const features = PERMISSIONS.map((feature) => {
    const origins = config.permissions[feature] ?? [];
    return origins.length === 0
      ? `${feature}=()`
      : `${feature}=(self ${origins.map((origin) => `"${origin}"`).join(" ")})`;
  });
  return [...features, "payment=()"].join(", ");
}

/**
 * What is enforced in every mode, because it cannot break a page: who may frame
 * it, no plugins, no foreign <base>. `next.config.ts` sends it on every response,
 * and where the proxy sends the whole policy below, that one replaces it.
 *
 * @param {EmbedConfig} config
 * @param {string} pathname
 */
export function floorPolicy(config, pathname) {
  return `object-src 'none'; base-uri 'self'; ${frameAncestors(config, pathname)}`;
}

/**
 * The headers `proxy.ts` puts on one page response.
 *
 * ⚠️ In report mode it sends NO enforced policy of its own. Next reads the nonce
 * for its scripts out of the headers the proxy answers with, the enforced one
 * first, so a small policy without a nonce beside the reported one left every
 * script unmarked: each page reported itself, and the way to `enforce` never got
 * clean. Measured in a built app; nothing looks wrong in `next dev`.
 *
 * @param {{ config: EmbedConfig, nonce: string, pathname: string, devEnvironment: boolean, devServer: boolean, media?: string[] }} input
 * @returns {Record<string, string>}
 */
export function policyHeaders(input) {
  const blocks = input.devEnvironment || input.config.mode === "enforce";
  return {
    "Permissions-Policy": permissionsPolicy(input.config),
    [blocks ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only"]: contentSecurityPolicy(input),
  };
}
