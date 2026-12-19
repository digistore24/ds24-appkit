// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { classifyIpnRequest } from "@/lib/digistore/ipn-log";
import { verifyIpnSignature } from "@/lib/digistore/ipn";
import {
  HOST_KEYS,
  connectionTest,
  deployState,
  envFileText,
  hostSecrets,
  pickRenderService,
  probeVerdict,
  renderCalls,
  setCommandCalls,
  splitTemplate,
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

describe("--url names the live address on the command line", () => {
  it("wins over APP_URL_PROD, and stands in for a missing one", () => {
    expect(hostSecrets(env, "prod", { url: "https://other.example" }).appUrl).toBe("https://other.example");
    const { missing } = hostSecrets({ ...env, APP_URL_PROD: "" }, "prod", { url: "https://x.example" });
    expect(missing).toEqual([]);
  });
});

describe("--set-command: any host with a CLI, one call per key, no shell", () => {
  const values = { DIGISTORE_IPN_PASSPHRASE: "p a$s", DIGISTORE_IPN_DOMAIN_ID: "d" };

  it("fills {key} and {value} per key, and a value with spaces stays ONE argument", () => {
    expect(setCommandCalls("mycli env set {key}={value}", values)).toEqual([
      { key: "DIGISTORE_IPN_PASSPHRASE", command: "mycli", args: ["env", "set", "DIGISTORE_IPN_PASSPHRASE=p a$s"] },
      { key: "DIGISTORE_IPN_DOMAIN_ID", command: "mycli", args: ["env", "set", "DIGISTORE_IPN_DOMAIN_ID=d"] },
    ]);
    expect(setCommandCalls("mycli set --name {key} --value {value}", values)[0].args).toEqual([
      "set", "--name", "DIGISTORE_IPN_PASSPHRASE", "--value", "p a$s",
    ]);
  });

  it("groups quoted parts of the template", () => {
    expect(splitTemplate(`cli "a b" 'c d' e`)).toEqual(["cli", "a b", "c d", "e"]);
    expect(() => splitTemplate(`cli "open`)).toThrow(/unclosed/);
  });

  it("refuses a template that would set nothing, or all three under one name", () => {
    expect(() => setCommandCalls("mycli env set X={value}", values)).toThrow(/\{key\} and \{value\}/);
    expect(() => setCommandCalls("mycli env set {key}", values)).toThrow(/\{key\} and \{value\}/);
    expect(() => setCommandCalls("{key}={value}", values)).toThrow(/start with the program/);
  });
});

describe("--to-file: the three lines for a dashboard", () => {
  it("is plain KEY=value, one per line", () => {
    expect(envFileText({ A: "1", B: "2" })).toBe("A=1\nB=2\n");
  });
});

describe("Render, over its API", () => {
  const values = { DIGISTORE_IPN_PASSPHRASE: "p", DIGISTORE_IPN_DOMAIN_ID: "d" };

  it("🚨 sets each key on its OWN path — the path without a key replaces every variable", () => {
    const calls = renderCalls("srv-1", values);
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts.map((c) => c.path)).toEqual([
      "/v1/services/srv-1/env-vars/DIGISTORE_IPN_PASSPHRASE",
      "/v1/services/srv-1/env-vars/DIGISTORE_IPN_DOMAIN_ID",
    ]);
    for (const call of calls) expect(call.path).not.toMatch(/\/env-vars$/);
    expect(puts[0].body).toEqual({ value: "p" });
  });

  it("ends with a deploy, because Render applies variables only on the next one", () => {
    expect(renderCalls("srv-1", values).at(-1)).toEqual({
      key: null,
      method: "POST",
      path: "/v1/services/srv-1/deploys",
      body: {},
    });
  });

  it("picks a service by name or id, the only web service by default, and never guesses between several", () => {
    const items = [
      { cursor: "a", service: { id: "srv-1", name: "kraftwerk", type: "web_service" } },
      { cursor: "b", service: { id: "srv-2", name: "kraftwerk-staging", type: "web_service" } },
    ];
    expect(pickRenderService(items, "kraftwerk").service?.id).toBe("srv-1");
    expect(pickRenderService(items, "srv-2").service?.name).toBe("kraftwerk-staging");
    expect(pickRenderService(items, null)).toEqual({ error: "several", names: ["kraftwerk", "kraftwerk-staging"] });
    expect(pickRenderService(items.slice(0, 1), null).service?.id).toBe("srv-1");
    expect(pickRenderService(items, "nope").error).toBe("notFound");
    expect(pickRenderService([], null).error).toBe("none");
  });

  it("reads a deploy's status as live, failed or still going", () => {
    expect(deployState("live")).toBe("live");
    for (const s of ["build_failed", "update_failed", "pre_deploy_failed", "canceled"]) expect(deployState(s)).toBe("failed");
    for (const s of ["created", "queued", "build_in_progress", "pre_deploy_in_progress"]) expect(deployState(s)).toBe("pending");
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

  it("writes to a host only with --apply — the CLI template and Render alike", () => {
    const cli = src.indexOf("for (const call of calls)");
    const api = src.indexOf("for (const call of renderCalls(");
    expect(cli).toBeGreaterThan(0);
    expect(api).toBeGreaterThan(0);
    for (const at of [cli, api]) {
      const before = src.slice(0, at);
      expect(before.lastIndexOf("if (!apply) {")).toBeGreaterThan(before.lastIndexOf("// ──"));
    }
  });

  it("knows the same three keys DEPLOY.md names, and only the IPN pair is per environment", () => {
    expect(HOST_KEYS).toEqual(["DIGISTORE_API_KEY", "DIGISTORE_IPN_PASSPHRASE", "DIGISTORE_IPN_DOMAIN_ID"]);
    const deploy = readFileSync(new URL("../../docs/DEPLOY.md", import.meta.url), "utf8");
    for (const key of HOST_KEYS) expect(deploy).toContain(key);
  });
});
