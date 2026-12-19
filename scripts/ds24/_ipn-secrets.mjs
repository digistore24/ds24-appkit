// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The decisions behind `node run.mjs ds24-ipn-secrets`, without the I/O —
// `_ipn-secrets.test.ts` holds them. The command is `ipn-secrets.mjs`.
import { existsSync, readFileSync } from "node:fs";

import { shaSign } from "./_ipn-simulate.mjs";

/**
 * The Digistore24 values a deployed app needs (docs/DEPLOY.md → Connecting
 * Digistore24): the API key — ONE per account, the same in every environment —
 * and the IPN passphrase and domain id, which are per environment.
 */
export const HOST_KEYS = ["DIGISTORE_API_KEY", "DIGISTORE_IPN_PASSPHRASE", "DIGISTORE_IPN_DOMAIN_ID"];

/** Where this machine's .env keeps the value the host stores as `key`. */
export function sourceKey(key, target) {
  return key === "DIGISTORE_API_KEY" ? key : `${key}_${target.toUpperCase()}`;
}

/**
 * What to put at the host for `target` ("prod" | "staging"), read from the
 * reference copies `ds24-sync --env <target>` left in THIS machine's .env
 * (`…_PROD` / `…_STAGING`), plus the app's address there.
 */
export function hostSecrets(env, target) {
  const suffix = `_${target.toUpperCase()}`;
  const values = {};
  const missing = [];
  for (const key of HOST_KEYS) {
    const value = env[sourceKey(key, target)];
    if (value) values[key] = value;
    else missing.push(sourceKey(key, target));
  }
  const appUrl = env[`APP_URL${suffix}`] || null;
  if (!appUrl) missing.push(`APP_URL${suffix}`);
  return { values, missing, appUrl };
}

/**
 * The CLI call that stores the values at the host — or null where this
 * template knows no safe one-liner (Render, DigitalOcean: dashboard or spec).
 * Both calls below redeploy by default (Railway: unless `--skip-deploys`;
 * Fly: unless `--stage`), which is the point: the running app reads secrets
 * at start.
 */
export function hostCommand(host, values) {
  const pairs = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  if (host === "railway") return { command: "railway", args: ["variables", ...pairs.flatMap((p) => ["--set", p])] };
  if (host === "fly") return { command: "flyctl", args: ["secrets", "set", ...pairs] };
  return null;
}

/** The Fly app this folder deploys, from fly.toml — or null. */
export function flyAppName(cwd = ".") {
  const file = `${cwd}/fly.toml`;
  if (!existsSync(file)) return null;
  const match = readFileSync(file, "utf8").match(/^\s*app\s*=\s*["']([^"']+)["']/m);
  return match ? match[1] : null;
}

/**
 * A signed `connection_test`, the event Digistore24's own "test connection"
 * sends. The app answers it BEFORE anything is written beyond one log row
 * (app/api/ipn/route.ts), and its answer tells the three states apart:
 * no passphrase at the host, a different one, or the right one.
 */
export function connectionTest(passphrase) {
  const message = { event: "connection_test", api_mode: "test" };
  return { ...message, sha_sign: shaSign(message, passphrase) };
}

/** The app's answer to that test, as one of five verdicts. */
export function probeVerdict(status, body) {
  const text = String(body ?? "").trim();
  if (status === 200 && text === "OK") return "ok";
  if (status === 403 && /not configured/i.test(text)) return "missing";
  if (status === 403 && /invalid signature/i.test(text)) return "mismatch";
  if (status === 0) return "unreachable";
  return "other";
}

export const VERDICT_TEXT = {
  ok: "the app accepts Digistore24's signature — purchases will unlock access",
  missing: "the app has NO passphrase yet (or still runs the old deploy)",
  mismatch: "the app has a DIFFERENT passphrase (or still runs the old deploy)",
  unreachable: "the app does not answer at that address",
  other: "the app answered something unexpected",
};
