// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Where browsers report what the page policy stopped: POST /api/csp-report
//
// Public, because a browser sends these without a session, for visitors who have
// none. It writes one bounded log line and stores nothing: see
// `lib/embeds/report.ts` for what survives of a report. The answer is always the
// same 204, so a caller learns nothing from it.
import { appEnv } from "@/lib/env-guard";
import { reportLine } from "@/lib/embeds/report";
import { isLimited, record } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 8 * 1024;
// One slot for the whole app rather than one per caller: what it protects is the
// log, whose window holds 500 lines, and a per-caller key can be forged.
const BUCKET = "csp-report";
const LIMIT = { max: 60, windowMs: 60 * 60_000 };
/** Outside DEV a line is written once while it is remembered; the second one says nothing new. */
const MAX_SEEN = 200;
const seen = new Set<string>();

const done = () => new Response(null, { status: 204 });

export async function POST(request: Request): Promise<Response> {
  // Browsers send reports from the page itself. Another website's page has no
  // business here; a missing header is an older browser.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  if (isLimited(BUCKET, "app", LIMIT)) return done();

  const body = await readJsonBody(request, MAX_BODY);
  if (!body.ok) return done();

  const dev = appEnv(process.env.APP_ENV) === "development";
  const line = reportLine(body.value, { everything: dev });
  if (!line) return done();
  if (!dev) {
    if (seen.has(line)) return done();
    // Full means: forget, not refuse. Refusing let 200 made-up reports silence
    // every real one until the next restart. The hourly limit caps the volume.
    if (seen.size >= MAX_SEEN) seen.clear();
    seen.add(line);
  }
  record(BUCKET, "app", LIMIT);
  console.error(line);
  return done();
}
