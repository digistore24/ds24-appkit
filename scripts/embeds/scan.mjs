// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Which foreign addresses this app's own code embeds, and whether each is allowed.
//
// Asked by `node run.mjs embed` and by `ux-check`. It sees an address that is
// WRITTEN in the code; one that comes out of a variable or the database it cannot
// know, and for those the browser's own report is the witness (docs/embeds.md).
import { blankComments } from "../lib/source-text.mjs";

/** The tags that load something foreign, and what that counts as in the config. */
const TAGS = [
  { tag: "iframe", use: "frame" },
  { tag: "Embed", use: "frame" },
  { tag: "script", use: "script" },
  { tag: "Script", use: "script" },
];

/**
 * @param {string} source
 * @returns {{ line: number, origin: string, use: "frame" | "script" }[]}
 */
export function foreignEmbeds(source) {
  const code = blankComments(source);
  const hits = [];
  for (const { tag, use } of TAGS) {
    const pattern = new RegExp(`<${tag}\\b[^]*?\\bsrc=\\{?["'\`](https?://[^"'\`\\s$?#]+)`, "g");
    for (const match of code.matchAll(pattern)) {
      // Not across the end of the tag: the address would belong to another element.
      if (/\/>|<\//.test(match[0].slice(0, match[0].lastIndexOf("src=")))) continue;
      try {
        hits.push({
          line: code.slice(0, match.index).split(/\r?\n/).length,
          origin: new URL(match[1]).origin,
          use: /** @type {"frame" | "script"} */ (use),
        });
      } catch {
        // Half an address, e.g. cut off at a placeholder. Nothing to compare.
      }
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}

/**
 * @param {string} source
 * @param {import("../../lib/embeds/policy.mjs").EmbedConfig} config
 */
export function blockedEmbeds(source, config) {
  return foreignEmbeds(source).filter(({ origin, use }) => !config.sources[use].includes(origin));
}
