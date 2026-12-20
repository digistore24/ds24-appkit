// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What has been TESTED on this machine, as opposed to what is set up —
// `.dev/proofs.json`, read by `node run.mjs journey`.
//
// Field report 2026-11, a beginner: "After I had created the Digistore24 test
// products it was not clear whether purchase and access already worked. An
// overview of what is set up, what was successfully TESTED and what comes next
// would take away a lot of uncertainty." `journey` answered the first and the
// third; this file is the middle one.
//
// A proof is written by the command that MEASURED it, at the moment it passed —
// never by hand and never by a check that only looked at configuration:
//
//   purchase-local   ds24-ipn-simulate: a signed payment unlocked access here
//   live-ipn-prod    ds24-ipn-secrets --env prod: the live app accepted
//                    Digistore24's signature
//   health-prod      health on the APP_URL_PROD address: every probe
//                    answered, nothing at HIGH or above open
//
// Ids and dates only. No address, no order id, no e-mail: the same rule the
// health record keeps (scripts/health/record.mjs), for the same reason — this
// file is read in front of somebody's session and quoted into terminals.
//
// `.dev/` is gitignored: a proof is about THIS machine and the apps it reached,
// like the `.env` beside it, and a fresh clone has honestly tested nothing.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** The proofs a command may write, and the sentence `journey` says for each. */
export const PROOFS = {
  "purchase-local": "a simulated purchase unlocked access on this machine",
  "live-ipn-prod": "the live app accepted Digistore24's signature",
  "health-prod": "the live app answered every health check, nothing serious open",
};

export const proofsPath = (root = PROJECT_ROOT) => join(root, ".dev", "proofs.json");

/**
 * `{ id: { at: ISO } }` for every known id with a usable date — `{}` for
 * anything else: no file, torn JSON, an unknown id, a date that does not parse.
 * "Nothing proven" is the honest reading of all of them.
 */
export function readProofs(root = PROJECT_ROOT) {
  try {
    const raw = JSON.parse(readFileSync(proofsPath(root), "utf8"));
    const out = {};
    for (const [id, entry] of Object.entries(raw ?? {})) {
      if (!(id in PROOFS)) continue;
      const at = Date.parse(entry?.at ?? "");
      if (Number.isFinite(at) && at > 0) out[id] = { at: new Date(at).toISOString() };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Note that `id` passed, now. Swallows its own errors — failing a purchase test
 * over a note ABOUT the test would take away the thing that worked.
 */
export function recordProof(id, { root = PROJECT_ROOT, now = Date.now() } = {}) {
  if (!(id in PROOFS)) throw new Error(`unknown proof "${id}" — add it to PROOFS in scripts/dev/proofs.mjs`);
  try {
    const current = readProofs(root);
    current[id] = { at: new Date(now).toISOString() };
    mkdirSync(dirname(proofsPath(root)), { recursive: true });
    writeFileSync(proofsPath(root), `${JSON.stringify(current, null, 2)}\n`);
  } catch {
    /* the next run simply proves it again */
  }
}
