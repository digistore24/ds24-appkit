// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What a browser reports when the page policy stopped something, as ONE log line.
//
// The line goes through the same log `node run.mjs errors` reads, on this machine
// and on a deployed app, so a blocked embed shows up where everything else does.
//
// 🚨 **Anybody can send such a report, so nothing in it is believed or repeated.**
// The address is reduced to a parsed origin, the page to a path made of harmless
// characters, and free text (`script-sample`, the policy itself) is dropped. Two
// readers are protected by that: the log, and the coding agent that reads it and
// must not find a stranger's sentence there.
import { providerFor } from "./providers.mjs";
import { USES, isPlainHost } from "./policy.mjs";

const MAX_PATH = 80;

/** A page path with ids and anything unexpected taken out. */
function pagePath(documentUri: unknown): string {
  try {
    const { pathname } = new URL(String(documentUri));
    const path = pathname
      .split("/")
      .map((segment) => (/^[a-z][a-z-]{0,39}$/.test(segment) || segment === "" ? segment : "[…]"))
      .join("/");
    return path.slice(0, MAX_PATH) || "/";
  } catch {
    return "an unknown page";
  }
}

/**
 * The line for one report, or null when there is nothing worth a line.
 *
 * `everything` is DEV: there the app's own inline scripts count too, because
 * somebody has just written one. On a deployed app an inline hit is nearly always
 * a visitor's browser extension, so only foreign addresses are named.
 */
export function reportLine(body: unknown, { everything }: { everything: boolean }): string | null {
  const report = (body as { "csp-report"?: Record<string, unknown> } | null)?.["csp-report"];
  if (typeof report !== "object" || report === null) return null;

  const directive = String(report["effective-directive"] ?? report["violated-directive"] ?? "")
    .split(" ")[0]
    .replace(/-(elem|attr)$/, "");
  const use = Object.entries(USES).find(([, name]) => name === directive)?.[0];
  if (!use) return null;

  const blocked = String(report["blocked-uri"] ?? "");
  const where = pagePath(report["document-uri"]);
  const outcome = report.disposition === "report" ? "reported, not blocked yet" : "blocked";

  if (blocked === "inline" || blocked === "eval") {
    return everything ? `[embeds] BlockedError: ${blocked} ${use} on ${where} (${outcome})` : null;
  }
  let origin: string;
  try {
    const url = new URL(blocked);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // A parsed origin is not harmless yet: the line stands next to a command
    // somebody pastes the address into. See isPlainHost().
    if (!isPlainHost(url.hostname)) return null;
    origin = url.origin;
  } catch {
    return null;
  }
  const provider = providerFor(origin);
  return `[embeds] BlockedError: ${origin}${provider ? ` [${provider}]` : ""} as ${use} on ${where} (${outcome})`;
}
