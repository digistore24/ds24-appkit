// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// 🚨 The pure half of the setup surface. No I/O, no database, no `process.env`
// read that is not handed in — everything here is a function of its arguments,
// so every rule that matters can be tested without a running app.
//
// What lives here is the part of the surface that is a DECISION rather than a
// query: which refusals exist, what an environment claim may say, how a CALL is
// hashed so plan and apply cannot disagree — its input and, at the one door that
// carries a payload, those bytes — what a tool's name may be, and what a schema
// accepts. `manage.ts` does the writing; `guard.ts` asks these
// questions in order.

// Still here for `payloadDigest()` and `canonicalCallHash()` below, which hash
// a call rather than a key — a different question with a different reason to
// change, and deliberately not moved into `key.mjs`.
import { createHash } from "node:crypto";
import { SETUP_KEY_BODY_CHARS, SETUP_KEY_PREFIX as KEY_PREFIX, hashSetupKey } from "./key.mjs";
import type { AppEnv } from "@/lib/env-guard";
import type { SchemaProperty, ToolSchema } from "./types";

// ── refusals ────────────────────────────────────────────────────────────────

/**
 * The ONE refusal vocabulary for this surface (AD-95).
 *
 * A module tool refuses with a code from here and never from its own manifest
 * `errorCodes` export, which stays what it has always been: the member-facing
 * vocabulary `i18n/messages.test.ts` walks. Two lawful vocabularies for one
 * caller is two things to match on, and the caller here is a program.
 *
 * Deliberately NOT in the i18n registry, exactly as `/api/v1` decided: these
 * are English codes for a machine, and `detail` is a courtesy for whoever is
 * reading a terminal. Appended to, never renamed.
 */
export const SETUP_ERROR_CODES = [
  "setupDisabled",
  "badRequest",
  "unauthorized",
  "notOwner",
  "envUnset",
  "envMismatch",
  "rateLimited",
  "unknownTool",
  "destructiveRefused",
  "ownerPromotionRefused",
  "confirmationRequired",
  "confirmationInvalid",
  "notFound",
  "conflict",
  "internal",
] as const;

export type SetupErrorCode = (typeof SETUP_ERROR_CODES)[number];

const STATUS_FOR: Record<SetupErrorCode, number> = {
  // 404 and not 403: while the surface is off it does not exist, and from
  // outside that is deliberately indistinguishable from never having been
  // built. `node run.mjs setup-check` is what tells the two apart.
  setupDisabled: 404,
  badRequest: 400,
  unauthorized: 401,
  notOwner: 403,
  // 500, because this is the app misconfigured rather than the caller wrong:
  // a deployed host with no APP_ENV is broken, and saying 400 would point the
  // finger at the request.
  envUnset: 500,
  envMismatch: 409,
  rateLimited: 429,
  unknownTool: 404,
  destructiveRefused: 403,
  ownerPromotionRefused: 403,
  confirmationRequired: 428,
  confirmationInvalid: 403,
  notFound: 404,
  conflict: 409,
  internal: 500,
};

export function setupErrorStatus(code: SetupErrorCode): number {
  return STATUS_FOR[code];
}

/**
 * A guard refusal, on the wire.
 *
 * The dividing line AD-95 draws: a refusal from the GUARD is an HTTP status
 * with `{ error, detail }` — the caller never got in — and the MCP server turns
 * it into a JSON-RPC error. A refusal from a tool that RAN is a normal result
 * carrying the code, because the call succeeded and the answer was no. That is
 * also the line `setup_audit` records as `refused` versus an outcome.
 */
export function setupError(
  code: SetupErrorCode,
  detail?: string,
  headers: Record<string, string> = {},
): Response {
  // 🚨 `setupDisabled` answers with NO BODY, and that is the difference between
  // claiming indistinguishability and having it.
  //
  // While the surface is off it is supposed to look exactly like a route that
  // was never built. A JSON body reading `{"error":"setupDisabled"}` says the
  // opposite out loud: it tells an outsider that this app HAS a setup surface
  // and that it is merely switched off — which is an invitation to come back,
  // and a hint about which door to work on. Found by curling the endpoint
  // rather than by reading the code, which is why the endpoint gets curled.
  //
  // The operator loses nothing: they ask `node run.mjs setup-check`, where they
  // are already authenticated by having a shell.
  if (code === "setupDisabled") {
    return new Response(null, { status: 404, headers });
  }
  return Response.json(detail ? { error: code, detail } : { error: code }, {
    status: STATUS_FOR[code],
    headers,
  });
}

// ── the environment ─────────────────────────────────────────────────────────

/** The closed set. Not `prod`, not `dev`, not `PRODUCTION`. */
export const APP_ENVS = ["development", "staging", "production"] as const;

/**
 * The environment the CALLER claims to be addressing — validated, never
 * normalised (AD-76).
 *
 * 🚨 This must not go through `appEnv()`, and the reason is the whole point of
 * the check. That function maps every unknown string to `"production"`, which
 * is right for reading our own configuration — a typo in a deployment should
 * yield the strictest environment — and catastrophic for reading a claim:
 * `appEnv("banana") === "production"` is true, so a garbled claim would MATCH
 * on a production host and be waved through. Validating a claim and
 * normalising a value are opposite acts.
 */
export function parseEnvClaim(value: unknown): AppEnv | null {
  return typeof value === "string" && (APP_ENVS as readonly string[]).includes(value)
    ? (value as AppEnv)
    : null;
}

/**
 * The server's own environment, refusing the empty case (AD-76).
 *
 * `appEnv("")` returns `"development"` (`lib/env-guard.ts`), which is correct
 * everywhere else — somebody who never wrote the variable is somebody on a
 * laptop. Here it is not: a deployed host whose `APP_ENV` never made it into
 * the secrets would be handed every relaxation this surface grants DEV,
 * including AD-92's owner promotion. So "unset" is a third state, and it is the
 * dangerous one.
 */
export { serverEnv } from "@/lib/env-guard";

/** DEV is the only environment with relaxations, and only when it says so. */
export function isDev(env: AppEnv): boolean {
  return env === "development";
}

// ── the key ─────────────────────────────────────────────────────────────────

/**
 * Its own audience and its own marker (AD-77).
 *
 * A credential must not widen by being pasted somewhere else, which is why this
 * surface gets a prefix of its own rather than reusing the API module's
 * `ds24api_`. The prefix is checked before any query, so a key wearing a
 * foreign marker never becomes a database round trip.
 *
 * ⚠️ **Re-exported from `./key.mjs`, not declared here.** Two command-line
 * scripts mint keys and neither can import a `.ts`, so the arithmetic lives in
 * a `.mjs` both sides read — the `lib/ai/task-rules.mjs` ↔ `lib/ai/tasks.ts`
 * split, for the reason that file states: one implementation, not two that
 * agree today. Changing the prefix or the byte count in one copy used to mint
 * keys that verify against that reader and are refused by the other, with no
 * error anybody could trace back.
 */
export { SETUP_KEY_PREFIX, SETUP_KEY_BYTES } from "./key.mjs";

// 🚨 Built from `SETUP_KEY_BODY_CHARS`, never written out. The length of a key
// body is a CONSEQUENCE of `SETUP_KEY_BYTES`, and a literal here is how raising
// the byte count in the one place the refactor created makes this guard refuse
// every key the app mints — the whole surface answering unauthorized, with
// nothing red until somebody tries it.
const KEY_BODY = new RegExp(`^[A-Za-z0-9_-]{${SETUP_KEY_BODY_CHARS}}$`);

export function looksLikeSetupKey(value: unknown): boolean {
  if (typeof value !== "string" || !value.startsWith(KEY_PREFIX)) return false;
  return KEY_BODY.test(value.slice(KEY_PREFIX.length));
}

/** The stored form. The secret itself is shown once and never written down. */
export function hashSecret(secret: string): string {
  return hashSetupKey(secret);
}

/** `Authorization: Bearer …` → the token, or null. Case-insensitive scheme. */
export function bearerFrom(header: string | null): string | null {
  if (!header) return null;
  const match = /^bearer[ \t]+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * The caller's address, as far as this app can tell — `null` when it cannot.
 *
 * ── 🚨 What was wrong here, and it was wrong three times ───────────────────
 *
 * This used to take the **leftmost** entry of `x-forwarded-for`, and the
 * comment next to it said that was safe because "the app runs behind a proxy
 * that OVERWRITES it (Railway, Render, Fly all do)". `docs/auth-setup.md`
 * repeated the claim. **Nobody had measured it, and it is false.** Checked
 * against the vendors' own words on 2026-09-10:
 *
 *   · **Fly.io** APPENDS, documented and measured: a request sent with
 *     `X-Forwarded-For: 1.2.3.4` arrived as `1.2.3.4, <real client>, <fly ip>`.
 *     The forged entry survives, on the left, where the old code read.
 *   · **Render** APPENDS too (Cloudflare in front of their load balancer, and
 *     Cloudflare documents appending).
 *   · **DigitalOcean App Platform** does not put the client in this header at
 *     all — theirs carries the ingress server's address.
 *   · **Railway** cannot be settled: three of their own staff answers
 *     contradict each other and their docs do not mention the header.
 *
 * So the leftmost entry is exactly the part a caller writes for themselves, and
 * every meter keyed on it could be given a fresh bucket per request. That is
 * finding M-5 of the 2026-08-18 scan, and it applied to all three copies of
 * this function that existed then.
 *
 * ── The two dials, and why a HEADER is the better one ──────────────────────
 *
 * `TRUSTED_CLIENT_IP_HEADER` names a header the platform sets and a client
 * cannot forge — `fly-client-ip`, `do-connecting-ip`, `true-client-ip`. Where a
 * host offers one, that is the answer and no counting is needed. Set it and
 * this function stops reading `x-forwarded-for` at all.
 *
 * `TRUSTED_PROXY_HOPS` is the fallback: how many entries at the RIGHT end of
 * the chain were put there by infrastructure. The caller is the entry just left
 * of those, and everything further left is theirs to invent. Default 1 (one
 * trusted proxy). Per host in `docs/DEPLOY.md`.
 *
 * ⚠️ "Entries the infrastructure put there" is NOT "proxies in front of the
 * app". Fly appends the client AND its own address, so one Fly proxy is one
 * hop and the default is right there. nginx, Caddy and Traefik append the
 * client ONLY (`proxy_add_x_forwarded_for`), so behind one of those the real
 * client is the rightmost entry and the right value is 0 — with the default
 * of 1 the meter would read the entry the caller wrote. `docs/DEPLOY.md` has
 * the row and the five-minute measurement that settles it for any host.
 *
 * ⚠️ **It stays a meter, not an authentication.** Even read correctly this
 * withholds and never grants — `lib/auth/password-login.ts` makes that argument
 * and it still holds. What the fix buys is that the meter cannot be stepped
 * around for free.
 *
 * ⚠️ **It lives here, in the PURE file, and not beside its first caller.** It
 * was in `lib/setup/dispatch.ts`, which imports `./guard` → `./manage` → the
 * database. `lib/diagnostics/guard.ts` needs the same meter key and must answer
 * when the database does NOT — an unreachable Postgres is one of the failures
 * that command exists to report, so a diagnostics route that drags a driver in
 * is the one design guaranteed to be silent at the moment it matters
 * (`app/api/diagnostics/no-db.test.ts` fails the build on it). Two functions
 * that agree today is the other way to get this wrong — and there were three,
 * which is how they came to disagree. There is one, here, and
 * `lib/setup/caller-key.test.ts` walks the tree to keep it that way.
 *
 * @param headers the request's headers, or nothing
 * @param env read from, so this stays testable without touching process.env
 */
export function clientAddress(
  headers: Headers | null | undefined,
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (!headers || typeof headers.get !== "function") return null;

  // The platform's own header wins outright where there is one.
  const trusted = env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (trusted) return headers.get(trusted)?.split(",")[0]?.trim() || null;

  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (chain.length > 0) {
    // ⚠️ The EMPTY string is checked before `Number`, and that is not
    // pedantry: `Number("")` is 0, not NaN, so a variable that exists and was
    // left blank — the ordinary shape of a half-filled `.env` — would have
    // meant "read the rightmost entry", which behind one proxy is the proxy
    // itself and puts every caller into one shared bucket. Caught by
    // `lib/setup/caller-key.test.ts` while it was being written.
    const configured = env.TRUSTED_PROXY_HOPS?.trim();
    const raw = configured ? Number(configured) : NaN;
    // Missing, blank, negative or unparseable all fall back to 1.
    const hops = Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 1;
    // Never off the left end: a chain shorter than the configured hops means
    // fewer proxies appended than expected, and then the leftmost entry is the
    // best available — no worse than the old behaviour, and only in a
    // misconfiguration.
    const index = Math.max(0, chain.length - 1 - hops);
    return chain[index] ?? null;
  }

  return headers.get("x-real-ip")?.trim() || null;
}

/**
 * Who the failure meter counts against.
 *
 * ⚠️ **`"unknown"` is a shared bucket, deliberately, and it is named here so
 * nobody has to rediscover it.** Every caller this app cannot place — no
 * forwarded header at all — counts against one key. On a laptop that is right:
 * there is one caller. Behind a proxy that sets NO header it is a self-DoS
 * waiting to happen, because the first caller to trip the limit locks out
 * everybody. There is no better answer available here: a Route Handler's
 * `Request` exposes no socket, so nothing distinguishes two headerless callers.
 * The fix for that situation is `TRUSTED_CLIENT_IP_HEADER`, not a cleverer
 * fallback — and an operator who sees one shared bucket has a misconfigured
 * proxy, which is worth learning about.
 */
export function callerKey(request: Request): string {
  return clientAddress(request.headers) ?? "unknown";
}

// ── what a confirmation token is bound to ───────────────────────────────────

/**
 * The canonical form an input is hashed in (AD-78).
 *
 * 🚨 Pinned, because "normalised" is a word two implementations read
 * differently: the core hashing the raw `arguments` and a module hashing the
 * schema-applied value differ on every filled default, so a plan would issue a
 * token that the matching apply could never present. One helper, called by
 * both, and never a second spelling of it.
 *
 * Keys ascending by code unit, no whitespace, and the input is already through
 * `validateInput()` — defaults filled, unknown keys gone.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/**
 * 🚨 The digest of a payload the CALL CARRIES — the multipart door's bytes.
 *
 * Why this exists at all (A79, measured against a real STAGING app): everywhere
 * else the validated input names what will happen — an address, a room's name,
 * a manifest path a tool looks up. At `/api/setup/media` it does not. The input
 * is a `path` this app never opens, an identifier for a file on the operator's
 * own machine, and the thing that actually lands in the bucket arrives beside it
 * as bytes. So a token bound to the input alone confirmed a LABEL: a plan
 * answering `two-act.png (70 bytes) would be stored as public` was applied with
 * its own token and 584 different bytes and the app answered
 * `200 {"created":1,"detail":"stored 584 bytes as image"}`. Changing the `path`
 * invalidated the token; changing the file did not.
 *
 * ⚠️ **It is NOT `media.sha256`, and that is not a second truth of the same
 * thing.** The column on the media row is the digest of the STORED object —
 * `acceptUpload()` hashes `stripMetadata()`'s output, after the EXIF and the
 * PNG text chunks have been taken off. This is the digest of what ARRIVED at
 * the door, before any of that, and it has to be: the guard runs before the
 * tool, and the plan reported the length of exactly these bytes.
 *
 * That difference is not theoretical — measured, not argued: two PNGs differing
 * only by a `tEXt` chunk have different lengths and different sha256s, and
 * `stripMetadata()` reduces both to the SAME object with the same
 * `media.sha256`. A binding built on the media row could not have told those two
 * uploads apart. Same algorithm, different subject, different moment.
 *
 * `sha256Hex()` in `lib/media/sigv4.mjs` is the other sha256 over bytes in this
 * tree and is deliberately not borrowed: that file is the AWS signing algorithm,
 * pinned to frozen vectors, and its reason to change is Amazon's. What this
 * surface binds a token to belongs to this surface.
 */
export function payloadDigest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * What a confirmation is bound to: the validated input, and — at the one door
 * that carries a payload — the digest of that payload.
 *
 * 🚨 **The payload contributes only when there IS one**, and that clause is a
 * decision rather than an optimisation. Mixing a constant in for the doorless
 * case would change the canonical hash of EVERY tool, so every confirmation
 * outstanding at the moment of a deploy would stop matching its own apply. As
 * written, a call with no bytes hashes exactly what it hashed before this
 * existed, and the only tokens the change can invalidate are ones minted at the
 * multipart door inside the same two minutes (`CONFIRMATION_TTL_MS`).
 *
 * ⚠️ One hash and not a second column, for the reason `spendConfirmation()`
 * gives about its single refusal code: a caller who could tell "wrong input"
 * from "wrong file" apart could probe what a token was minted for. The nonce
 * row keeps its `input_hash` column and the comment there says what is in it —
 * renaming a column of a table that lives two minutes is a migration for a word.
 *
 * The separator is a literal newline, which `canonicalJson()` can never emit:
 * `JSON.stringify()` escapes one inside a string as `\n`, two characters.
 */
export function canonicalCallHash(
  input: Record<string, unknown>,
  payloadSha?: string | null,
): string {
  const canonical = canonicalJson(input);
  return createHash("sha256")
    .update(payloadSha ? `${canonical}\n${payloadSha}` : canonical, "utf8")
    .digest("hex");
}

/** How long a plan stays applicable. Short on purpose — see AD-78. */
export const CONFIRMATION_TTL_MS = 120_000;

export function confirmationExpired(issuedAt: Date, now: Date): boolean {
  return now.getTime() - issuedAt.getTime() > CONFIRMATION_TTL_MS;
}

// ── tool names ──────────────────────────────────────────────────────────────

const TOOL_NAME = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

export function isValidToolName(name: string): boolean {
  return TOOL_NAME.test(name) && name.length <= 64;
}

/**
 * A module's tool must wear its module's id (AD-80) — the rule `commands` and
 * `cronJobs` already carry, and the reason a reader of `list_modules` can see
 * at a glance which half of the app a tool came from.
 */
export function moduleToolNameProblem(moduleId: string, name: string): string | null {
  if (!isValidToolName(name)) {
    return `"${name}" is not a tool name — lower case, digits and single underscores`;
  }
  const prefix = toolPrefixOf(moduleId);
  if (!name.startsWith(`${prefix}_`)) {
    return `"${name}" must start with "${prefix}_" — a module's tools carry its id, so nobody has to guess where one came from`;
  }
  return null;
}

/**
 * The prefix a module's tools carry.
 *
 * 🚨 A hyphen becomes an underscore, and without that a module id with a hyphen
 * could have NO legal tool at all: `isValidToolName()` forbids `-`, while the
 * prefix rule demanded `acme-crm_`. `scripts/modules/manifest.mjs` allows
 * hyphens in an id expressly, and both `sqlName()` (for table names) and
 * `generate.mjs` (for the import alias) already make exactly this substitution —
 * this is the third place that needs it, and the first that did not have it.
 * The first module with a hyphen in its id would have been told to use a name
 * the other half of the rule forbids.
 */
export function toolPrefixOf(moduleId: string): string {
  return String(moduleId).replace(/-/g, "_");
}

// ── the policies that are decisions rather than checks ──────────────────────

/**
 * A destructive tool runs in DEV, or where the operator named it (AD-84).
 *
 * `allowDestructive` is a list of NAMES rather than a boolean, so switching one
 * on is a statement about one tool instead of a mood about the surface.
 */
export function mayRunDestructive(
  env: AppEnv,
  toolName: string,
  allowed: readonly string[],
): boolean {
  return isDev(env) || allowed.includes(toolName);
}

/**
 * 🚨 Nobody gets a PRIVILEGED role through this surface outside DEV (AD-92).
 *
 * The shortest path from prompt-injected text to an account takeover: the agent
 * driving these tools reads what other people wrote — community posts, a
 * member's own `name`, support mail — and a tool that can write a privileged
 * role turns any of it into an account with reach. The two-act protocol does
 * NOT close this: an autonomous agent calls plan and apply two seconds apart,
 * so the token proves the server was consulted, not that a human agreed.
 *
 * ⚠️ **`moderator` is in scope, and leaving it out was the gap.** The rule was
 * written as "nobody becomes an OWNER", which reads as the whole story because
 * `requireOwner()` refuses a moderator exactly as it refuses a member. It is
 * not: a moderator sees the rooms a group marks `moderators` and can remove
 * other people's posts (`modules/community/lib/rules.ts`). That is reach over
 * customers' words, handed out by the same injected sentence, and the argument
 * above does not get weaker for it. `member` stays open — it is the default and
 * the reason this tool exists.
 *
 * DEV is exempt because the first account there already becomes owner by itself
 * (`lib/users/bootstrap.ts`), so refusing would protect nothing and cost the
 * setup path its main job — the same shape as the development sign-in: a
 * capability that exists in exactly one environment, with the condition
 * written down rather than implied.
 */
export function mayAssignRole(env: AppEnv, role: string): boolean {
  return role === "member" || isDev(env);
}

/** A mutation needs a plan first, everywhere but DEV (AD-78). */
export function needsConfirmation(env: AppEnv, mutates: boolean): boolean {
  return mutates && !isDev(env);
}

// ── input validation (AD-94) ────────────────────────────────────────────────

export type ValidationResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; detail: string };

/**
 * JSON Schema 2020-12, the subset a setup tool may use, applied by hand.
 *
 * The coercer-with-bounds pattern `config/community.json`'s reader already
 * uses, pointed at input instead of configuration — and no dependency, because
 * the wire format already decided the language (AD-89, AD-94).
 *
 * ⚠️ Unknown keys are REJECTED, not dropped. A tool argument is written by a
 * model, and silently ignoring a field it believed in is how a caller comes to
 * think it asked for something it did not.
 */
export function validateInput(schema: ToolSchema, raw: unknown): ValidationResult {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, detail: "input must be an object" };
  }
  const input = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(schema.properties, key)) {
      return { ok: false, detail: `unknown field "${key}"` };
    }
  }

  for (const [key, property] of Object.entries(schema.properties)) {
    const present = Object.hasOwn(input, key) && input[key] !== undefined;
    if (!present) {
      if (property.default !== undefined) out[key] = property.default;
      else if (schema.required?.includes(key)) {
        return { ok: false, detail: `"${key}" is required` };
      }
      continue;
    }
    const problem = checkValue(key, property, input[key]);
    if (problem) return { ok: false, detail: problem };
    out[key] = input[key];
  }

  return { ok: true, value: out };
}

function checkValue(key: string, property: SchemaProperty, value: unknown): string | null {
  const { type } = property;

  if (type === "array") {
    if (!Array.isArray(value)) return `"${key}" must be an array`;
    if (property.items) {
      for (const [i, item] of value.entries()) {
        const problem = checkValue(`${key}[${i}]`, property.items, item);
        if (problem) return problem;
      }
    }
    return null;
  }

  if (type === "object") {
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? null
      : `"${key}" must be an object`;
  }

  if (type === "boolean") {
    return typeof value === "boolean" ? null : `"${key}" must be true or false`;
  }

  if (type === "number" || type === "integer") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return `"${key}" must be a number`;
    }
    if (type === "integer" && !Number.isInteger(value)) {
      return `"${key}" must be a whole number`;
    }
    if (property.minimum !== undefined && value < property.minimum) {
      return `"${key}" must be at least ${property.minimum}`;
    }
    if (property.maximum !== undefined && value > property.maximum) {
      return `"${key}" must be at most ${property.maximum}`;
    }
    return enumProblem(key, property, value);
  }

  if (typeof value !== "string") return `"${key}" must be a string`;
  if (property.minLength !== undefined && value.length < property.minLength) {
    return `"${key}" must be at least ${property.minLength} character(s)`;
  }
  if (property.maxLength !== undefined && value.length > property.maxLength) {
    return `"${key}" must be at most ${property.maxLength} character(s)`;
  }
  return enumProblem(key, property, value);
}

function enumProblem(
  key: string,
  property: SchemaProperty,
  value: string | number,
): string | null {
  if (!property.enum) return null;
  return property.enum.includes(value)
    ? null
    : `"${key}" must be one of: ${property.enum.join(", ")}`;
}
