// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { blockFileName, extensionFor, planExport } from "./export.mjs";

const course = {
  id: "c1",
  slug: "kurs",
  origin: "operator",
  title: "Der Kurs",
  summary: null,
  position: 0,
  shape: "self-study",
  planKeys: ["course_complete"],
};
const block = {
  id: "b1",
  courseId: "c1",
  slug: "woche-1",
  origin: "operator",
  title: "Woche 1",
  summary: "Anfang",
  position: 1,
  releaseAfterDays: 0,
};
const unit = (over: Record<string, unknown> = {}) => ({
  id: "u1",
  blockId: "b1",
  slug: "lektion-1",
  origin: "operator",
  title: "Lektion 1",
  position: 1,
  body: "Text",
  taskPrompt: null,
  coverMediaId: null,
  videoMediaId: null,
  subtitleMediaId: null,
  worksheetMediaId: null,
  ...over,
});
const noFiles = { courses: [], blocks: [] };

describe("planExport", () => {
  it("writes a course that exists only in the database as course.json plus one file per block", () => {
    const plan = planExport({ courses: [course], blocks: [block], units: [unit()], media: [], files: noFiles });
    expect(plan.courseFiles).toEqual([
      { slug: "kurs", json: { title: "Der Kurs", position: 0, shape: "self-study", planKeys: ["course_complete"] } },
    ]);
    expect(plan.blockFiles).toHaveLength(1);
    expect(plan.blockFiles[0].name).toBe("01-woche-1.json");
    expect(plan.blockFiles[0].json).toEqual({
      slug: "woche-1",
      title: "Woche 1",
      summary: "Anfang",
      position: 1,
      units: [{ slug: "lektion-1", title: "Lektion 1", position: 1, body: "Text" }],
    });
    expect(plan.relabel).toEqual({ courses: ["c1"], blocks: ["b1"], units: ["u1"] });
    expect(plan.problems).toEqual([]);
  });

  it("exports nothing a content file already names, whatever the row's origin", () => {
    const files = {
      courses: [{ slug: "kurs" }],
      blocks: [{ slug: "woche-1", course: "kurs", file: "kurs/01-woche-1.json", units: [{ slug: "lektion-1" }] }],
    };
    const plan = planExport({ courses: [course], blocks: [block], units: [unit()], media: [], files });
    expect(plan.counts).toEqual({ courses: 0, blocks: 0, units: 0, media: 0 });
  });

  it("appends a lesson that only the database has to the block file that holds its block", () => {
    const files = {
      courses: [{ slug: "kurs" }],
      blocks: [{ slug: "woche-1", course: "kurs", file: "kurs/01-woche-1.json", units: [{ slug: "lektion-1" }] }],
    };
    const plan = planExport({
      courses: [course],
      blocks: [block],
      units: [unit(), unit({ id: "u2", slug: "lektion-2", title: "Lektion 2", position: 2 })],
      media: [],
      files,
    });
    expect(plan.unitAppends).toEqual([
      { file: "kurs/01-woche-1.json", units: [{ slug: "lektion-2", title: "Lektion 2", position: 2, body: "Text" }] },
    ]);
    expect(plan.relabel.units).toEqual(["u2"]);
  });

  it("stages an uploaded file under the course's keys and keeps a content/ file's path", () => {
    const media = [
      { id: "m1", storageKey: "course/video/2026/12/abc", mime: "video/mp4", kind: "video", alt: null },
      { id: "m2", storageKey: "course/image/2026/12/def", mime: "image/png", kind: "image", alt: null },
      { id: "m3", storageKey: "content/kurs/blatt.pdf", mime: "application/pdf", kind: "file", alt: null },
    ];
    const plan = planExport({
      courses: [course],
      blocks: [block],
      units: [unit({ videoMediaId: "m1", coverMediaId: "m2", worksheetMediaId: "m3" })],
      media,
      files: noFiles,
      manifestPaths: ["kurs/blatt.pdf"],
    });
    const lesson = plan.blockFiles[0].json.units[0];
    expect(lesson).toMatchObject({
      video: "kurs/lektion-1-video.mp4",
      cover: "kurs/lektion-1-cover.png",
      worksheet: "kurs/blatt.pdf",
    });
    expect(plan.mediaCopies.map((copy) => copy.entry)).toEqual([
      { path: "kurs/lektion-1-cover.png", visibility: "entitled", planKeys: ["course_complete"], alt: "Lektion 1" },
      { path: "kurs/lektion-1-video.mp4", visibility: "entitled", planKeys: ["course_complete"] },
    ]);
    expect(plan.problems).toEqual([]);
  });

  it("names, and leaves out, a file content media cannot carry", () => {
    const media = [{ id: "m1", storageKey: "course/file/2026/12/x", mime: "text/plain", kind: "file", alt: null }];
    const plan = planExport({
      courses: [course],
      blocks: [block],
      units: [unit({ worksheetMediaId: "m1" })],
      media,
      files: noFiles,
    });
    expect(plan.blockFiles[0].json.units[0]).not.toHaveProperty("worksheet");
    expect(plan.problems.join("\n")).toMatch(/text\/plain/);
  });

  it("says when a course has no Product Keys, because the applier would refuse it", () => {
    const plan = planExport({ courses: [{ ...course, planKeys: [] }], blocks: [], units: [], media: [], files: noFiles });
    expect(plan.problems.join("\n")).toMatch(/no Product Keys/);
  });
});

describe("helpers", () => {
  it("maps a MIME type to one extension", () => {
    expect(extensionFor("image/jpeg")).toBe("jpg");
    expect(extensionFor("video/mp4")).toBe("mp4");
    expect(extensionFor("text/plain")).toBeNull();
  });
  it("names a block file by position, then slug", () => {
    expect(blockFileName({ slug: "intro", position: 3 })).toBe("03-intro.json");
  });
});
