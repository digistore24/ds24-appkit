// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from "node:fs";
import { join, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { posixRelative, toPosix } from "./posix-path.mjs";
import { blankComments } from "./source-text.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

describe("toPosix / posixRelative — the repo's spelling of a path, on every system", () => {
  it("turns a Windows-shaped relative path into the slash form", () => {
    expect(toPosix("app\\login\\actions.ts")).toBe("app/login/actions.ts");
    expect(toPosix(win32.join("lib", "media", "manage.ts"))).toBe("lib/media/manage.ts");
  });

  it("leaves a posix path alone", () => {
    expect(toPosix("lib/x.ts")).toBe("lib/x.ts");
  });

  it("is relative() with forward slashes", () => {
    expect(posixRelative(ROOT, join(ROOT, "lib", "brand.ts"))).toBe("lib/brand.ts");
  });
});

// `new URL(…, import.meta.url).pathname` is "/C:/Users/…" on Windows — a path
// no read reaches. Two tests used it and read NOTHING there, then failed their
// count guard (field report 2026-11). `fileURLToPath()` is the portable form.
describe("no `.pathname` of a module URL used as a file path", () => {
  const DIRS = ["app", "components", "db", "i18n", "lib", "modules", "scripts"];
  const SKIP = new Set(["node_modules", ".next"]);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(m?js|tsx?)$/.test(entry.name)) files.push(full);
    }
  };
  for (const dir of DIRS) walk(join(ROOT, dir));

  const SHAPE = /import\.meta\.url\s*\)\s*\.pathname/;

  it("walked the tree", () => {
    expect(files.length).toBeGreaterThan(300);
  });

  it("🚨 the probe can see the shape (needle)", () => {
    // Assembled, so this file does not carry the shape it forbids.
    expect(SHAPE.test('const ROOT = new URL("../../", import.meta.url).' + "pathname;")).toBe(true);
    expect(SHAPE.test('const ROOT = fileURLToPath(new URL("../../", import.meta.url));')).toBe(false);
  });

  it("finds none", () => {
    const offenders = files
      .filter((file) => SHAPE.test(blankComments(readFileSync(file, "utf8"))))
      .map((file) => posixRelative(ROOT, file));
    expect(offenders, "use fileURLToPath(new URL(…, import.meta.url)) instead").toEqual([]);
  });
});
