// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { win32 } from "node:path";
import { describe, expect, it } from "vitest";

import { previewParams, projectNameFrom } from "./_ipn-preview.mjs";

const KEY = "DIGISTORE_IPN_PASSPHRASE";

describe("previewParams — the dry run never prints the passphrase", () => {
  it("masks a passphrase taken from the .env or --passphrase", () => {
    const out = JSON.stringify(previewParams({ ipn_url: "https://x/api/ipn", sha_passphrase: "s3cr3t-Value" }, KEY));
    expect(out).not.toContain("s3cr3t-Value");
    expect(out).toContain(KEY);
  });

  it("keeps the 'random' explanation", () => {
    expect(previewParams({ sha_passphrase: "random" }, KEY).sha_passphrase).toMatch(/random/);
  });

  it("leaves the caller's object alone", () => {
    const params = { sha_passphrase: "s3cr3t" };
    previewParams(params, KEY);
    expect(params.sha_passphrase).toBe("s3cr3t");
  });

  it("is what ipn-setup.mjs prints", () => {
    const src = readFileSync(new URL("./ipn-setup.mjs", import.meta.url), "utf8");
    expect(src).toContain("previewParams(ipnSetupParams(), passphraseKey)");
    expect(src).toContain("projectNameFrom(process.cwd()");
  });
});

describe("projectNameFrom — the folder name on every system", () => {
  it("takes the last segment of a POSIX path", () => {
    expect(projectNameFrom("/home/a/my-app", undefined)).toBe("my-app");
  });

  it("takes the last segment of a Windows path (where it runs on Windows)", () => {
    // `basename` follows the platform it runs on; this pins what Windows sees.
    expect(win32.basename("C:\\Users\\a\\my-app")).toBe("my-app");
    if (process.platform === "win32") {
      expect(projectNameFrom("C:\\Users\\a\\my-app", undefined)).toBe("my-app");
    }
  });

  it("prefers APP_NAME", () => {
    expect(projectNameFrom("/x/y", "Shop")).toBe("Shop");
  });
});
