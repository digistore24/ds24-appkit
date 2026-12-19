// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What `run.ts` does when the provider is busy, and when the answer is cut off.
//
// Field report 2026-11: the free Gemini tier refused several times in a row and
// each refusal reached a customer as "try again in a few minutes"; and a
// reasoning model spent its `maxTokens` thinking, so an evaluation arrived cut
// off — recorded `ok`, twice, with nothing anywhere saying so.
//
// The adapter is a stand-in (no network, no key); the recording is captured
// rather than written, exactly as `run.test.ts` does it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProviderError, isTruncated, type StreamEvent } from "./providers/types";
import type { UsageRecord } from "./usage";

const recorded: UsageRecord[] = [];
vi.mock("./usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./usage")>()),
  recordUsage: (record: UsageRecord) => void recorded.push(record),
}));

type Step = "refuse" | "fail" | { text: string; stopReason: string | null };
let script: Step[] = [];
let calls = 0;
const timeouts: number[] = [];

function next(): Step {
  calls += 1;
  return script.shift() ?? { text: "ok", stopReason: "end_turn" };
}

vi.mock("./providers/registry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./providers/registry")>()),
  adapterFor: () => ({
    key: "test-key",
    adapter: {
      async complete(request: { timeoutMs: number }) {
        timeouts.push(request.timeoutMs);
        const step = next();
        if (step === "refuse") throw new ProviderError("providerRefused", "429");
        if (step === "fail") throw new ProviderError("providerFailed", "500");
        return { text: step.text, usage: null, stopReason: step.stopReason, toolCalls: [] };
      },
      async *stream(): AsyncGenerator<StreamEvent> {
        const step = next();
        if (step === "refuse") throw new ProviderError("providerRefused", "429");
        if (step === "fail") throw new ProviderError("providerFailed", "500");
        yield { type: "delta", text: step.text };
        yield { type: "done", usage: null, stopReason: step.stopReason };
      },
    },
  }),
  imageAdapterFor: () => {
    throw new Error("not used here");
  },
}));

const { runTask, streamTask, RETRY_DELAYS_MS } = await import("./run");

const input = { messages: [{ role: "user" as const, content: "hi" }] };

beforeEach(() => {
  recorded.length = 0;
  timeouts.length = 0;
  script = [];
  calls = 0;
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return promise;
}

describe("isTruncated — every company's word for 'ran into maxTokens'", () => {
  it("knows them all, and nothing else", () => {
    for (const reason of ["max_tokens", "length", "model_length", "MAX_TOKENS"]) {
      expect(isTruncated(reason), reason).toBe(true);
    }
    for (const reason of ["end_turn", "stop", "STOP", "tool_calls", "tool_use", null, undefined]) {
      expect(isTruncated(reason), String(reason)).toBe(false);
    }
  });
});

describe("runTask — a busy provider is tried again", () => {
  it("retries a refusal and returns the answer that came", async () => {
    script = ["refuse", "refuse", { text: "finally", stopReason: "end_turn" }];
    const result = await settle(runTask("chat", input));
    expect(result.text).toBe("finally");
    expect(calls).toBe(3);
    // One row per attempt: the refusals are what an Operator needs to see.
    expect(recorded.map((r) => r.outcome)).toEqual(["providerRefused", "providerRefused", "ok"]);
  });

  it("gives up after the last retry with the provider's own error", async () => {
    script = ["refuse", "refuse", "refuse", { text: "never", stopReason: "end_turn" }];
    const outcome = settle(runTask("chat", input).catch((e) => e));
    expect(await outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(RETRY_DELAYS_MS.length + 1);
  });

  it("does not retry when the caller says so (the live check)", async () => {
    script = ["refuse", { text: "hidden", stopReason: "end_turn" }];
    const outcome = settle(runTask("chat", { ...input, retry: false }).catch((e) => e));
    expect(await outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(1);
  });

  it("never retries anything but a refusal", async () => {
    script = ["fail", { text: "would have worked", stopReason: "end_turn" }];
    const outcome = settle(runTask("chat", input).catch((e) => e));
    expect(await outcome).toMatchObject({ code: "providerFailed" });
    expect(calls).toBe(1);
  });

  it("🚨 stays inside the task's time budget — a retry gets what is LEFT, never a fresh one", async () => {
    script = ["refuse", { text: "ok", stopReason: "end_turn" }];
    await settle(runTask("chat", input));
    expect(timeouts).toHaveLength(2);
    expect(timeouts[1]).toBeLessThan(timeouts[0]);
    expect(timeouts[0] - timeouts[1]).toBeGreaterThanOrEqual(RETRY_DELAYS_MS[0]);
  });
});

describe("runTask — an answer cut off at maxTokens says so", () => {
  it("returns truncated and warns with what to change", async () => {
    script = [{ text: "half an eval", stopReason: "MAX_TOKENS" }];
    const result = await settle(runTask("chat", input));
    expect(result.truncated).toBe(true);
    expect(result.text).toBe("half an eval");
    const warned = vi.mocked(console.warn).mock.calls.flat().join("\n");
    expect(warned).toMatch(/maxTokens=\d+/);
    expect(warned).toContain("docs/ai-providers.md");
  });

  it("a normal stop is not truncated, and warns nothing", async () => {
    script = [{ text: "done", stopReason: "end_turn" }];
    const result = await settle(runTask("chat", input));
    expect(result.truncated).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe("streamTask — retried only before anything went out", () => {
  async function collect(): Promise<StreamEvent[]> {
    const events: StreamEvent[] = [];
    const run = (async () => {
      for await (const event of streamTask("chat", input)) events.push(event);
    })();
    await vi.runAllTimersAsync();
    await run;
    return events;
  }

  it("a refusal before the first token is retried, and the reader sees one answer", async () => {
    script = ["refuse", { text: "hello", stopReason: "end_turn" }];
    const events = await collect();
    expect(calls).toBe(2);
    expect(events.filter((e) => e.type === "delta")).toHaveLength(1);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].outcome).toBe("ok");
  });

  it("warns when the stream ends at maxTokens", async () => {
    script = [{ text: "cut", stopReason: "length" }];
    await collect();
    expect(vi.mocked(console.warn).mock.calls.flat().join("\n")).toMatch(/cut off/);
  });
});
