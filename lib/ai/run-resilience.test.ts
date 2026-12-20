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

type Step = "refuse" | "fail" | "partial" | { text: string; stopReason: string | null };
let script: Step[] = [];
let calls = 0;
const timeouts: number[] = [];
/** Which company each attempt went to, and with what — the standby's own model and options. */
const asked: { provider: string; model: string; providerOptions: unknown }[] = [];

// The binding under test: the real one, plus a standby when a test sets one.
let standby: { provider: string; model: string; providerOptions: Record<string, unknown> } | null = null;
let timeoutOverride: number | null = null;
vi.mock("./tasks", async (importOriginal) => {
  const real = await importOriginal<typeof import("./tasks")>();
  return {
    ...real,
    bindingFor: (task: Parameters<typeof real.bindingFor>[0]) => ({
      ...real.bindingFor(task),
      provider: "anthropic",
      model: "first-model",
      providerOptions: { thinking: { type: "enabled" } },
      ...(timeoutOverride === null ? {} : { timeoutMs: timeoutOverride }),
      fallback: standby,
    }),
  };
});

function next(): Step {
  calls += 1;
  return script.shift() ?? { text: "ok", stopReason: "end_turn" };
}

vi.mock("./providers/registry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./providers/registry")>()),
  adapterFor: (provider: string) => ({
    key: "test-key",
    adapter: {
      async complete(request: { timeoutMs: number; model: string; providerOptions: unknown }) {
        timeouts.push(request.timeoutMs);
        asked.push({ provider, model: request.model, providerOptions: request.providerOptions });
        const step = next();
        if (step === "refuse") throw new ProviderError("providerRefused", "429");
        if (step === "fail" || step === "partial") throw new ProviderError("providerFailed", "500");
        return { text: step.text, usage: null, stopReason: step.stopReason, toolCalls: [] };
      },
      async *stream(request: { model: string; providerOptions: unknown }): AsyncGenerator<StreamEvent> {
        asked.push({ provider, model: request.model, providerOptions: request.providerOptions });
        const step = next();
        if (step === "refuse") throw new ProviderError("providerRefused", "429");
        if (step === "fail") throw new ProviderError("providerFailed", "500");
        if (step === "partial") {
          yield { type: "delta", text: "half" };
          throw new ProviderError("providerRefused", "529 mid-stream");
        }
        yield { type: "delta", text: step.text };
        yield { type: "done", usage: null, stopReason: step.stopReason };
      },
    },
  }),
  imageAdapterFor: (provider: string) => ({
    key: "test-key",
    adapter: {
      async createImage(request: { model: string; providerOptions: unknown }) {
        asked.push({ provider, model: request.model, providerOptions: request.providerOptions });
        const step = next();
        if (step === "refuse") throw new ProviderError("providerRefused", "429");
        if (step === "fail") throw new ProviderError("providerFailed", "500");
        return { images: [{ bytes: new Uint8Array([1]), mimeType: "image/png" }], usage: null };
      },
    },
  }),
}));

const { runTask, runImageTask, streamTask, RETRY_DELAYS_MS } = await import("./run");

const input = { messages: [{ role: "user" as const, content: "hi" }] };

beforeEach(() => {
  recorded.length = 0;
  timeouts.length = 0;
  script = [];
  calls = 0;
  asked.length = 0;
  standby = null;
  timeoutOverride = null;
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

async function collect(): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  const run = (async () => {
    for await (const event of streamTask("chat", input)) events.push(event);
  })();
  await vi.runAllTimersAsync();
  await run;
  return events;
}

describe("streamTask — retried only before anything went out", () => {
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

// ── The standby (`fallback` in config/ai-models.json) ───────────────────────

const OPENAI = { provider: "openai", model: "standby-model", providerOptions: { reasoning_effort: "low" } };
const busy = () => Array.from({ length: RETRY_DELAYS_MS.length + 1 }, () => "refuse" as const);

describe("runTask — the standby answers when the first company stays busy", () => {
  it("after the retries, ONE attempt at the standby, with ITS model and ITS options", async () => {
    standby = OPENAI;
    script = [...busy(), { text: "from the standby", stopReason: "stop" }];
    const result = await settle(runTask("chat", input));

    expect(result).toMatchObject({ text: "from the standby", provider: "openai", model: "standby-model" });
    expect(asked.map((a) => a.provider)).toEqual([...busy().map(() => "anthropic"), "openai"]);
    // 🚨 The first company's options never travel: `thinking` would be an error at OpenAI.
    expect(asked.at(-1)).toMatchObject({ model: "standby-model", providerOptions: { reasoning_effort: "low" } });
    // Every attempt has its row, under the company that made it — the cost page bills the right account.
    expect(recorded.map((r) => `${r.provider}:${r.outcome}`)).toEqual([
      ...busy().map(() => "anthropic:providerRefused"),
      "openai:ok",
    ]);
    expect(vi.mocked(console.warn).mock.calls.flat().join("\n")).toMatch(/asking the standby openai/);
  });

  it("a busy standby is asked once, never retried — the error is its own", async () => {
    standby = OPENAI;
    script = [...busy(), "refuse", { text: "never", stopReason: "stop" }];
    const outcome = await settle(runTask("chat", input).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(busy().length + 1);
  });

  it("🚨 never switches for anything but a refusal — a broken key must stay visible", async () => {
    standby = OPENAI;
    script = ["fail", { text: "would have hidden it", stopReason: "stop" }];
    const outcome = await settle(runTask("chat", input).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerFailed" });
    expect(asked.map((a) => a.provider)).toEqual(["anthropic"]);
  });

  it("never switches for the live check (retry: false) — it must report the busy provider", async () => {
    standby = OPENAI;
    script = ["refuse", { text: "hidden", stopReason: "stop" }];
    const outcome = await settle(runTask("chat", { ...input, retry: false }).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(1);
  });

  it("never switches with too little of the budget left", async () => {
    standby = OPENAI;
    timeoutOverride = 4_000; // no retry fits, and neither does a standby
    script = ["refuse", { text: "too late", stopReason: "stop" }];
    const outcome = await settle(runTask("chat", input).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(1);
  });

  it("without a standby, nothing changes: the first company's refusal", async () => {
    script = [...busy(), { text: "never", stopReason: "stop" }];
    const outcome = await settle(runTask("chat", input).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerRefused" });
    expect(asked.every((a) => a.provider === "anthropic")).toBe(true);
  });
});

describe("streamTask — the standby, only before the first token", () => {
  it("switches before anything went out; the reader sees ONE answer", async () => {
    standby = OPENAI;
    script = [...busy(), { text: "standby stream", stopReason: "stop" }];
    const events = await collect();
    expect(events.filter((e) => e.type === "delta")).toEqual([{ type: "delta", text: "standby stream" }]);
    // The stream's own row names the standby; the first company's refusal keeps its row.
    expect(recorded.map((r) => `${r.provider}:${r.outcome}`)).toEqual([
      "anthropic:providerRefused",
      "openai:ok",
    ]);
  });

  it("🚨 never after a token went out — half from one company, half from another is no answer", async () => {
    standby = OPENAI;
    script = ["partial", { text: "would be glued on", stopReason: "stop" }];
    const events: StreamEvent[] = [];
    const run = (async () => {
      for await (const event of streamTask("chat", input)) events.push(event);
    })().catch((e) => e);
    await vi.runAllTimersAsync();
    expect(await run).toMatchObject({ code: "providerRefused" });
    expect(asked.map((a) => a.provider)).toEqual(["anthropic"]);
    expect(recorded.map((r) => `${r.provider}:${r.outcome}`)).toEqual(["anthropic:providerRefused"]);
  });
});

describe("runImageTask — the standby draws when the first company is busy", () => {
  it("one refusal, one picture from the standby, two rows", async () => {
    standby = { provider: "gemini", model: "standby-image", providerOptions: {} };
    script = ["refuse"];
    const result = await settle(runImageTask("image", { prompt: "a cat" }));
    expect(result).toMatchObject({ provider: "gemini", model: "standby-image" });
    expect(recorded.map((r) => `${r.provider}:${r.outcome}`)).toEqual([
      "anthropic:providerRefused",
      "gemini:ok",
    ]);
  });

  it("without a standby, a refusal is the answer — pictures are not retried", async () => {
    script = ["refuse"];
    const outcome = await settle(runImageTask("image", { prompt: "a cat" }).catch((e) => e));
    expect(outcome).toMatchObject({ code: "providerRefused" });
    expect(calls).toBe(1);
  });
});
