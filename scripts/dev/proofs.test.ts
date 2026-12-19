// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { journeyState } from "./journey.mjs";
import { PROOFS, proofsPath, readProofs, recordProof } from "./proofs.mjs";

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
  });
});
