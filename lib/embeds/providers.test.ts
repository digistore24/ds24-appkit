// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { embedTarget } from "./providers.mjs";

describe("embedTarget: whose address an <Embed> was given", () => {
  it.each(["/embed/form", "/", "embed/form", "?x=1"])("%j is a page of this app", (src) => {
    expect(embedTarget(src)).toBe("own");
  });

  it.each([
    "https://evil.example/x",
    " https://evil.example/x",
    "HTTPS://evil.example/x",
    "//evil.example/x",
    "/\\evil.example/x",
    "\\\\evil.example/x",
    "/\t/evil.example/x",
  ])("🚨 %j is another website, so the visitor is asked first", (src) => {
    const target = embedTarget(src);
    expect(target).toBeInstanceOf(URL);
    expect((target as URL).host).toBe("evil.example");
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "https://"])("%j is neither, and nothing is shown", (src) => {
    expect(embedTarget(src)).toBeNull();
  });
});
