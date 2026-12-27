// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import vectors from "@/lib/digistore/ipn-vectors.json";
import { verifyIpnSignature } from "@/lib/digistore/ipn";
import {
  capturedPayment,
  devProductId,
  shaSign,
  simulateRefusal,
  simulatedMessage,
  simulatedOrderId,
} from "./_ipn-simulate.mjs";

describe("the simulator signs exactly as the app verifies", () => {
  // The copy in _ipn-simulate.mjs exists because a script cannot import the
  // TypeScript one on every Node. Every frozen vector holds it to the app.
  const own = vectors.vectors.filter((v) => !("uppercaseKeys" in v && v.uppercaseKeys));

  it.each(own.map((v) => [v.name, v] as const))("%s", (_name, vector) => {
    expect(shaSign(vector.params as unknown as Record<string, string>, vectors.passphrase)).toBe(vector.expected);
  });

  it("walked the vectors, the captured one included", () => {
    expect(own.length).toBeGreaterThan(5);
    expect(own.map((v) => v.name)).toContain("captured-on-payment");
  });

  it("a simulated message passes the app's own check", () => {
    const message = simulatedMessage(capturedPayment(), {
      event: "on_payment",
      orderId: "SIMABCDEF12",
      transactionId: "123456789",
      productId: "777",
      email: "buyer@example.de",
    }) as Record<string, string>;
    message.sha_sign = shaSign(message, "dev-passphrase");
    expect(verifyIpnSignature(message, "dev-passphrase")).toBe(true);
    expect(verifyIpnSignature(message, "another-passphrase")).toBe(false);
  });
});

describe("the message is the captured one, with this run's values", () => {
  const captured = capturedPayment();
  const at = (event: string) =>
    simulatedMessage(captured, {
      event,
      orderId: "SIMABCDEF12",
      transactionId: "123456789",
      productId: "777",
      email: "buyer@example.de",
    });

  it("keeps every captured field and adds none", () => {
    expect(Object.keys(at("on_payment")).sort()).toEqual(Object.keys(captured).sort());
  });

  it("🚨 carries no purchase_id — the field Digistore24 never sends", () => {
    expect("purchase_id" in at("on_payment")).toBe(false);
  });

  it("names this order, this product and this buyer, as a TEST payment", () => {
    const message = at("on_payment");
    expect(message).toMatchObject({
      event: "on_payment",
      order_id: "SIMABCDEF12",
      product_id: "777",
      email: "buyer@example.de",
      buyer_email: "buyer@example.de",
      api_mode: "test",
      custom: "",
    });
  });

  it("a refund is the same order with on_refund and no identity string", () => {
    expect(at("on_refund")).toMatchObject({ event: "on_refund", order_id: "SIMABCDEF12", custom: "" });
  });

  it("order ids are recognisable and do not repeat", () => {
    const ids = new Set(Array.from({ length: 50 }, () => simulatedOrderId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^SIM[0-9A-F]{8}$/);
  });
});

describe("who may simulate", () => {
  const dev = { APP_ENV: "development", DIGISTORE_IPN_PASSPHRASE: "p" };

  it("DEV with a passphrase may", () => {
    expect(simulateRefusal(dev)).toBeNull();
    expect(simulateRefusal({ ...dev, APP_ENV: "" })).toBeNull();
  });

  it("🚨 STAGING, PRODUCTION and an unknown APP_ENV may not", () => {
    for (const APP_ENV of ["staging", "production", "prod", "typo"]) {
      expect(simulateRefusal({ ...dev, APP_ENV }), APP_ENV).toMatch(/DEV only/);
    }
    expect(simulateRefusal({ ...dev, NODE_ENV: "production" })).toMatch(/DEV only/);
  });

  it("🚨 an app on this machine that writes to a database elsewhere may not", () => {
    expect(simulateRefusal({ ...dev, DATABASE_URL: "postgres://u:p@db.example.com:5432/app" })).toMatch(/DEV only/);
    expect(simulateRefusal({ ...dev, DATABASE_URL: "postgres://app:app@localhost:5432/app" })).toBeNull();
  });

  it("without a passphrase it says where one comes from", () => {
    expect(simulateRefusal({ APP_ENV: "development" })).toMatch(/ds24-sync/);
  });

  it("🚨 the command posts to 127.0.0.1 and nowhere else", () => {
    const src = readFileSync(new URL("./ipn-simulate.mjs", import.meta.url), "utf8");
    const urls = src.match(/https?:\/\/[^\s`"']+/g) ?? [];
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toMatch(/^http:\/\/127\.0\.0\.1:/);
  });
});

describe("devProductId", () => {
  it("takes the first DEV id and ignores empty slots", () => {
    expect(devProductId({ productIds: { dev: { de: null, en: "42" } } })).toBe("42");
    expect(devProductId({ productIds: { dev: { de: null } } })).toBeNull();
    expect(devProductId({ productIds: { prod: { de: "9" } } })).toBeNull();
  });
});
