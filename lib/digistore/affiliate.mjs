// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The partner (affiliate) programme of an offering — ONE implementation for
// the app (`lib/digistore/products.ts` validates the registry with it,
// `/partner` reads it) and for `scripts/ds24/sync-products.mjs` (which writes
// it to Digistore24). Plain `.mjs` so the script needs no build.
//
// The registry entry:
//
//   "affiliate": { "commissionPercent": 30, "autoAccept": true }
//
// Three facts from Digistore24 decide its shape (API source in the factory,
// help centre read 2026-12-19 — `docs/digistore-affiliates.md`):
//
//   · `createProduct` DEFAULTS `affiliate_commission` to 0. A product the sync
//     creates without this block pays partners nothing, so an affiliate who
//     signs up promotes it for free — and nobody is told. With the block, the
//     rate is sent on create AND on every update, so the registry is the one
//     place it is authored, like the price.
//   · `is_affiliation_auto_accepted` exists on `createProduct` ONLY —
//     `updateProduct` has no such field. On an existing product it is set in
//     the backoffice (Affiliates & partners → Quick setup); the sync says so.
//   · A promolink leads to the SALES PAGE stored on the product
//     (`salespage_url`). Without one, a partner's visitor lands on the bare
//     order form. The sync sends the app's own address when the block is
//     present and the environment has a public one.
//
// The commission is a percentage of what is left after VAT and Digistore24's
// fee, not of the price — which is why nothing here turns it into an amount.

/** Where a promolink starts: `<base>/<product id>/<affiliate id>/<campaign key>`. */
export const PROMOLINK_BASE = "https://www.checkout-ds24.com/redir";

const KNOWN_KEYS = new Set(["commissionPercent", "autoAccept"]);

/**
 * The registry entries whose `affiliate` block the sync could not describe,
 * as messages. Pure and list-taking, like the other registry checks.
 *
 * @param {ReadonlyArray<{ key: string, affiliate?: unknown }>} products
 * @returns {string[]}
 */
export function affiliateProblems(products) {
  const problems = [];
  for (const { key, affiliate } of products) {
    if (affiliate === undefined) continue;
    if (affiliate === null || typeof affiliate !== "object" || Array.isArray(affiliate)) {
      problems.push(`"${key}": "affiliate" must be an object like { "commissionPercent": 30 }`);
      continue;
    }
    const block = /** @type {Record<string, unknown>} */ (affiliate);
    for (const field of Object.keys(block)) {
      if (!KNOWN_KEYS.has(field)) problems.push(`"${key}": "affiliate.${field}" is not a field (commissionPercent, autoAccept)`);
    }
    const pct = block.commissionPercent;
    if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0 || pct > 100) {
      problems.push(`"${key}": "affiliate.commissionPercent" must be a number from 0 to 100 — it is ${JSON.stringify(pct)}`);
    }
    if (block.autoAccept !== undefined && typeof block.autoAccept !== "boolean") {
      problems.push(`"${key}": "affiliate.autoAccept" must be true or false (or absent) — it is ${JSON.stringify(block.autoAccept)}`);
    }
  }
  return problems;
}

/**
 * The `data[…]` fields an offering's partner programme adds to
 * createProduct/updateProduct. Empty without an `affiliate` block — then the
 * sync sends nothing and whatever the backoffice says stays.
 *
 * @param {{ affiliate?: { commissionPercent: number, autoAccept?: boolean } }} def
 * @param {{ creating: boolean, salesPageUrl: string | null }} context
 * @returns {Record<string, string>}
 */
export function affiliateFields(def, { creating, salesPageUrl }) {
  const block = def.affiliate;
  if (!block) return {};
  /** @type {Record<string, string>} */
  const fields = {
    "data[affiliate_commission]": String(block.commissionPercent),
  };
  // createProduct only — updateProduct does not know the field.
  if (creating && typeof block.autoAccept === "boolean") {
    fields["data[is_affiliation_auto_accepted]"] = block.autoAccept ? "Y" : "N";
  }
  if (salesPageUrl) fields["data[salespage_url]"] = salesPageUrl;
  return fields;
}

/**
 * The address a promolink should lead to — the app's home page, its
 * salespage — or null where Digistore24 could not use it: no address, not
 * https, or a machine of the developer's own.
 *
 * @param {string | null | undefined} appUrl
 * @returns {string | null}
 */
export function salesPageUrlFor(appUrl) {
  if (!appUrl) return null;
  let url;
  try {
    url = new URL(appUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname) || url.hostname.endsWith(".local")) return null;
  return `${url.origin}/`;
}

/**
 * The promolink of a product WITHOUT the partner's own id — that part is
 * theirs to fill in, so `/partner` shows it as a placeholder after this.
 *
 * @param {string} productId
 * @returns {string}
 */
export function promolinkPrefix(productId) {
  return `${PROMOLINK_BASE}/${encodeURIComponent(productId)}/`;
}
