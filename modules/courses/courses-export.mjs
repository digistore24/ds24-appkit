#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// `node run.mjs courses-export [--apply]` — the course that exists only in THIS
// database, written out as the content files every other environment can get.
//
//   node run.mjs courses-export            # what exists only here; writes nothing
//   node run.mjs courses-export --apply    # write the files, stage the media,
//                                          # and hand the rows to the files
//
// Field report 2026-11: a course built into the local database, an app that
// went live with empty course pages. `lib/export.mjs` says what counts as "only
// here" and why; this file reads the rows, writes the files and prints the two
// commands that carry them on.
//
// ── DEV only, and the database must be on this machine ────────────────────
// The rows it reads are the ones somebody typed HERE. Pointed at production it
// would be a backup tool with the wrong name, and its last step (below) writes.
//
// ── What --apply writes, in this order ────────────────────────────────────
//   1. `content/course/<slug>/course.json` and one file per block — never over
//      an existing file; lessons of a block a file already holds are APPENDED
//      to that file's `units`.
//   2. The lesson files that were uploads: copied to `.data/content-media/`
//      (the staged leg, gitignored), with `sha256` and `bytes` recorded in
//      `content/media-manifest.json` — the numbers `content-publish` needs.
//   3. The exported rows' `origin` set to `content`, in one transaction. 🚨 This
//      is the one write to the database, and it is what makes the next
//      `content-apply` here a no-op instead of a refusal: the applier refuses a
//      content file that claims a row the admin page owns (docs/courses.md →
//      Two origins), and after an export those rows ARE the files'. From then
//      on the admin page shows them as content rows and edits go to the files.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import "../../scripts/lib/env.mjs";
import { connectUtc } from "../../scripts/lib/pg-utc.mjs";
import { isLocalDatabaseUrl, machineEnv, storeForEnv } from "../../scripts/lib/media-env.mjs";
import { CONTENT_MEDIA_MANIFEST, CONTENT_MEDIA_STAGED_DIR } from "../../lib/content-media/rules.mjs";
import { existingOf, stageContentMedia, updateJson, writeNewJson } from "../../scripts/content/_export-write.mjs";
import { readCourseContent } from "./content/appliers/course.mjs";
import { planExport } from "./lib/export.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const CONTENT_DIR = join(ROOT, "content", "course");
const MANIFEST = join(ROOT, ...CONTENT_MEDIA_MANIFEST.split("/"));
const apply = process.argv.slice(2).includes("--apply");

if (machineEnv() !== "dev") {
  stop("courses-export reads the database of the machine you BUILD on (APP_ENV=development).", 2);
}
if (!process.env.DATABASE_URL || !isLocalDatabaseUrl(process.env.DATABASE_URL)) {
  stop("DATABASE_URL is not a local database. This command exports what was built on THIS machine.", 2);
}

let files;
try {
  files = readCourseContent(CONTENT_DIR);
} catch (error) {
  stop(`the content files cannot be read, so nothing can be compared: ${error.message}`);
}

let manifest = { entries: [] };
if (existsSync(MANIFEST)) {
  try {
    manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  } catch (error) {
    stop(`${CONTENT_MEDIA_MANIFEST} is not valid JSON: ${error.message}`);
  }
}

const sql = connectUtc(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
let rows;
try {
  rows = await readRows(sql);
} catch (error) {
  await sql.end({ timeout: 1 });
  if (/relation .* does not exist/.test(String(error?.message))) {
    stop("the course tables are not in this database yet — run node run.mjs db-migrate first.");
  }
  if (error?.code === "ECONNREFUSED" || /connect/i.test(String(error?.message))) {
    stop("the local database does not answer. Start it with node run.mjs start (or db-up), then run this again.");
  }
  throw error;
}

const plan = planExport({
  ...rows,
  files,
  manifestPaths: (manifest.entries ?? []).map((entry) => entry.path),
});
const { counts } = plan;
const total = counts.courses + counts.blocks + counts.units;

if (total === 0) {
  await sql.end({ timeout: 1 });
  console.log("✓ Every course, block and lesson in this database is already in content/course/.");
  console.log("  Nothing exists only here. node run.mjs content-publish --env prod carries the files.");
  for (const problem of plan.problems) console.log(`  ! ${problem}`);
  process.exit(0);
}

console.log(`${apply ? "→" : "PLAN —"} only in this database, not in content/course/:`);
console.log(`  ${counts.courses} course(s), ${counts.blocks} block(s), ${counts.units} lesson(s), ${counts.media} uploaded file(s)`);
for (const course of plan.courseFiles) console.log(`  + content/course/${course.slug}/course.json`);
for (const block of plan.blockFiles) console.log(`  + content/course/${block.course}/${block.name}  (${block.json.units.length} lesson(s))`);
for (const append of plan.unitAppends) console.log(`  ~ content/course/${append.file}  (+${append.units.length} lesson(s))`);
for (const copy of plan.mediaCopies) console.log(`  + ${CONTENT_MEDIA_STAGED_DIR}/${copy.path}`);
for (const problem of plan.problems) console.log(`  ! ${problem}`);

if (!apply) {
  await sql.end({ timeout: 1 });
  console.log(
    "\n  Nothing was written. These would NOT reach the live app — rows do not travel with a deploy.\n" +
      "  Add --apply to write them as content files.",
  );
  process.exit(0);
}

// ── 2 first: the media. A file that cannot be copied stops the run before any
// content file names it — a lesson pointing at a path nobody can upload is the
// half-export this command must not leave behind.
// The writes themselves are the core's (`scripts/content/_export-write.mjs`):
// a module writes to no filesystem of its own.
const clash = existingOf([
  ...plan.courseFiles.map((course) => join(CONTENT_DIR, course.slug, "course.json")),
  ...plan.blockFiles.map((block) => join(CONTENT_DIR, block.course, block.name)),
]);
if (clash.length > 0) {
  await sql.end({ timeout: 1 });
  stop(`${clash.join(", ")} exist(s) already — nothing is written over a content file. Move it and run again.`);
}
const store = storeForEnv("dev");
if (plan.mediaCopies.length > 0 && store.driver !== "local") {
  await sql.end({ timeout: 1 });
  stop(
    "this machine keeps its media in a bucket (MEDIA_DRIVER=s3), and this command copies from the local store only. " +
      `Download these keys into ${CONTENT_MEDIA_STAGED_DIR}/ by hand under the paths above, then run it again: ` +
      plan.mediaCopies.map((copy) => copy.storageKey).join(", "),
  );
}
const copies = plan.mediaCopies.map((copy) => ({
  from: join(store.localRoot ?? "", ...copy.storageKey.split("/")),
  entry: copy.entry,
}));
const absent = copies.filter((copy) => !existsSync(copy.from));
if (absent.length > 0) {
  await sql.end({ timeout: 1 });
  stop(`not in the local store, so nothing was written: ${absent.map((copy) => copy.entry.path).join(", ")}`);
}
const staged = stageContentMedia(ROOT, copies);

// ── 1: the content files.
for (const course of plan.courseFiles) writeNewJson(join(CONTENT_DIR, course.slug, "course.json"), course.json);
for (const block of plan.blockFiles) writeNewJson(join(CONTENT_DIR, block.course, block.name), block.json);
for (const append of plan.unitAppends) {
  updateJson(join(CONTENT_DIR, ...append.file.split("/")), (data) => ({
    ...data,
    units: [...(data.units ?? []), ...append.units],
  }));
}

// ── 3: the rows become the files'.
try {
  await sql.begin(async (tx) => {
    if (plan.relabel.courses.length) await tx`update courses_courses set origin = 'content' where id = any(${plan.relabel.courses})`;
    if (plan.relabel.blocks.length) await tx`update courses_blocks set origin = 'content' where id = any(${plan.relabel.blocks})`;
    if (plan.relabel.units.length) await tx`update courses_units set origin = 'content' where id = any(${plan.relabel.units})`;
  });
} catch (error) {
  await sql.end({ timeout: 1 });
  stop(
    `the files are written, but the rows could not be handed to them (${error.message}). ` +
      "Until they are, content-apply here refuses the slugs as the admin page's. Run this command again.",
  );
}
await sql.end({ timeout: 1 });

console.log(`✓ written: ${counts.courses} course(s), ${counts.blocks} block(s), ${counts.units} lesson(s), ${staged} file(s) staged`);
console.log("  Next, in this order:");
console.log("    node run.mjs content-apply          # here: the rows now come from the files — must say nothing new");
console.log("    node run.mjs courses-check          # the files, the keys and the media they name");
console.log("    git add content/ && git commit      # the files travel with the deploy from now on");
console.log("    node run.mjs content-publish --env prod --apply   # rows + the staged files into the live app");
console.log("    node run.mjs content-check --env prod             # green = the live app holds the course");

// ── helpers ────────────────────────────────────────────────────────────────

async function readRows(sql) {
  const courses = await sql`
    select id, slug, origin, title, summary, position, shape, plan_keys as "planKeys"
    from courses_courses order by position, slug`;
  const blocks = await sql`
    select id, course_id as "courseId", slug, origin, title, summary, position,
           release_after_days as "releaseAfterDays"
    from courses_blocks order by position, slug`;
  const units = await sql`
    select id, block_id as "blockId", slug, origin, title, position, body, task_prompt as "taskPrompt",
           cover_media_id as "coverMediaId", video_media_id as "videoMediaId",
           subtitle_media_id as "subtitleMediaId", worksheet_media_id as "worksheetMediaId"
    from courses_units order by position, slug`;
  const ids = [...new Set(units.flatMap((u) => [u.coverMediaId, u.videoMediaId, u.subtitleMediaId, u.worksheetMediaId]).filter(Boolean))];
  const media = ids.length
    ? await sql`select id, storage_key as "storageKey", mime, kind, alt from media where id = any(${ids})`
    : [];
  return { courses: [...courses], blocks: [...blocks], units: [...units], media: [...media] };
}

function stop(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}
