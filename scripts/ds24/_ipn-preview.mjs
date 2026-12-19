// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Two small decisions `ipn-setup.mjs` makes before it talks to Digistore24,
// pulled out so a test can hold them — the script itself runs on import.
import { basename } from "node:path";

/**
 * The parameters the dry run PRINTS. Never the passphrase itself: a preview
 * lands in a terminal, a pasted log, a support mail or a screenshot, and the
 * passphrase is the one value that lets anybody forge a purchase to this app.
 * Field report 2026-11: `ds24-sync --dry-run` printed it in full whenever it
 * came from the .env or --passphrase — only "random" was ever masked.
 */
export function previewParams(params, passphraseKey) {
  const preview = { ...params };
  if (preview.sha_passphrase === "random") {
    preview.sha_passphrase = "<random — DS24 generates & returns it>";
  } else if (preview.sha_passphrase) {
    preview.sha_passphrase = `<set — the value of ${passphraseKey}, not shown>`;
  }
  return preview;
}

/**
 * The readable part of a derived IPN domain id: the project folder's name.
 * `path.basename`, never a split on "/" — on Windows the working directory is
 * `C:\Users\…\my-app`, and a split on "/" returned the WHOLE path as the name.
 */
export function projectNameFrom(cwd, appName) {
  return appName || basename(cwd) || "app";
}
