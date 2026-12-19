// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What `node run.mjs courses-export` would write — the pure half, no database
// and no filesystem, so a test can hand it rows and files and read the answer.
//
// ── Why it exists ──────────────────────────────────────────────────────────
// Field report 2026-11: a customer's course was built into the LOCAL database —
// through the admin page, or by an agent writing rows — and the app went live
// with empty course pages. The rule was known (`docs/content.md`: "define content
// as repo files from day one"), the admin page even says so on every visit, and
// it still happened. A rule that is broken anyway needs a way BACK, not a louder
// rule: this turns the rows that exist only here into the content files the
// applier already understands, so `content-publish` can carry them like any
// other course.
//
// ── What counts as "only here" ─────────────────────────────────────────────
// A row whose SLUG no content file names — whatever its `origin` says. Two
// ways to get there and both are real: `operator` rows from the admin page, and
// `content` rows written by hand (`origin` defaults to `content`) that never had
// a file. A slug a file DOES name is the file's, and is never exported again:
// the file is the truth, the row its copy.
//
// ── Media ──────────────────────────────────────────────────────────────────
// A lesson names its files by media ID locally, and an id exists in one
// database only. The content files name them by PATH (`<course>/<file>.<ext>`),
// so every file a lesson uses becomes a manifest entry:
//   · a row already under `content/` keeps its path — it came from the manifest;
//   · an UPLOAD is copied to the staged leg as `<course>/<lesson>-<slot>.<ext>`,
//     sold under the course's own Product Keys (`entitled`), because that is who
//     could open it through the lesson.

import { CONTENT_MEDIA_BUCKET_PREFIX, CONTENT_MEDIA_TYPES, isValidContentMediaPath } from "../../../lib/content-media/rules.mjs";

/** The four media slots of a lesson, as column → content-file key. */
export const MEDIA_SLOTS = [
  ["coverMediaId", "cover"],
  ["videoMediaId", "video"],
  ["subtitleMediaId", "subtitle"],
  ["worksheetMediaId", "worksheet"],
];

/** The extension a stored MIME type gets in a content path, or null. */
export function extensionFor(mime) {
  const wanted = String(mime ?? "").toLowerCase().split(";")[0].trim();
  for (const [ext, type] of Object.entries(CONTENT_MEDIA_TYPES)) {
    if (ext === "jpeg") continue; // one spelling per type: `jpg`
    if (type.contentType === wanted) return ext;
  }
  return null;
}

/** The file name a block gets: its position first, so a listing reads in order. */
export function blockFileName(block) {
  const pos = Number.isInteger(block.position) && block.position >= 0 ? block.position : 0;
  return `${String(pos).padStart(2, "0")}-${block.slug}.json`;
}

/**
 * @typedef {{ id: string, slug: string, origin: string, title: string, summary: string|null,
 *   position: number, shape: string, planKeys: string[] }} CourseRow
 * @typedef {{ id: string, courseId: string, slug: string, origin: string, title: string,
 *   summary: string|null, position: number, releaseAfterDays: number }} BlockRow
 * @typedef {{ id: string, blockId: string, slug: string, origin: string, title: string,
 *   position: number, body: string|null, taskPrompt: string|null, coverMediaId: string|null,
 *   videoMediaId: string|null, subtitleMediaId: string|null, worksheetMediaId: string|null }} UnitRow
 * @typedef {{ id: string, storageKey: string, mime: string, kind: string, alt: string|null }} MediaRow
 * @typedef {{ courses: { slug: string }[], blocks: { slug: string, course: string, file: string,
 *   units?: { slug: string }[] }[] }} FileContent
 */

/**
 * The export, decided.
 *
 * @param {{ courses: CourseRow[], blocks: BlockRow[], units: UnitRow[], media: MediaRow[],
 *   files: FileContent, manifestPaths?: string[] }} input
 * @returns {{
 *   courseFiles: { slug: string, json: object }[],
 *   blockFiles: { course: string, name: string, json: { units: Record<string, unknown>[] } & Record<string, unknown> }[],
 *   unitAppends: { file: string, units: object[] }[],
 *   mediaCopies: { path: string, mediaId: string, storageKey: string, entry: object }[],
 *   relabel: { courses: string[], blocks: string[], units: string[] },
 *   problems: string[],
 *   counts: { courses: number, blocks: number, units: number, media: number },
 * }}
 */
export function planExport({ courses, blocks, units, media, files, manifestPaths = [] }) {
  const fileCourses = new Set(files.courses.map((c) => c.slug));
  const fileBlocks = new Map(files.blocks.map((b) => [b.slug, b]));
  const fileUnits = new Set(files.blocks.flatMap((b) => (b.units ?? []).map((u) => u.slug)));
  const declared = new Set(manifestPaths);
  const mediaById = new Map(media.map((m) => [m.id, m]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const problems = [];
  const relabel = { courses: [], blocks: [], units: [] };
  const mediaCopies = [];
  const newPaths = new Set();

  const courseFiles = [];
  for (const course of courses) {
    if (fileCourses.has(course.slug)) continue;
    courseFiles.push({
      slug: course.slug,
      json: {
        title: course.title,
        ...(course.summary ? { summary: course.summary } : {}),
        position: course.position ?? 0,
        shape: course.shape,
        planKeys: [...(course.planKeys ?? [])],
      },
    });
    relabel.courses.push(course.id);
    if (!course.planKeys?.length) {
      problems.push(
        `course "${course.slug}" has no Product Keys — the applier refuses a course nobody can buy. ` +
          `Add "planKeys" to content/course/${course.slug}/course.json before content-apply.`,
      );
    }
  }
  const exportedCourses = new Set(courseFiles.map((c) => c.slug));

  /** One lesson as the content file writes it, its media turned into paths. */
  const unitJson = (unit, course) => {
    const out = { slug: unit.slug, title: unit.title, position: unit.position };
    if (unit.body) out.body = unit.body;
    for (const [column, key] of MEDIA_SLOTS) {
      const id = unit[column];
      if (!id) continue;
      const row = mediaById.get(id);
      if (!row) {
        problems.push(`lesson "${unit.slug}": its ${key} (media ${id}) is not in the media table — left out`);
        continue;
      }
      if (row.storageKey.startsWith(CONTENT_MEDIA_BUCKET_PREFIX)) {
        const path = row.storageKey.slice(CONTENT_MEDIA_BUCKET_PREFIX.length);
        out[key] = path;
        if (!declared.has(path) && !newPaths.has(path)) {
          problems.push(`lesson "${unit.slug}": ${path} is a content file the manifest does not declare — add it`);
        }
        continue;
      }
      const ext = extensionFor(row.mime);
      const path = `${course.slug}/${unit.slug}-${key}.${ext}`;
      if (!ext || !isValidContentMediaPath(path)) {
        problems.push(
          `lesson "${unit.slug}": its ${key} is a ${row.mime} file, which content media cannot carry — left out`,
        );
        continue;
      }
      if (declared.has(path)) {
        problems.push(`lesson "${unit.slug}": ${path} is already declared in the manifest for another file — left out`);
        continue;
      }
      out[key] = path;
      newPaths.add(path);
      const entry = { path, visibility: "entitled", planKeys: [...(course.planKeys ?? [])] };
      if (row.kind === "image" || CONTENT_MEDIA_TYPES[ext]?.kind === "image") {
        entry.alt = row.alt?.trim() || unit.title;
      }
      mediaCopies.push({ path, mediaId: row.id, storageKey: row.storageKey, entry });
    }
    if (unit.taskPrompt) out.taskPrompt = unit.taskPrompt;
    return out;
  };

  const unitsOf = (blockId) =>
    units.filter((u) => u.blockId === blockId).sort((a, b) => a.position - b.position);

  const blockFiles = [];
  const appends = new Map();
  for (const block of blocks) {
    const course = courseById.get(block.courseId);
    if (!course) {
      problems.push(`block "${block.slug}" belongs to no course — left out`);
      continue;
    }
    const inFile = fileBlocks.get(block.slug);
    if (!inFile) {
      if (!fileCourses.has(course.slug) && !exportedCourses.has(course.slug)) continue;
      const lessons = unitsOf(block.id).filter((u) => !fileUnits.has(u.slug));
      blockFiles.push({
        course: course.slug,
        name: blockFileName(block),
        json: {
          slug: block.slug,
          title: block.title,
          ...(block.summary ? { summary: block.summary } : {}),
          position: block.position,
          ...(block.releaseAfterDays ? { releaseAfterDays: block.releaseAfterDays } : {}),
          units: lessons.map((u) => unitJson(u, course)),
        },
      });
      relabel.blocks.push(block.id);
      relabel.units.push(...lessons.map((u) => u.id));
      continue;
    }
    // The block is a file's: only lessons it does not name yet are added to it.
    const missing = unitsOf(block.id).filter((u) => !fileUnits.has(u.slug));
    if (missing.length === 0) continue;
    const file = `${inFile.file}`;
    const list = appends.get(file) ?? [];
    list.push(...missing.map((u) => unitJson(u, course)));
    appends.set(file, list);
    relabel.units.push(...missing.map((u) => u.id));
  }
  // A lesson whose block row is gone cannot be placed.
  for (const unit of units) {
    if (!blockById.has(unit.blockId) && !fileUnits.has(unit.slug)) {
      problems.push(`lesson "${unit.slug}" belongs to no block — left out`);
    }
  }

  const unitAppends = [...appends].map(([file, list]) => ({ file, units: list }));
  return {
    courseFiles,
    blockFiles,
    unitAppends,
    mediaCopies,
    relabel,
    problems,
    counts: {
      courses: courseFiles.length,
      blocks: blockFiles.length,
      units: relabel.units.length,
      media: mediaCopies.length,
    },
  };
}
