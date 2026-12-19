// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { hasPartnerProgramme, partnerLinkProblems, partnerLinks, partnerOffers } from "./partner";
import type { ProductDef } from "./products";

const coaching = {
  key: "coaching",
  name: "Coaching",
  kind: "one_time",
  affiliate: { commissionPercent: 40, autoAccept: true },
  productIds: { prod: { de: "111", en: "222" } },
} as unknown as ProductDef;
const course = {
  key: "course",
  name: "Course",
  kind: "one_time",
  affiliate: { commissionPercent: 0 },
  productIds: { prod: { de: "333" } },
} as unknown as ProductDef;
const plain = { key: "plain", name: "Plain", kind: "one_time" } as unknown as ProductDef;

describe("partnerOffers — derived from the registry, never kept beside it", () => {
  it("offers only what pays a commission above 0", () => {
    expect(partnerOffers("de", "prod", [coaching, course, plain]).map((o) => o.key)).toEqual(["coaching"]);
  });

  it("builds the promolink from the product of the visitor's language", () => {
    expect(partnerOffers("en", "prod", [coaching])[0].promolinkPrefix).toBe(
      "https://www.checkout-ds24.com/redir/222/",
    );
    expect(partnerOffers("de", "prod", [coaching])[0].promolinkPrefix).toBe(
      "https://www.checkout-ds24.com/redir/111/",
    );
  });

  it("has no promolink before the product exists", () => {
    const unsynced = { ...coaching, productIds: {} } as unknown as ProductDef;
    expect(partnerOffers("de", "prod", [unsynced])[0].promolinkPrefix).toBeNull();
  });

  it("is a programme only while something pays", () => {
    expect(hasPartnerProgramme([coaching, plain])).toBe(true);
    expect(hasPartnerProgramme([course, plain])).toBe(false);
  });

  it("the shipped registry has no programme — /partner is a 404 until somebody sets one", () => {
    expect(hasPartnerProgramme()).toBe(false);
  });
});

describe("config/partner.json — https or null, nothing else", () => {
  it("passes https and null", () => {
    expect(partnerLinkProblems({ invitationUrl: "https://www.digistore24.com/x", materialsUrl: null })).toEqual([]);
  });

  it.each(["http://example.com", "javascript:alert(1)", "not a url", 42])("refuses %o", (value) => {
    expect(partnerLinkProblems({ invitationUrl: value })).toHaveLength(1);
  });

  it("the shipped file is valid and empty", () => {
    expect(partnerLinks()).toEqual({ invitationUrl: null, materialsUrl: null });
  });
});
