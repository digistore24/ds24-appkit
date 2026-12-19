// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { embedConfigFrom } from "@/lib/embeds/policy.mjs";
import { findRawElements } from "../ux/rules.mjs";
import { blockedEmbeds, foreignEmbeds } from "./scan.mjs";

const PAGE = `
// <iframe src="https://comment.example.com" />
export const Page = () => (
  <>
    <Embed
      title="Book a call"
      src="https://calendly.com/you/30min"
    />
    <iframe src={\`https://www.youtube.com/embed/\${id}\`} />
    <Script strategy="lazyOnload" src="https://w.example.com/w.js"></Script>
    <Embed src="/embed/own" title="own" />
    <Embed src={url} title="unknown" /><img src="https://img.example.com/a.png" />
  </>
);`;

describe("foreignEmbeds", () => {
  it("finds what is written in the code, at its line, and leaves comments and other tags alone", () => {
    expect(foreignEmbeds(PAGE)).toEqual([
      { line: 5, origin: "https://calendly.com", use: "frame" },
      { line: 9, origin: "https://www.youtube.com", use: "frame" },
      { line: 10, origin: "https://w.example.com", use: "script" },
    ]);
  });

  it("reports only what the config does not allow for that use", () => {
    const config = embedConfigFrom({
      embeds: ["youtube", { origin: "https://w.example.com", for: ["frame"] }],
    });
    expect(blockedEmbeds(PAGE, config).map((hit) => hit.origin)).toEqual([
      "https://calendly.com",
      "https://w.example.com",
    ]);
  });
});

describe("a hand-written iframe", () => {
  it("is refused by ux-check: only <Embed> asks the visitor first", () => {
    expect(findRawElements('<iframe src="https://www.youtube.com/embed/x" />')).toMatchObject([
      { found: "<iframe>", kind: "hard" },
    ]);
  });
});
