#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The last step of wiring Digistore24 to a deployed app: get the API key and
// the IPN secrets to the host, and prove the live app accepts Digistore24's signature.
//
//   node run.mjs ds24-ipn-secrets --env prod                     # plan: which keys, which host
//   node run.mjs ds24-ipn-secrets --env prod --host render --apply
//        [--service <name|srv-…>]                  # Render, over its API (RENDER_API_KEY in .env)
//   node run.mjs ds24-ipn-secrets --env prod --apply --set-command "mycli env set {key}={value}"
//                                                  # ANY host with a CLI: run once per key
//   node run.mjs ds24-ipn-secrets --env prod --to-file .dev/host-secrets.env
//                                                  # ANY host: the three lines, for its dashboard
//   node run.mjs ds24-ipn-secrets --env prod --check            # only the proof, for any host
//   [--url https://…]  the live address, instead of APP_URL_PROD / APP_URL_STAGING
//
// Why it exists (field report 2026-11): `ds24-sync --env prod` writes the
// passphrase and the domain id into THIS machine's .env as `…_PROD` reference
// copies; the deployed app needs them as UNSUFFIXED secrets at its host, and
// until then it rejects every IPN — "paid, but nothing happened". Copying the
// values into a dashboard was the hardest step for one customer, and nothing
// said whether it had worked.
//
// Render is the one host the guidance names (docs/DEPLOY.md), so it is the one
// built in. Every other host is reached by what the caller says on the command
// line — a CLI template or a file — and nothing here knows its name.
//
// 🚨 No value is ever printed — keys only. The check proves the secret arrived
// by its EFFECT: a connection test signed with the local copy is accepted by
// the live app only if the host holds the same passphrase.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import "../lib/env.mjs";
import { flagsFrom } from "../lib/args.mjs";
import { capture } from "../lib/proc.mjs";
import { recordProof } from "../dev/proofs.mjs";
import { urlOrigin } from "../../lib/auth/auth-url.mjs";
import {
  HOST_KEYS,
  VERDICT_TEXT,
  connectionTest,
  deployState,
  envFileText,
  hostSecrets,
  pickRenderService,
  probeVerdict,
  renderCalls,
  setCommandCalls,
  sourceKey,
} from "./_ipn-secrets.mjs";

const argv = process.argv.slice(2);
const flagOf = flagsFrom(argv);
const apply = argv.includes("--apply") && !argv.includes("--dry-run");
const checkOnly = argv.includes("--check");
const target = flagOf("env") ?? "prod";
const host = flagOf("host");
const setCommand = flagOf("set-command");
const envFile = flagOf("to-file");
const WAIT_MS = 10 * 60_000;
const STEP_MS = 10_000;
// RENDER_API_URL points it at a stand-in for a test; nothing else sets it.
const RENDER_API = process.env.RENDER_API_URL || "https://api.render.com";

if (!["prod", "staging"].includes(target)) {
  stop(`--env is "prod" or "staging" — the environment whose HOST gets the secrets.`, 2);
}
if (host && host !== "render") {
  stop(
    `--host ${host}: only Render is built in. For any other host say HOW on the command line:\n` +
      `  --set-command "<its CLI> … {key}={value}"   (run once per key, no shell)\n` +
      `  --to-file <path>                           (the three lines, for its dashboard)`,
    2,
  );
}
if ([host, setCommand, envFile].filter(Boolean).length > 1) {
  stop("choose ONE way to the host: --host render, --set-command or --to-file.", 2);
}

const { values, missing, appUrl } = hostSecrets(process.env, target, { url: flagOf("url") });
if (missing.length > 0) {
  stop(
    `not in .env: ${missing.join(", ")}. They come from \`node run.mjs ds24-sync --env ${target}\` ` +
      `(APP_URL_${target.toUpperCase()} you set yourself before that run, or pass --url).`,
  );
}
const origin = urlOrigin(appUrl);
if (!origin || !origin.startsWith("https://")) stop("the live address must be the app's https address.");

if (checkOnly) {
  process.exit((await waitForAcceptance({ once: true })) ? 0 : 1);
}

console.log(`${apply ? "→" : "PLAN —"} the ${target.toUpperCase()} app at ${origin}`);
console.log(`  keys:  ${HOST_KEYS.join(", ")}  (values from ${HOST_KEYS.map((k) => sourceKey(k, target)).join(", ")})`);

// ── a file, for a host that only takes a pasted or uploaded .env ───────────
if (envFile) {
  mkdirSync(dirname(envFile), { recursive: true });
  try {
    // `wx`: only a NEW file gets the mode. An existing one would keep its own,
    // readable by everybody on this machine — or be somebody's .env.
    writeFileSync(envFile, envFileText(values), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    stop(`${envFile} is already there — nothing was written. Delete it, or name another file.`, 2);
  }
  console.log(`✓ written: ${envFile} — the three lines, for the host's environment settings.`);
  console.log(
    "  Paste or upload them there, redeploy, and DELETE the file: it holds the live passphrase.\n" +
      `  Keep it out of git (.dev/ is ignored). Then: node run.mjs ds24-ipn-secrets --env ${target} --check`,
  );
  process.exit(0);
}

// ── neither built in nor described: the manual way ────────────────────────
if (!host && !setCommand) {
  console.log(
    "  Set these at the host — the VALUES are in this machine's .env:\n" +
      HOST_KEYS.map((key) => `    ${key}  ←  the value of ${sourceKey(key, target)}`).join("\n") +
      "\n  or let this command do it:\n" +
      "    --host render --apply                       Render (RENDER_API_KEY in .env)\n" +
      '    --set-command "<CLI> … {key}={value}" --apply   any host with a CLI\n' +
      "    --to-file <path>                           any host with a dashboard\n" +
      `  then redeploy, and: node run.mjs ds24-ipn-secrets --env ${target} --check`,
  );
  process.exit(0);
}

// ── a CLI template, for any host ───────────────────────────────────────────
if (setCommand) {
  let calls;
  try {
    calls = setCommandCalls(setCommand, values);
  } catch (error) {
    stop(error.message, 2);
  }
  console.log(`  via:   ${setCommand}  (once per key, no shell)`);
  if (!apply) {
    console.log(`\n  Nothing was changed. Check that this command writes to the ${target} app, then add --apply.`);
    process.exit(0);
  }
  for (const call of calls) {
    const result = await capture(call.command, call.args, { timeout: 120_000 });
    if (result.code !== 0) {
      // stderr can echo the command line — never print a line carrying a value.
      const reason = firstSafeLine(result.stderr || result.stdout);
      stop(`${call.command} refused ${call.key} (exit ${result.code})${reason ? `: ${reason}` : ""}.`);
    }
    console.log(`✓ set: ${call.key}`);
  }
  console.log("  If your host does not redeploy on a changed variable by itself, redeploy now — this waits.");
  process.exit((await waitForAcceptance({ once: false })) ? 0 : 1);
}

// ── Render, over its API ────────────────────────────────────────────────────
const apiKey = process.env.RENDER_API_KEY?.trim();
if (!apiKey) {
  stop(
    "--host render needs RENDER_API_KEY in .env — create one at https://dashboard.render.com/u/settings?add-api-key " +
      "(permissions: services read, environment variables write, deploys run) and put the line into .env yourself.",
  );
}
const listed = await render("GET", "/v1/services?type=web_service&limit=100");
const picked = pickRenderService(listed.body, flagOf("service"));
if (picked.error) {
  const names = picked.names.length ? ` Web services there: ${picked.names.join(", ")}.` : "";
  stop(
    picked.error === "notFound"
      ? `no Render service "${flagOf("service")}".${names}`
      : picked.error === "none"
        ? "this Render workspace has no web service yet — create it first (render.yaml, New → Blueprint)."
        : `several web services — say which: --service <name>.${names}`,
    2,
  );
}
const service = picked.service;
console.log(`  host:  Render — service "${service.name}" (${service.id})${service.dashboardUrl ? ` ${service.dashboardUrl}` : ""}`);
console.log("  then:  one deploy (Render applies changed variables only on the next deploy), then the signed check");
if (!apply) {
  console.log(
    `\n  Nothing was changed. Check that this service IS the ${target} app — writing the ${target}\n` +
      "  passphrase into another service breaks that service's IPNs. Then add --apply.",
  );
  process.exit(0);
}

let deployId = null;
for (const call of renderCalls(service.id, values)) {
  const result = await render(call.method, call.path, call.body);
  if (!result.ok) {
    stop(`Render refused ${call.key ?? "the deploy"} (HTTP ${result.status}). Nothing after it was sent.`);
  }
  if (call.key) console.log(`✓ set at Render: ${call.key}`);
  else deployId = result.body?.id ?? null;
}
console.log(`✓ deploy started${deployId ? ` (${deployId})` : ""} — waiting for it to go live`);
if (!(await waitForRenderDeploy(service.id, deployId))) process.exit(1);
process.exit((await waitForAcceptance({ once: false })) ? 0 : 1);

// ── helpers ────────────────────────────────────────────────────────────────

async function render(method, path, body) {
  try {
    const response = await fetch(`${RENDER_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* a body that is not JSON carries nothing we read */
    }
    if (response.status === 401 || response.status === 403) {
      stop(`Render answered ${response.status} — the API key is wrong, or lacks the permission for this call.`);
    }
    return { ok: response.ok, status: response.status, body: parsed };
  } catch {
    stop("Render's API did not answer (network). Nothing is known to have changed — run it again.");
  }
}

async function waitForRenderDeploy(serviceId, id) {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const path = id
      ? `/v1/services/${encodeURIComponent(serviceId)}/deploys/${encodeURIComponent(id)}`
      : `/v1/services/${encodeURIComponent(serviceId)}/deploys?limit=1`;
    const result = await render("GET", path);
    const deploy = id ? result.body : result.body?.[0]?.deploy;
    const state = deployState(deploy?.status);
    if (state === "live") {
      console.log("✓ the deploy is live");
      return true;
    }
    if (state === "failed") {
      console.error(`✗ the deploy ended as "${deploy.status}" — read its log in the Render dashboard. The variables ARE set.`);
      return false;
    }
    if (Date.now() >= deadline) {
      console.error("✗ the deploy is not live after 10 minutes — look at it in the Render dashboard, then --check.");
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
}

async function waitForAcceptance({ once }) {
  const url = `${origin}/api/ipn`;
  const body = new URLSearchParams(connectionTest(values.DIGISTORE_IPN_PASSPHRASE)).toString();
  const deadline = Date.now() + (once ? 0 : WAIT_MS);
  let verdict = "unreachable";
  for (;;) {
    let status = 0;
    let text = "";
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(15_000),
      });
      status = response.status;
      text = await response.text();
    } catch {
      /* unreachable — a redeploy in progress looks exactly like this */
    }
    verdict = probeVerdict(status, text);
    if (verdict === "ok") {
      // What `journey` shows as "tested" for going live (scripts/dev/proofs.mjs).
      if (target === "prod") recordProof("live-ipn-prod");
      console.log(`✓ ${url}: ${VERDICT_TEXT.ok}`);
      console.log(
        "  Last proof, at Digistore24: \"Test connection\" on the IPN, then one real test purchase (docs/deploy-runbook.md).",
      );
      return true;
    }
    if (Date.now() >= deadline) break;
    console.log(`  … ${VERDICT_TEXT[verdict]} — checking again in ${STEP_MS / 1000} s`);
    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }
  console.error(`✗ ${url}: ${VERDICT_TEXT[verdict]}.`);
  if (verdict === "missing" || verdict === "mismatch") {
    console.error(
      `  The host does not hold the passphrase from DIGISTORE_IPN_PASSPHRASE_${target.toUpperCase()}. ` +
        "Check the secret's NAME there (no suffix), redeploy, and check again.",
    );
  }
  return false;
}

/** The first non-empty output line that carries no `=` — so no `KEY=value` ever reaches the terminal. */
function firstSafeLine(text) {
  const line = String(text || "")
    .split(/\r?\n/)
    .find((l) => l.trim() && !/=/.test(l) && !Object.values(values).some((v) => v && l.includes(v)));
  return line ? line.trim() : "";
}

function stop(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}
