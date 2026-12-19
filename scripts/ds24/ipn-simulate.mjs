#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// A purchase without a tunnel: sign a captured Digistore24 payment notification
// and post it to the app running on THIS machine — then say whether it unlocked
// access. DEV only.
//
//   node run.mjs ds24-ipn-simulate --product basic            # buy, as the owner account
//   node run.mjs ds24-ipn-simulate --product basic --email a@b.de
//   node run.mjs ds24-ipn-simulate --refund --order SIM1A2B3C4D   # end it again
//
// Why it exists (field report 2026-11): testing a purchase locally needed
// cloudflared for the IPN, and the test payment itself needs the vendor signed
// in at Digistore24 in the same browser. This tests the half that is OURS —
// signature, attribution, grant, refund — with nothing installed and nobody
// signed in anywhere. What it does NOT prove is the half that is Digistore24's:
// that the order form, the IPN connection and the passphrase at Digistore24
// agree. That stays the job of one real test purchase (setup-digistore §5).
import "../lib/env.mjs";
import { flagsFrom } from "../lib/args.mjs";
import { connectUtc } from "../lib/pg-utc.mjs";
import { recordProof } from "../dev/proofs.mjs";
import { readProducts } from "./_products.mjs";
import { appPort } from "./_tunnel.mjs";
import {
  capturedPayment,
  devProductId,
  shaSign,
  simulateRefusal,
  simulatedMessage,
  simulatedOrderId,
} from "./_ipn-simulate.mjs";

const argv = process.argv.slice(2);
const flagOf = flagsFrom(argv);
const refund = argv.includes("--refund");

const refusal = simulateRefusal(process.env);
if (refusal) {
  console.error(`✗ ${refusal}`);
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("✗ DATABASE_URL is not in .env — run `node run.mjs setup` first.");
  process.exit(2);
}

const sql = connectUtc(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
try {
  await main();
} catch (error) {
  // `fail()` has already said what happened. A database that is not running is
  // the ordinary case of an app that is stopped — a sentence, not a stack.
  if (error?.code === "ECONNREFUSED") {
    console.error("✗ the database does not answer — start the app first: node run.mjs start");
  } else if (!error?.reported) {
    console.error(error); // anything else is a bug, with its stack
  }
  process.exitCode ||= 1;
} finally {
  await sql.end({ timeout: 2 });
}

async function main() {
  let orderId = flagOf("order");
  let productKey = flagOf("product");
  let email = flagOf("email");

  if (refund) {
    if (!orderId) fail("--refund needs --order <the SIM… id the purchase printed>.");
    const [order] = await sql`select product_key, buyer_email from orders where ds24_order_id = ${orderId}`;
    if (!order) fail(`no order ${orderId} in this database.`);
    productKey ??= order.product_key;
    email ??= order.buyer_email;
  }

  const config = readProducts();
  if (!productKey) {
    fail(`--product <key> is needed. Keys in config/digistore-products.json: ${Object.keys(config.products).join(", ")}`);
  }
  const def = config.products[productKey];
  if (!def) fail(`"${productKey}" is not a key in config/digistore-products.json.`);
  const productId = devProductId(def);
  if (!productId) {
    fail(
      `"${productKey}" has no DEV product id yet — the app finds the product by that id, exactly as ` +
        "it will for a real purchase. Run `node run.mjs ds24-sync` once, then this again.",
    );
  }

  if (!email) {
    const [owner] = await sql`select email from users where role = 'owner' order by "createdAt" limit 1`;
    if (!owner) fail("no account to buy as — sign in once (the first sign-in in DEV is the owner), or pass --email.");
    email = owner.email;
  }

  orderId ??= simulatedOrderId();
  const transactionId = String(Date.now()).slice(-9);
  const message = simulatedMessage(capturedPayment(), {
    event: refund ? "on_refund" : "on_payment",
    orderId,
    transactionId,
    productId,
    email,
  });
  message.sha_sign = shaSign(message, process.env.DIGISTORE_IPN_PASSPHRASE);

  // 127.0.0.1 and nothing else: this command never talks to a deployed app.
  const url = `http://127.0.0.1:${appPort(flagOf("port"))}/api/ipn`;
  console.log(`→ ${refund ? "Refund" : "Purchase"} of "${productKey}" for ${email}, order ${orderId} → ${url}`);
  let status;
  let body;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(message).toString(),
    });
    status = response.status;
    body = (await response.text()).trim();
  } catch (error) {
    fail(`the app does not answer at ${url} (${error.cause?.code ?? error.message}). Start it: node run.mjs start`);
  }
  if (status !== 200 || body !== "OK") {
    fail(
      `the app answered ${status} "${body.slice(0, 120)}" — Digistore24 would retry this for days. ` +
        "`node run.mjs logs` says why; `node run.mjs ds24-ipn-verify --order " + orderId + "` checks the signature.",
    );
  }
  console.log('  ✓ the app answered 200 "OK"');

  const [order] = await sql`select status, member_id, product_key from orders where ds24_order_id = ${orderId}`;
  const grants = await sql`
    select ended_at, suspended_at, access_until from grants
     where ds24_purchase_id = ${orderId} and product_key = ${productKey}`;
  const active = grants.filter(
    (g) => !g.ended_at && !g.suspended_at && (!g.access_until || g.access_until > new Date()),
  );

  console.log(`  order ${orderId}: ${order ? `${order.status}, product "${order.product_key}"` : "NOT written"}`);
  if (refund) {
    if (active.length === 0) {
      console.log(`  ✓ access to "${productKey}" has ended.`);
    } else {
      fail(`the refund was accepted but access to "${productKey}" is still active — that is a defect, report it.`);
    }
    return;
  }
  if (active.length > 0) {
    // What `journey` shows as "tested" for the payment step (scripts/dev/proofs.mjs).
    recordProof("purchase-local");
    console.log(`  ✓ ${email} now has "${productKey}". Open /dashboard as that account to see it.`);
    console.log(`  End it again: node run.mjs ds24-ipn-simulate --refund --order ${orderId}`);
  } else if (order?.status === "refunded") {
    console.log(
      `  · order ${orderId} was refunded before — a refund ends access for good, so a later payment ` +
        "on the same order grants nothing. That is intended. For a new purchase leave out --order.",
    );
  } else if (order && !order.member_id) {
    console.log(
      `  · no account with ${email} yet — the order waits and is granted at that address's first sign-in.`,
    );
  } else {
    fail(`the order was written but no access was granted for "${productKey}". \`node run.mjs logs\` says why.`);
  }
}

function fail(message) {
  console.error(`✗ ${message}`);
  process.exitCode = 1;
  throw Object.assign(new Error(message), { reported: true });
}

