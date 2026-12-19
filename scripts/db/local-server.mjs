// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The local Postgres, without Docker — the process that holds it open.
//
// This script is NOT called by hand. `scripts/db/local.mjs` spawns it detached
// and remembers its PID, exactly as `scripts/dev/app.mjs` does with the dev
// server. It exists as a file of its own because the npm package we use here
// keeps Postgres as a CHILD of the Node process that started it and shuts it
// down when that process exits. `node run.mjs start` has to return, so the
// process that must stay is this one — not the command the user typed.
//
// It ends on SIGTERM, and it ends cleanly: Postgres is stopped first, then we
// exit. A killed Postgres replays its WAL on the next start, which works, but
// costs seconds and writes alarming lines into a log people read when they are
// already looking for a problem.
//
// Everything it needs comes on the command line — the caller has already read
// .env and is the one place that parses DATABASE_URL.
import { INITDB_FLAGS, loadEmbeddedPostgres } from "./local.mjs";

const EmbeddedPostgres = await loadEmbeddedPostgres();
const [, , dataDir, portArg, user, password, database] = process.argv;
const port = Number(portArg);

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  port,
  user,
  password,
  authMethod: "scram-sha-256",
  // Never delete the data on stop — this is somebody's development database,
  // and `stop` is what happens at the end of every working day.
  persistent: true,
  initdbFlags: INITDB_FLAGS,
  onLog: (message) => process.stdout.write(`${message}\n`),
  onError: (message) => process.stderr.write(`${message}\n`),
});

// An existing cluster is initialised already; initdb would refuse a second time.
const { existsSync } = await import("node:fs");
if (!existsSync(`${dataDir}/PG_VERSION`)) {
  console.log(`→ Creating the database cluster in ${dataDir} (once).`);
  await pg.initialise();
}

await pg.start();

// The cluster brings a database called `postgres`; the app wants its own.
// Idempotent: on every start after the first this simply already exists.
if (database && database !== "postgres") {
  try {
    await pg.createDatabase(database);
    console.log(`→ Database "${database}" created.`);
  } catch {
    /* already there — the normal case from the second start on */
  }
}

// A cluster made before INITDB_FLAGS existed may still be WIN1252. Say so —
// once per start, in the log `node run.mjs start` shows on failure — rather
// than let the first umlaut fail somewhere nobody looks.
try {
  const client = pg.getPgClient();
  await client.connect();
  const { rows } = await client.query(
    "SELECT pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = $1",
    [database || "postgres"],
  );
  await client.end();
  const enc = rows[0]?.enc;
  if (enc && enc !== "UTF8") {
    console.error(
      `⚠ The local database is encoded as ${enc}, not UTF8 — text with umlauts or emoji will break.\n` +
        "  It was created before this was fixed. A fresh one is UTF8: `node run.mjs db-nuke`, then\n" +
        "  `node run.mjs start` (this deletes the LOCAL test data, never anything online).",
    );
  }
} catch {
  /* the check is a courtesy — a database that answers is what start waits for */
}

console.log(`✓ Postgres is listening on port ${port}.`);

let stopping = false;
const shutDown = async () => {
  if (stopping) return;
  stopping = true;
  try {
    await pg.stop();
  } catch (error) {
    console.error(`Postgres did not stop cleanly: ${error.message}`);
  }
  process.exit(0);
};

process.on("SIGTERM", shutDown);
process.on("SIGINT", shutDown);
