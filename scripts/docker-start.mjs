#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The container's start command (`Dockerfile.selfhost` → CMD): migrate, THEN serve.
//
// The hosts in docs/DEPLOY.md each have a hook that runs `npm run db:migrate`
// before the new version starts. A plain Docker host — Coolify, or `docker run`
// on a server of your own — has none, so the image carries the order itself:
// a failed migration stops here, with the migrator's own diagnosis in the log,
// and the server never answers a request against a schema it does not match.
//
// Running it on every start is safe: the migrator applies what has not run yet
// and nothing else (docs/DEPLOY.md → Migrations).
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runScript, spawnCommand } from "./lib/proc.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const migrated = await runScript(join(ROOT, "scripts", "db", "migrate.mjs"), [], { cwd: ROOT });
if (migrated !== 0) {
  console.error(`✗ the migration failed (exit ${migrated}) — the server is NOT started against a schema it does not match.`);
  process.exit(migrated);
}

const require = createRequire(import.meta.url);
const pkg = require("next/package.json");
const nextBin = join(dirname(require.resolve("next/package.json")), typeof pkg.bin === "string" ? pkg.bin : pkg.bin.next);
const port = process.env.PORT || "3000";
const host = process.env.HOSTNAME || "0.0.0.0";

const server = spawnCommand(process.execPath, [nextBin, "start", "--port", port, "--hostname", host], {
  cwd: ROOT,
  stdio: "inherit",
});
// The container stops with SIGTERM to this process; Next has to hear it too, or
// open requests are cut instead of finished.
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("close", (code, signal) => process.exit(code ?? (signal ? 0 : 1)));
