// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  affiliateFields,
  affiliateProblems,
  promolinkPrefix,
  salesPageUrlFor,
} from "./affiliate.mjs";
import { allProducts } from "./products";

describe("affiliateProblems — the registry block, refused before anything is sent", () => {
  it("accepts a block with a percentage, with and without autoAccept, and no block at all", () => {
    expect(
      affiliateProblems([
        { key: "a", affiliate: { commissionPercent: 30, autoAccept: true } },
        { key: "b", affiliate: { commissionPercent: 0 } },
        { key: "c" },
      ]),
    ).toEqual([]);
  });

  it.each([
    ["a string percentage", { commissionPercent: "30" }],
    ["above 100", { commissionPercent: 120 }],
    ["negative", { commissionPercent: -1 }],
    ["missing", {}],
    ["autoAccept as a string", { commissionPercent: 30, autoAccept: "true" }],
    ["an unknown field", { commissionPercent: 30, commission: 30 }],
  ])("refuses %s", (_label, affiliate) => {
    expect(affiliateProblems([{ key: "x", affiliate }])).not.toEqual([]);
  });

  it.each([null, 30, [], "30"])("refuses a block that is not an object: %o", (affiliate) => {
    expect(affiliateProblems([{ key: "x", affiliate }])).toHaveLength(1);
  });

  it("stays silent for the shipped registry", () => {
    expect(affiliateProblems(allProducts())).toEqual([]);
  });
});

describe("affiliateFields — what createProduct/updateProduct get", () => {
  const def = { affiliate: { commissionPercent: 30, autoAccept: true } };

  it("sends nothing without a block, so the backoffice keeps its value", () => {
    expect(affiliateFields({}, { creating: true, salesPageUrl: "https://app.example.com/" })).toEqual({});
  });

  it("sends the commission on create AND update", () => {
    for (const creating of [true, false]) {
      expect(affiliateFields(def, { creating, salesPageUrl: null })["data[affiliate_commission]"]).toBe("30");
    }
  });

  it("🚨 sends auto-accept on create only — updateProduct has no such field", () => {
    expect(affiliateFields(def, { creating: true, salesPageUrl: null })["data[is_affiliation_auto_accepted]"]).toBe("Y");
    expect(affiliateFields(def, { creating: false, salesPageUrl: null })).not.toHaveProperty(
      "data[is_affiliation_auto_accepted]",
    );
    expect(
      affiliateFields({ affiliate: { commissionPercent: 30, autoAccept: false } }, { creating: true, salesPageUrl: null })[
        "data[is_affiliation_auto_accepted]"
      ],
    ).toBe("N");
  });

  it("sends the sales page where there is one — the promolink leads there", () => {
    expect(affiliateFields(def, { creating: false, salesPageUrl: "https://app.example.com/" })["data[salespage_url]"]).toBe(
      "https://app.example.com/",
    );
    expect(affiliateFields(def, { creating: false, salesPageUrl: null })).not.toHaveProperty("data[salespage_url]");
  });
});

describe("salesPageUrlFor — only a public https address", () => {
  it("answers the origin of a deployed app", () => {
    expect(salesPageUrlFor("https://app.example.com/some/path")).toBe("https://app.example.com/");
  });

  it.each([null, "", "not a url", "http://app.example.com", "https://localhost:3000", "https://127.0.0.1", "https://box.local"])(
    "answers null for %o",
    (url) => {
      expect(salesPageUrlFor(url)).toBeNull();
    },
  );
});

describe("promolinkPrefix", () => {
  it("is Digistore24's redir path with the product id, the partner id left open", () => {
    expect(promolinkPrefix("220831")).toBe("https://www.checkout-ds24.com/redir/220831/");
  });
});
