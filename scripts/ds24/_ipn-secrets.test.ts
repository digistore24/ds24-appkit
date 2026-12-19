// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { classifyIpnRequest } from "@/lib/digistore/ipn-log";
import { verifyIpnSignature } from "@/lib/digistore/ipn";
import {
  HOST_KEYS,
  connectionTest,
  flyAppName,
  hostCommand,
  hostSecrets,
  probeVerdict,
} from "./_ipn-secrets.mjs";

const env = {
  DIGISTORE_API_KEY: "123-key",
  DIGISTORE_IPN_PASSPHRASE_PROD: "prod-pass",
  DIGISTORE_IPN_DOMAIN_ID_PROD: "kraftwerk-prod-x1",
  APP_URL_PROD: "https://kraftwerk.example",
  DIGISTORE_IPN_PASSPHRASE: "dev-pass",
};

describe("hostSecrets — the reference copies, under the names the HOST uses", () => {
  it("maps …_PROD to the unsuffixed keys", () => {
    expect(hostSecrets(env, "prod")).toEqual({
      values: {
        DIGISTORE_API_KEY: "123-key",
        DIGISTORE_IPN_PASSPHRASE: "prod-pass",
        DIGISTORE_IPN_DOMAIN_ID: "kraftwerk-prod-x1",
      },
      missing: [],
      appUrl: "https://kraftwerk.example",
    });
  });

  it("🚨 never falls back to this machine's own (DEV) passphrase", () => {
    const { values, missing } = hostSecrets({ ...env, DIGISTORE_IPN_PASSPHRASE_PROD: "" }, "prod");
    expect((values as Record<string, string>).DIGISTORE_IPN_PASSPHRASE).toBeUndefined();
    expect(missing).toContain("DIGISTORE_IPN_PASSPHRASE_PROD");
  });

  it("names what staging needs", () => {
    expect(hostSecrets(env, "staging").missing).toEqual([
      "DIGISTORE_IPN_PASSPHRASE_STAGING",
      "DIGISTORE_IPN_DOMAIN_ID_STAGING",
      "APP_URL_STAGING",
    ]);
  });
});

describe("hostCommand — one call per host that can take it", () => {
  const values = { DIGISTORE_IPN_PASSPHRASE: "p", DIGISTORE_IPN_DOMAIN_ID: "d" };

  it("Railway: variables --set, once per key", () => {
    expect(hostCommand("railway", values)).toEqual({
      command: "railway",
      args: ["variables", "--set", "DIGISTORE_IPN_PASSPHRASE=p", "--set", "DIGISTORE_IPN_DOMAIN_ID=d"],
    });
  });

  it("Fly: secrets set", () => {
    expect(hostCommand("fly", values)).toEqual({
      command: "flyctl",
      args: ["secrets", "set", "DIGISTORE_IPN_PASSPHRASE=p", "DIGISTORE_IPN_DOMAIN_ID=d"],
    });
  });

  it("🚨 neither skips the redeploy — the app reads secrets at start", () => {
    for (const host of ["railway", "fly"]) {
      const args = hostCommand(host, values)!.args.join(" ");
      expect(args).not.toContain("--skip-deploys");
      expect(args).not.toContain("--stage");
    }
  });

  it("no guessing for a host without a known one-liner", () => {
    expect(hostCommand("render", values)).toBeNull();
    expect(hostCommand("digitalocean", values)).toBeNull();
  });
});

describe("the connection test tells the three states apart", () => {
  it("is signed the way the app verifies, and reaches the connection-test branch", () => {
    const message = connectionTest("prod-pass") as Record<string, string>;
    expect(verifyIpnSignature(message, "prod-pass")).toBe(true);
    expect(classifyIpnRequest({ hasPassphrase: true, signatureValid: true, event: message.event })).toBe(
      "connection_test",
    );
    // A host holding another passphrase refuses it — the case that must show.
    expect(verifyIpnSignature(message, "dev-pass")).toBe(false);
  });

  it("reads the app's three answers, and silence", () => {
    expect(probeVerdict(200, "OK")).toBe("ok");
    expect(probeVerdict(403, "IPN not configured")).toBe("missing");
    expect(probeVerdict(403, "Invalid signature")).toBe("mismatch");
    expect(probeVerdict(0, "")).toBe("unreachable");
    expect(probeVerdict(502, "Bad gateway")).toBe("other");
  });

  it("matches the words the route really answers with", () => {
    const route = readFileSync(new URL("../../app/api/ipn/route.ts", import.meta.url), "utf8");
    expect(route).toContain('"IPN not configured"');
    expect(route).toContain('"Invalid signature"');
  });
});

describe("the command never prints a value", () => {
  const src = readFileSync(new URL("./ipn-secrets.mjs", import.meta.url), "utf8");

  it("logs keys, never `values.`/`values[`", () => {
    const logs = src.match(/console\.(log|error)\([\s\S]*?\);/g) ?? [];
    expect(logs.length).toBeGreaterThan(5);
    for (const call of logs) expect(call, call).not.toMatch(/values\.|values\[/);
  });

  it("writes through hostCommand only with --apply", () => {
    expect(src).toMatch(/if \(!apply\) \{[\s\S]*?process\.exit\(0\);[\s\S]*?\}\s*\n\s*const result = await capture\(command\.command/);
  });

  it("knows the same three keys DEPLOY.md names, and only the IPN pair is per environment", () => {
    expect(HOST_KEYS).toEqual(["DIGISTORE_API_KEY", "DIGISTORE_IPN_PASSPHRASE", "DIGISTORE_IPN_DOMAIN_ID"]);
    const deploy = readFileSync(new URL("../../docs/DEPLOY.md", import.meta.url), "utf8");
    for (const key of HOST_KEYS) expect(deploy).toContain(key);
  });
});

describe("flyAppName", () => {
  it("reads app from fly.toml, or nothing", () => {
    const dir = mkdtempSync(join(tmpdir(), "fly-"));
    try {
      expect(flyAppName(dir)).toBeNull();
      writeFileSync(join(dir, "fly.toml"), 'app = "kraftwerk"\nprimary_region = "fra"\n');
      expect(flyAppName(dir)).toBe("kraftwerk");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
