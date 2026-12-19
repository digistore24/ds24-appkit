// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// 🚨 An Operator signed in AS a member must not mint a key on their account: it
// would outlive the thirty minutes and stand in no impersonation record. The
// core's half of the same rule is `lib/credentials/impersonation-guard.test.ts`,
// and the mould is the same — the source is read, because the realistic failure
// is the check being moved below the write or dropped.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { blankComments } from "@/scripts/lib/source-text.mjs";
import { API_KEY_ERROR_CODES } from "./keys/rules";

const source = blankComments(readFileSync(new URL("./actions.ts", import.meta.url), "utf8"));

describe("minting a key during an impersonation", () => {
  it("is refused before anything is written", () => {
    const start = source.indexOf("export async function createApiKeyAction(");
    expect(start).toBeGreaterThan(-1);
    const next = source.indexOf("\nexport ", start + 1);
    const body = source.slice(start, next === -1 ? undefined : next);

    const guard = body.search(/session\.user\.impersonation/);
    const refusal = body.search(/ApiKeyError\("notWhileImpersonating"\)/);
    const write = body.search(/createKey\(/);
    expect(guard, "no impersonation check").toBeGreaterThan(-1);
    expect(refusal, "the check does not refuse").toBeGreaterThan(guard);
    expect(write, "the write it guards has moved — update this test").toBeGreaterThan(refusal);
  });

  it("has a sentence for the refusal", () => {
    expect(API_KEY_ERROR_CODES).toContain("notWhileImpersonating");
  });
});
