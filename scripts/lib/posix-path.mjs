// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// A path as the REPO writes it: relative, with forward slashes, on every system.
//
// `path.relative()`, `path.join()` and a directory walk answer in the
// platform's separator — `app\login\actions.ts` on Windows. Every list a test
// compares against is written the other way (`"app/login/actions.ts"`), and
// the two never match there. Field report 2026-11: about thirty shipped tests
// permanently red on Windows, so the pre-commit gate refused every commit and
// a customer compared each run against a hand-kept list of "known failures".
//
// One helper, so the next check that names a file takes it rather than
// growing a ninth hand-written `.split(sep).join("/")`.
import { relative, sep } from "node:path";

/** `C:\app\lib\x.ts` relative to `C:\app` → `lib/x.ts`; already-posix input is unchanged. */
export function toPosix(path) {
  return String(path).split(sep).join("/").replaceAll("\\", "/");
}

/** `relative(from, to)`, forward-slashed. */
export function posixRelative(from, to) {
  return toPosix(relative(from, to));
}
