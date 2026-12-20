// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { journeyState } from "./journey.mjs";
import { PROOFS, proofsPath, readProofs, recordProof } from "./proofs.mjs";
import { provesLiveHealth } from "../health/rules.mjs";

const roots: string[] = [];
const fresh = () => {
  const root = mkdtempSync(join(tmpdir(), "proofs-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("proofs.mjs — written by the command that measured, read as ids and dates", () => {
  it("records and reads back", () => {
    const root = fresh();
    recordProof("purchase-local", { root, now: Date.parse("2026-12-19T10:00:00Z") });
    expect(readProofs(root)).toEqual({ "purchase-local": { at: "2026-12-19T10:00:00.000Z" } });
  });

  it("refuses an id nobody declared", () => {
    expect(() => recordProof("made-up" as never, { root: fresh() })).toThrow(/unknown proof/);
  });

  it("reads anything it does not fully understand as nothing proven", () => {
    const root = fresh();
    expect(readProofs(root)).toEqual({});
    mkdirSync(join(root, ".dev"), { recursive: true });
    writeFileSync(proofsPath(root), "{ torn");
    expect(readProofs(root)).toEqual({});
    writeFileSync(proofsPath(root), JSON.stringify({ "made-up": { at: "2026-12-19" }, "purchase-local": { at: "never" } }));
    expect(readProofs(root)).toEqual({});
  });

  it("holds ids and dates only — no address, order or e-mail", () => {
    const root = fresh();
    recordProof("live-ipn-prod", { root });
    const raw = readFileSync(proofsPath(root), "utf8");
    expect(raw).not.toMatch(/https?:|@|SIM[0-9A-F]/);
  });
});

describe("journey — tested is an annotation, never a state", () => {
  const at = "2026-12-19T10:00:00.000Z";
  const row = (state: ReturnType<typeof journeyState>, skill: string) => state.rows.find((r) => r.skill === skill)!;

  it("the payment step shows the local purchase test, with its date", () => {
    const state = journeyState({ proofs: { "purchase-local": { at } } });
    const payment = row(state, "setup-digistore");
    expect(payment.tested).toEqual({ id: "purchase-local", at, what: PROOFS["purchase-local"] });
    expect(payment.evidence).toContain("tested 2026-12-19");
  });

  it("🚨 a proof never ticks a row the trace leaves open (needle)", () => {
    const state = journeyState({ proofs: { "purchase-local": { at }, "live-ipn-prod": { at } } });
    expect(row(state, "setup-digistore").state).not.toBe("done");
    expect(row(state, "go-live").state).not.toBe("done");
  });

  it("only the ids a row names count", () => {
    const state = journeyState({ proofs: { "live-ipn-prod": { at } } });
    expect(row(state, "setup-digistore").tested).toBeNull();
    expect(row(state, "go-live").tested?.id).toBe("live-ipn-prod");
  });

  it("without proofs nothing says tested", () => {
    const state = journeyState({});
    expect(state.rows.every((r) => r.tested === null)).toBe(true);
    expect(state.rows.some((r) => r.evidence.includes("tested"))).toBe(false);
  });

  it("the two commands that measure are the two that write", () => {
    const read = (f: string) => readFileSync(new URL(`../ds24/${f}`, import.meta.url), "utf8");
    expect(read("ipn-simulate.mjs")).toContain('recordProof("purchase-local")');
    expect(read("ipn-secrets.mjs")).toMatch(/if \(target === "prod"\) recordProof\("live-ipn-prod"\)/);
    const health = readFileSync(new URL("../health/check.mjs", import.meta.url), "utf8");
    expect(health).toMatch(/if \(provesLiveHealth\(target, summary, env, ENVIRONMENTS\.production\.urlVar\)\) recordProof\("health-prod"\)/);
  });

  it("the go-live step shows the health proof too, the newer of its two", () => {
    const later = "2026-12-20T09:00:00.000Z";
    const state = journeyState({ proofs: { "live-ipn-prod": { at }, "health-prod": { at: later } } });
    expect(row(state, "go-live").tested).toEqual({ id: "health-prod", at: later, what: PROOFS["health-prod"] });
    expect(row(state, "go-live").state).not.toBe("done");
  });
});

describe("provesLiveHealth — only a complete, clean run against PRODUCTION is a proof", () => {
  const clean = { complete: true, failing: false };
  const env = { APP_URL_PROD: "https://app.example.com" };
  const prod = { url: "https://app.example.com", from: "APP_URL_PROD", local: false };

  it("the production address from the .env, every probe answered, nothing serious: proof", () => {
    expect(provesLiveHealth(prod, clean, env)).toBe(true);
  });

  it("a --url with production's origin is the same app", () => {
    expect(provesLiveHealth({ url: "https://app.example.com/", from: "--url", local: false }, clean, env)).toBe(true);
  });

  it.each([
    ["🚨 a probe that could not answer", prod, { complete: false, failing: false }, env],
    ["something HIGH open", prod, { complete: true, failing: true }, env],
    ["an empty summary", prod, {}, env],
    ["the staging address", { url: "https://test.example.com", from: "APP_URL_STAGING", local: false }, clean, env],
    ["a --url that is not production", { url: "https://test.example.com", from: "--url", local: false }, clean, env],
    ["a --url with no APP_URL_PROD to compare", { url: "https://app.example.com", from: "--url", local: false }, clean, {}],
    ["a local app, even from APP_URL_PROD", { url: "http://localhost:3000", from: "APP_URL_PROD", local: true }, clean, env],
    ["no target at all", null, clean, env],
  ])("never: %s", (_, target, summary, e) => {
    expect(provesLiveHealth(target, summary, e)).toBe(false);
  });
});
