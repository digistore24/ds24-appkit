// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The ceiling is the point, so every test here is about what happens AT it:
// an announced length over it, a stream that crosses it without announcing
// anything, and the two shapes a route hands the body to afterwards.
import { describe, expect, it } from "vitest";

import { cappedRequest, readBodyBytes, readJsonBody, readBodyText } from "./request-body";

/** A request whose body arrives in `chunks`, announcing nothing about its length. */
function chunked(chunks: string[], init: RequestInit = {}): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Request("http://app.test/x", {
    method: "POST",
    body: stream,
    ...init,
    ...({ duplex: "half" } as object),
  });
}

describe("readBodyBytes — never more than the ceiling in memory", () => {
  it("reads a body under the ceiling whole", async () => {
    const result = await readBodyBytes(chunked(["ab", "cd"]), 10);
    expect(result).toEqual({ ok: true, value: new TextEncoder().encode("abcd") });
  });

  it("refuses an announced length over the ceiling before reading a byte", async () => {
    const request = new Request("http://app.test/x", {
      method: "POST",
      body: "x",
      headers: { "content-length": "999999" },
    });
    expect(await readBodyBytes(request, 10)).toEqual({ ok: false, reason: "tooLarge" });
  });

  it("🚨 a chunked body that announces nothing is stopped the moment it crosses the ceiling", async () => {
    // The old two-step (`content-length`, then measure after `text()`) let
    // exactly this body through into memory whole. Here the third chunk is
    // never pulled.
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 10) controller.close();
        else controller.enqueue(new Uint8Array(4));
      },
    });
    const request = new Request("http://app.test/x", {
      method: "POST",
      body: stream,
      ...({ duplex: "half" } as object),
    });
    expect(await readBodyBytes(request, 9)).toEqual({ ok: false, reason: "tooLarge" });
    expect(pulled).toBeLessThan(10);
  });

  it("exactly the ceiling is allowed", async () => {
    const result = await readBodyBytes(chunked(["abcde"]), 5);
    expect(result.ok).toBe(true);
  });

  it("an empty body is empty, not a refusal", async () => {
    const request = new Request("http://app.test/x", { method: "POST" });
    expect(await readBodyBytes(request, 5)).toEqual({ ok: true, value: new Uint8Array(0) });
  });

  it("a stream that errors is unreadable, not too large", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("boom"));
      },
    });
    const request = new Request("http://app.test/x", {
      method: "POST",
      body: stream,
      ...({ duplex: "half" } as object),
    });
    expect(await readBodyBytes(request, 50)).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("readBodyText / readJsonBody", () => {
  it("decodes UTF-8 and measures BYTES, not characters", async () => {
    // "ü" is two bytes. Four characters, five bytes, ceiling four.
    expect(await readBodyText(chunked(["abcü"]), 4)).toEqual({ ok: false, reason: "tooLarge" });
    expect(await readBodyText(chunked(["abcü"]), 5)).toEqual({ ok: true, value: "abcü" });
  });

  it("parses JSON under the ceiling and calls malformed JSON unreadable", async () => {
    expect(await readJsonBody(chunked(['{"a":1}']), 100)).toEqual({ ok: true, value: { a: 1 } });
    expect(await readJsonBody(chunked(["{not json"]), 100)).toEqual({ ok: false, reason: "unreadable" });
    expect(await readJsonBody(chunked(['{"a":1}']), 3)).toEqual({ ok: false, reason: "tooLarge" });
  });
});

describe("cappedRequest — for the one parser that has to read the stream itself", () => {
  it("refuses an announced length over the ceiling up front", () => {
    const request = new Request("http://app.test/x", {
      method: "POST",
      body: "x",
      headers: { "content-length": "999999" },
    });
    expect(cappedRequest(request, 10)).toBeNull();
  });

  it("hands a parser a stream that ERRORS past the ceiling instead of buffering", async () => {
    const capped = cappedRequest(chunked(["0123", "4567", "89ab"]), 9);
    expect(capped).not.toBeNull();
    await expect(capped!.text()).rejects.toThrow();
  });

  it("passes a body under the ceiling through unchanged, headers included", async () => {
    const capped = cappedRequest(chunked(["hello"], { headers: { "x-test": "1" } }), 9);
    expect(await capped!.text()).toBe("hello");
    expect(capped!.headers.get("x-test")).toBe("1");
    expect(capped!.method).toBe("POST");
  });
});
