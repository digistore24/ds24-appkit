// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The decisions behind `node run.mjs ds24-ipn-simulate`, without the I/O — so
// `_ipn-simulate.test.ts` can hold them. The command is `ipn-simulate.mjs`.
import crypto from "node:crypto";
import { readFileSync } from "node:fs";

import { isLocalDatabaseUrl } from "../lib/media-env.mjs";
import { syncEnvFromAppEnv } from "./_env.mjs";

const VECTORS_URL = new URL("../../lib/digistore/ipn-vectors.json", import.meta.url);

/**
 * May this machine simulate a purchase at all? DEV only, and only against a
 * local app — the same two questions the test-payment parameter asks
 * (lib/digistore/testpay.ts), answered here for a script. The command posts
 * to 127.0.0.1 and nowhere else, so even a wrong answer here could not reach
 * a deployed app; this is the second lock, and it says WHY in words.
 */
export function simulateRefusal(env) {
  if (syncEnvFromAppEnv(env.APP_ENV) !== "dev") {
    return `APP_ENV is "${env.APP_ENV}" — a simulated purchase exists in DEV only. On a deployed app, a real test purchase is the proof.`;
  }
  if (env.NODE_ENV === "production") return "NODE_ENV is production — DEV only.";
  // The app on this machine writes to whatever DATABASE_URL names. Pointed at the
  // live database, a "simulated" purchase would hand out real access there.
  if (!isLocalDatabaseUrl(env.DATABASE_URL)) {
    return "DATABASE_URL is not a database on this machine — a simulated purchase would grant real access in it. DEV only.";
  }
  if (!env.DIGISTORE_IPN_PASSPHRASE) {
    return (
      "DIGISTORE_IPN_PASSPHRASE is not in .env, so the app would refuse every signature. " +
      "`node run.mjs ds24-sync` sets it up (it registers the IPN connection and writes the passphrase)."
    );
  }
  return null;
}

/**
 * The real `on_payment` captured from a live connection (ipn-vectors.json →
 * `captured-on-payment`). Never a message assembled from what we believe
 * Digistore24 sends — a built payload carries those beliefs, and one of them
 * once cost every buyer their access (CLAUDE.md → Rules, `purchase_id`).
 */
export function capturedPayment() {
  const vectors = JSON.parse(readFileSync(VECTORS_URL, "utf8"));
  const captured = vectors.vectors.find((vector) => vector.name === "captured-on-payment");
  if (!captured) throw new Error("lib/digistore/ipn-vectors.json has no captured-on-payment message");
  return { ...captured.params };
}

/**
 * The captured message with the values that are about THIS run. A refund is
 * the same message with `event: on_refund` and NO `custom` — how a refund
 * really arrives, and the shape the factory's IPN rung measures.
 */
export function simulatedMessage(captured, { event, orderId, transactionId, productId, email }) {
  const message = {
    ...captured,
    event,
    order_id: orderId,
    transaction_id: transactionId,
    payment_id: `PAYID-SIM-${transactionId}`,
    product_id: String(productId),
    email,
    buyer_email: email,
    // No identity string: the purchase is attributed the way a signed-out
    // buyer's is — by a unique account with that address. That path grants at
    // once when the account exists, and waits for the first sign-in otherwise.
    custom: "",
    api_mode: "test",
  };
  return message;
}

/**
 * Digistore24's signature, as `lib/digistore/ipn.ts` computes it — original
 * key case, SHA-512, empty values skipped, sorted by key. A copy because a
 * script cannot import TypeScript on every supported Node; the test holds it
 * to every frozen vector, so the copy cannot drift without going red.
 */
export function shaSign(params, passphrase) {
  const prepared = Object.entries(params)
    .filter(([key]) => !["SHA_SIGN", "SHASIGN"].includes(key.toUpperCase()))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  let text = "";
  for (const [key, value] of prepared) {
    if (value === undefined || value === null || value === "") continue;
    text += `${key}=${value}${passphrase}`;
  }
  return crypto.createHash("sha512").update(text, "utf8").digest("hex").toUpperCase();
}

/** A product id this registry entry has in the DEV set, or null. */
export function devProductId(def) {
  const ids = Object.values(def?.productIds?.dev ?? {}).filter((id) => id != null && id !== "");
  return ids.length > 0 ? String(ids[0]) : null;
}

/** An order id nobody else uses: `SIM` plus eight characters. */
export function simulatedOrderId() {
  return `SIM${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}
