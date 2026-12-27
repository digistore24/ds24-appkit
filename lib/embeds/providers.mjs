// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The services people ask for by name, and the addresses each one needs.
//
// So that "allow Calendly" is one word rather than a search for hostnames. An
// entry lists what the plain embed needs and nothing beyond it. A service that
// is not here is allowed by its address:
//   node run.mjs embed allow https://widget.example.com
//
// Deliberately absent: analytics and advertising. They need the visitor's
// consent before anything loads (docs/compliance.md § 2), and one word that
// switches them on would be one word past that question.

/**
 * @typedef {"frame" | "script" | "style" | "image" | "media" | "connect" | "font"} EmbedUse
 * @typedef {{ label: string, sources: Partial<Record<EmbedUse, string[]>>, permissions?: string[] }} Provider
 */

/** @type {Record<string, Provider>} */
export const PROVIDERS = {
  youtube: {
    label: "YouTube",
    sources: { frame: ["https://www.youtube-nocookie.com", "https://www.youtube.com"] },
  },
  vimeo: { label: "Vimeo", sources: { frame: ["https://player.vimeo.com"] } },
  loom: { label: "Loom", sources: { frame: ["https://www.loom.com"] } },
  spotify: { label: "Spotify", sources: { frame: ["https://open.spotify.com"] } },
  calendly: { label: "Calendly", sources: { frame: ["https://calendly.com"] } },
  typeform: { label: "Typeform", sources: { frame: ["https://form.typeform.com"] } },
  tally: { label: "Tally", sources: { frame: ["https://tally.so"] } },
  "google-maps": { label: "Google Maps", sources: { frame: ["https://www.google.com"] } },
};

/**
 * The provider an address belongs to, or null.
 *
 * @param {string} origin
 * @returns {string | null}
 */
export function providerFor(origin) {
  for (const [name, provider] of Object.entries(PROVIDERS)) {
    if (Object.values(provider.sources).some((list) => list.includes(origin))) return name;
  }
  return null;
}

/**
 * Whose address an <Embed> was given: "own" for a page of this app, the parsed
 * URL for another website, null for something that is neither.
 *
 * Resolved the way a browser resolves it, never guessed from how the text
 * starts: `//evil.example`, ` https://…` and `/\evil.example` all lead to
 * another website, and a frame taken for our own loads without asking anybody.
 *
 * @param {string} src
 * @returns {"own" | URL | null}
 */
export function embedTarget(src) {
  const app = "https://app.invalid";
  try {
    const url = new URL(src, app);
    if (url.origin === app) return "own";
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}
