// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// This app's own config/embeds.json, read once. Every reader inside the app goes
// through here; the rules are `./policy.mjs`.
import raw from "@/config/embeds.json";

import { type EmbedConfig, embedConfigFrom, embedProblems } from "./policy.mjs";

const problems = embedProblems(raw);
if (problems.length > 0) {
  // The shape `node run.mjs errors` reads. Nothing is allowed while it stands.
  console.error(`[embeds] Error: config/embeds.json is ignored as a whole: ${problems.join("; ")}`);
}

const config = embedConfigFrom(raw);

export function embedConfig(): EmbedConfig {
  return config;
}
