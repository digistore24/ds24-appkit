// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The writing half of a content EXPORT — rows that exist only in the local
// database, turned into the repo files that carry them to every environment.
//
// Why it is here and not in the module that exports: a module writes to no
// filesystem of its own (`modules/boundary.test.ts`), because state on a node's
// disk is gone at the next redeploy. An export is not state — it is the
// developer's own repo, written on the machine they build on, and it is exactly
// what the repo then carries. So the writes live in the core's content scripts,
// which know no module, and a module's export command (`courses-export`) hands
// them paths and JSON.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { CONTENT_MEDIA_MANIFEST, CONTENT_MEDIA_STAGED_DIR } from "../../lib/content-media/rules.mjs";

const json = (data) => `${JSON.stringify(data, null, 2)}\n`;

/** The paths of `targets` that exist already — checked BEFORE anything is written. */
export function existingOf(targets) {
  return targets.filter((path) => existsSync(path));
}

/** A new content file. Refuses to write over one: the file is the truth, never the row. */
export function writeNewJson(path, data) {
  if (existsSync(path)) throw new Error(`${path} exists already — nothing is written over a content file`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, json(data));
}

/** Read a content file, let `change` edit the parsed value, write it back. */
export function updateJson(path, change) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(path, json(change(data) ?? data));
}

/**
 * Copy files into the staged leg (`.data/content-media/<path>`) and declare
 * them in the manifest with the `sha256` and `bytes` `content-publish` needs —
 * the same two numbers `content-media-sync --apply` records.
 *
 * @param {string} root  the app root
 * @param {{ from: string, entry: { path: string } & Record<string, unknown> }[]} copies
 * @returns {number} how many were staged
 */
export function stageContentMedia(root, copies) {
  if (copies.length === 0) return 0;
  const manifestPath = join(root, ...CONTENT_MEDIA_MANIFEST.split("/"));
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { entries: [] };
  for (const { from, entry } of copies) {
    const to = join(root, ...CONTENT_MEDIA_STAGED_DIR.split("/"), ...entry.path.split("/"));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    const sha256 = createHash("sha256").update(readFileSync(to)).digest("hex");
    manifest.entries = [...(manifest.entries ?? []), { ...entry, sha256, bytes: statSync(to).size }];
  }
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, json(manifest));
  return copies.length;
}
