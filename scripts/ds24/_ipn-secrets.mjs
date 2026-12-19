// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The decisions behind `node run.mjs ds24-ipn-secrets`, without the I/O —
// `_ipn-secrets.test.ts` holds them. The command is `ipn-secrets.mjs`.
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
 * (`…_PROD` / `…_STAGING`), plus the app's address there — or `url` when the
 * caller named it on the command line (`--url`).
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} target
 * @param {{ url?: string | null }} [options]
 */
export function hostSecrets(env, target, { url = null } = {}) {
  const suffix = `_${target.toUpperCase()}`;
  const values = {};
  const missing = [];
  for (const key of HOST_KEYS) {
    const value = env[sourceKey(key, target)];
    if (value) values[key] = value;
    else missing.push(sourceKey(key, target));
  }
  const appUrl = url || env[`APP_URL${suffix}`] || null;
  if (!appUrl) missing.push(`APP_URL${suffix}`);
  return { values, missing, appUrl };
}

// ── Three ways to the host, and the host is never named in this file except
// Render, the one docs/DEPLOY.md recommends. Every other host is reached by
// what the CALLER says on the command line. ─────────────────────────────────

/**
 * Split a `--set-command` template into argv — whitespace separates, single or
 * double quotes group — WITHOUT a shell: the values never pass through one, so
 * nothing in a passphrase can be interpreted.
 */
export function splitTemplate(template) {
  const out = [];
  let current = "";
  let quote = null;
  let started = false;
  for (const ch of String(template)) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) out.push(current);
      current = "";
      started = false;
    } else {
      current += ch;
      started = true;
    }
  }
  if (quote) throw new Error("the --set-command template has an unclosed quote");
  if (started) out.push(current);
  return out;
}

/**
 * One call per key from a template such as `railway variables --set {key}={value}`
 * or `fly secrets set {key}={value}`. Both placeholders are required: without
 * `{value}` nothing would be set, and without `{key}` all three values would land
 * under one name.
 *
 * @returns {{ key: string, command: string, args: string[] }[]}
 */
export function setCommandCalls(template, values) {
  if (!/\{value\}/.test(template) || !/\{key\}/.test(template)) {
    throw new Error('the --set-command template needs both {key} and {value}, e.g. "mycli env set {key}={value}"');
  }
  const tokens = splitTemplate(template);
  if (tokens.length === 0 || /\{(key|value)\}/.test(tokens[0])) {
    throw new Error("the --set-command template has to start with the program to run");
  }
  return Object.entries(values).map(([key, value]) => {
    const fill = (token) => token.replaceAll("{key}", key).replaceAll("{value}", value);
    const [command, ...args] = tokens.map(fill);
    return { key, command, args };
  });
}

/** The three lines for a host that only takes a pasted or uploaded .env. */
export function envFileText(values) {
  return `${Object.entries(values).map(([key, value]) => `${key}=${value}`).join("\n")}\n`;
}

/**
 * Render (https://api-docs.render.com): the calls that set each key ON ITS OWN
 * path — 🚨 never `PUT /env-vars` without a key, which REPLACES every variable
 * the service has — and then one deploy, because Render applies changed
 * variables only on the next deploy, never by itself.
 */
export function renderCalls(serviceId, values) {
  const service = `/v1/services/${encodeURIComponent(serviceId)}`;
  return [
    ...Object.entries(values).map(([key, value]) => ({
      key,
      method: "PUT",
      path: `${service}/env-vars/${encodeURIComponent(key)}`,
      body: { value },
    })),
    { key: null, method: "POST", path: `${service}/deploys`, body: {} },
  ];
}

/**
 * Which service to write to, from `GET /v1/services` (`[{ cursor, service }]`):
 * the one named `wanted` (exact name or `srv-…` id), or — with nothing named —
 * the only web service there is. Anything else is a question for the caller,
 * never a guess: writing the PROD passphrase into another service breaks that one.
 */
export function pickRenderService(items, wanted) {
  const services = (items ?? []).map((item) => item?.service ?? item).filter((svc) => svc?.id);
  const web = services.filter((svc) => !svc.type || svc.type === "web_service");
  if (wanted) {
    const hit = services.find((svc) => svc.id === wanted || svc.name === wanted);
    return hit ? { service: hit } : { error: "notFound", names: web.map((svc) => svc.name) };
  }
  if (web.length === 1) return { service: web[0] };
  return { error: web.length === 0 ? "none" : "several", names: web.map((svc) => svc.name) };
}

/** A Render deploy status as live / failed / pending. */
export function deployState(status) {
  if (status === "live") return "live";
  if (/_failed$/.test(String(status)) || status === "canceled" || status === "deactivated") return "failed";
  return "pending";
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
