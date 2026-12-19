#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The last step of wiring Digistore24 to a deployed app: get the API key and
// the IPN secrets to the host, and prove the live app accepts Digistore24's signature.
//
//   node run.mjs ds24-ipn-secrets --env prod            # plan: where, which keys
//   node run.mjs ds24-ipn-secrets --env prod --apply    # set them (Railway, Fly), then check
//   node run.mjs ds24-ipn-secrets --env prod --check    # only the check, for any host
//   [--host railway|fly]  when the folder is linked to both or neither
//
// Why it exists (field report 2026-11): `ds24-sync --env prod` writes the
// passphrase and the domain id into THIS machine's .env as `…_PROD` reference
// copies; the deployed app needs them as UNSUFFIXED secrets at its host, and
// until then it rejects every IPN — "paid, but nothing happened". Copying two
// values into a dashboard was the hardest step for one customer, and nothing
// said whether it had worked.
//
// 🚨 No value is ever printed — keys only. The check proves the secret arrived
// by its EFFECT: a connection test signed with the local copy is accepted by
// the live app only if the host holds the same passphrase.
import "../lib/env.mjs";
import { flagsFrom } from "../lib/args.mjs";
import { capture } from "../lib/proc.mjs";
import { recordProof } from "../dev/proofs.mjs";
import { urlOrigin } from "../../lib/auth/auth-url.mjs";
import {
  HOST_KEYS,
  VERDICT_TEXT,
  sourceKey,
  connectionTest,
  flyAppName,
  hostCommand,
  hostSecrets,
  probeVerdict,
} from "./_ipn-secrets.mjs";

const argv = process.argv.slice(2);
const flagOf = flagsFrom(argv);
const apply = argv.includes("--apply") && !argv.includes("--dry-run");
const checkOnly = argv.includes("--check");
const target = flagOf("env") ?? "prod";
const WAIT_MS = 5 * 60_000;
const STEP_MS = 10_000;

if (!["prod", "staging"].includes(target)) {
  stop(`--env is "prod" or "staging" — the environment whose HOST gets the secrets.`, 2);
}

const { values, missing, appUrl } = hostSecrets(process.env, target);
if (missing.length > 0) {
  stop(
    `not in .env: ${missing.join(", ")}. They come from \`node run.mjs ds24-sync --env ${target}\` ` +
      `(APP_URL_${target.toUpperCase()} you set yourself, before that run).`,
  );
}
const origin = urlOrigin(appUrl);
if (!origin || !origin.startsWith("https://")) stop(`APP_URL_${target.toUpperCase()} must be the app's https address.`);

if (checkOnly) {
  process.exit((await waitForAcceptance({ once: true })) ? 0 : 1);
}

const host = await chooseHost(flagOf("host"));
const command = host ? hostCommand(host.id, values) : null;

console.log(`${apply ? "→" : "PLAN —"} the ${target.toUpperCase()} app at ${origin}`);
if (!command) {
  console.log(
    `  No host CLI here that this command can write to${host ? "" : " (Railway or Fly, linked to this folder)"}.\n` +
      "  Set these secrets at the host by hand — the VALUES are in this machine's .env:\n" +
      HOST_KEYS.map((key) => `    ${key}  ←  the value of ${sourceKey(key, target)}`).join("\n") +
      `\n  then redeploy, and run: node run.mjs ds24-ipn-secrets --env ${target} --check`,
  );
  process.exit(apply ? 1 : 0);
}

console.log(`  host:  ${host.label}`);
console.log(`  sets:  ${HOST_KEYS.join(", ")}  (values from ${HOST_KEYS.map((k) => sourceKey(k, target)).join(", ")})`);
console.log("  then:  the host redeploys; this waits until the live app accepts a signed connection test");
if (!apply) {
  console.log(
    `\n  Nothing was changed. Check that the host above IS the ${target} app — writing the ${target}\n` +
      "  passphrase into another service breaks that service's IPNs. Then add --apply.",
  );
  process.exit(0);
}

const result = await capture(command.command, command.args, { timeout: 120_000 });
if (result.code !== 0) {
  // stderr can echo the command line on some CLIs — never print it whole.
  const reason = String(result.stderr || result.stdout || "").split(/\r?\n/).find((l) => l.trim() && !/=/.test(l));
  stop(`${host.label} refused (${command.command} exit ${result.code})${reason ? `: ${reason.trim()}` : ""}. Nothing to check yet.`);
}
console.log(`✓ set at ${host.label}: ${HOST_KEYS.join(", ")}`);
process.exit((await waitForAcceptance({ once: false })) ? 0 : 1);

// ── helpers ────────────────────────────────────────────────────────────────

async function chooseHost(wanted) {
  const candidates = [];
  if (!wanted || wanted === "railway") {
    const status = await capture("railway", ["status"], { timeout: 20_000 });
    if (status.code === 0) {
      const summary = String(status.stdout).split(/\r?\n/).filter((l) => l.trim()).slice(0, 3).join(" · ");
      candidates.push({ id: "railway", label: `Railway — ${summary}` });
    }
  }
  if (!wanted || wanted === "fly") {
    const app = flyAppName();
    if (app && (await capture("flyctl", ["version"], { timeout: 20_000 })).code === 0) {
      candidates.push({ id: "fly", label: `Fly.io — app "${app}" (fly.toml)` });
    }
  }
  if (wanted && !["railway", "fly"].includes(wanted)) {
    console.log(`  --host ${wanted}: no CLI write for that host here — the manual way below.`);
    return null;
  }
  if (candidates.length > 1) {
    stop("this folder is linked to Railway AND Fly — say which: --host railway or --host fly.", 2);
  }
  return candidates[0] ?? null;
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
        "  Last proof, at Digistore24: \"Test connection\" on the IPN, then one real test purchase (go-live §5).",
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

function stop(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}
