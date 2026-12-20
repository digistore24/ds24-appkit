// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// `fallback` in config/ai-models.json — the standby company for one task.
// What it resolves to on this machine, and every way the file can get it wrong,
// said at check time rather than in the one moment the standby is needed.
// The switch itself (when it happens, and when never) is run-resilience.test.ts.
import { describe, expect, it } from "vitest";

import { PROVIDER_DEFAULT_IMAGE_MODELS, PROVIDER_DEFAULT_MODELS } from "./providers/ids.mjs";
import { bindingProblems, resolveFallback } from "./task-rules.mjs";

const ALL = ["anthropic", "openai", "gemini", "mistral", "openrouter"];

function chatWith(fallback: unknown, provider = "anthropic") {
  return {
    default: { provider: "auto", model: "auto" },
    tasks: { chat: { provider, model: provider === "auto" ? "auto" : "my-model", fallback } },
  };
}

/** The problems that are about the standby — the rest of the file is another test's. */
function standbyProblems(config: unknown, configured = ALL): string[] {
  return bindingProblems(config, configured).filter((p: string) => /fallback/.test(p));
}

describe("resolveFallback", () => {
  it("a named standby with its key resolves, on its own default model for 'auto'", () => {
    const config = chatWith({ provider: "openai", model: "auto" });
    expect(resolveFallback(config, "chat", ["anthropic", "openai"])).toEqual({
      provider: "openai",
      model: PROVIDER_DEFAULT_MODELS.openai,
      providerOptions: {},
    });
  });

  it("keeps a pinned model and the standby's OWN options — never the first provider's", () => {
    const config = {
      tasks: {
        chat: {
          provider: "anthropic",
          model: "x",
          providerOptions: { thinking: { type: "enabled" } },
          fallback: { provider: "openai", model: "gpt-pinned", providerOptions: { reasoning_effort: "low" } },
        },
      },
    };
    expect(resolveFallback(config, "chat", ALL)).toEqual({
      provider: "openai",
      model: "gpt-pinned",
      providerOptions: { reasoning_effort: "low" },
    });
  });

  it("an image task's 'auto' model is the standby's IMAGE model", () => {
    const config = { tasks: { image: { provider: "openai", model: "auto", fallback: { provider: "gemini" } } } };
    expect(resolveFallback(config, "image", ALL)?.model).toBe(PROVIDER_DEFAULT_IMAGE_MODELS.gemini);
  });

  it.each([
    ["no fallback at all", { tasks: { chat: { provider: "anthropic" } } }, ALL],
    ["a standby without its key on this machine", chatWith({ provider: "openai" }), ["anthropic"]],
    ["the same company as the first choice", chatWith({ provider: "anthropic" }), ALL],
    ["a first choice of 'auto'", chatWith({ provider: "openai" }, "auto"), ALL],
    ["'auto' as the standby", chatWith({ provider: "auto" }), ALL],
    ["a misspelt company", chatWith({ provider: "openia" }), ALL],
    ["a string instead of an object", chatWith("openai"), ALL],
  ])("is null for %s — the call then ends with the first company's refusal", (_, config, configured) => {
    expect(resolveFallback(config, "chat", configured)).toBeNull();
  });

  it("is null for a company that cannot do the task's kind of work", () => {
    const config = { tasks: { image: { provider: "openai", fallback: { provider: "anthropic" } } } };
    expect(resolveFallback(config, "image", ALL)).toBeNull();
  });
});

describe("bindingProblems — every wrong standby is named, with the fix", () => {
  it("a correct standby is no problem", () => {
    expect(standbyProblems(chatWith({ provider: "openai", model: "auto" }))).toEqual([]);
  });

  it("the shipped config has no standby and no problem", async () => {
    const shipped = (await import("@/config/ai-models.json")).default;
    expect(standbyProblems(shipped)).toEqual([]);
  });

  it.each([
    ["on default", { default: { provider: "anthropic", fallback: { provider: "openai" } } }, /per TASK, never on default/],
    ["not an object", chatWith("openai"), /must be an object/],
    ["an unknown field", chatWith({ provider: "openai", maxTokens: 9 }), /unknown field\(s\) "maxTokens"/],
    ["'auto' as the standby", chatWith({ provider: "auto" }), /"auto" cannot be a standby/],
    ["a misspelt company", chatWith({ provider: "openia" }), /"openia" is not a provider/],
    ["a first choice of 'auto'", chatWith({ provider: "openai" }, "auto"), /needs a first choice/],
    ["the same company twice", chatWith({ provider: "anthropic" }), /already runs on/],
    [
      "another company's options",
      chatWith({ provider: "openai", providerOptions: { thinking: {} } }),
      /providerOptions\."thinking": that is anthropic vocabulary/,
    ],
    [
      "a standby that cannot draw",
      { tasks: { image: { provider: "openai", fallback: { provider: "anthropic" } } } },
      /cannot produce image/,
    ],
  ])("%s", (_, config, message) => {
    const problems = standbyProblems(config);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(message);
  });

  it("a standby whose key is missing says what happens then, and which variable to set", () => {
    const problems = standbyProblems(chatWith({ provider: "openai" }), ["anthropic"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/OPENAI_API_KEY is not set/);
    expect(problems[0]).toMatch(/ends with its refusal/);
  });

  it("a _comment inside the standby is allowed, like everywhere in this file", () => {
    expect(standbyProblems(chatWith({ _comment: "for outages", provider: "openai" }))).toEqual([]);
  });
});
