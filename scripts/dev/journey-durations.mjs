// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// How long a step of the journey usually takes — MEASURED, never estimated.
//
// The question came from the launch feedback (2026-12): people starting out had
// no idea whether the next step was ten minutes or an afternoon, and planned
// their evening wrong. A number nobody measured would answer it with a guess in
// the voice of a fact, so a skill appears here ONLY if test runs measured it,
// and a step that was never measured prints nothing rather than a guess.
//
// Source: 30 test sessions of this template (2026-07-30 → 2026-09-15) and one
// complete customer walkthrough (2026-09-15), all on the same AI model. What is
// counted is the time the AGENT worked, and the number of answers it needed
// from the person. The person's own reading, thinking and testing is NOT in it
// — the simulated customer answered instantly — which is why every line that
// prints one of these says so (`describeTypical`).
//
// `n` is how many measurements stand behind the figure. Below 3 the line says
// "measured once/twice" rather than "typically", because one run is a sample.

/**
 * @typedef {{ minutes: string, answers: string, n: number }} Typical
 */

// Keyed by the row's STEP ("2.4"), or by its skill where it has no step
// (setup-machine) — not by skill alone: 1.4 and 2.1 are both performed by
// `build-app`, and the questions take minutes where a build stage takes half
// an hour.
/** @type {Readonly<Record<string, Typical>>} */
export const TYPICAL = Object.freeze({
  "setup-machine": { minutes: "1–3", answers: "1", n: 27 },
  "1.1": { minutes: "2–3", answers: "6–7", n: 3 }, // market-research
  "1.2": { minutes: "1–4", answers: "2–4", n: 7 }, // design
  "1.3": { minutes: "about 6", answers: "about 9", n: 1 }, // knowledge-intake
  "1.4": { minutes: "2–6", answers: "4–7", n: 16 }, // build-app: the questions up to the agreed plan
  // One turn per build stage; a plan usually has 3–4, and the first is the longest.
  "2.1": { minutes: "7–30 per build stage (usually 3–4 stages)", answers: "one per stage, plus your corrections", n: 26 },
  "2.2": { minutes: "2–5", answers: "about 4", n: 1 }, // setup-digistore
  "2.3h": { minutes: "about 5", answers: "about 3", n: 1 }, // ai-providers
  "2.3i": { minutes: "5–10", answers: "about 2", n: 2 }, // ai-chat-knowledge
  "2.4": { minutes: "12–22", answers: "2–3", n: 2 }, // salespage
  "2.5": { minutes: "about 9", answers: "about 3", n: 1 }, // ux-gateway
  "2.8": { minutes: "about 15", answers: "about 3", n: 1 }, // compliance-check
});

/**
 * One line for a step, or null when nothing was measured for it.
 *
 * @param {{ step?: string|null, skill?: string|null }|null|undefined} row
 * @returns {string|null}
 */
export function describeTypical(row) {
  const key = row ? (row.step ?? row.skill) : null;
  const t = key ? TYPICAL[key] : undefined;
  if (!t) return null;
  const how = t.n >= 3 ? "typically" : t.n === 2 ? "measured twice" : "measured once";
  return (
    `${how}: ${t.minutes} minutes of the agent's work and ${t.answers} answer(s) from you — ` +
    "plus your own time to read, decide and try it out."
  );
}
