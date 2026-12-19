// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { existingOf, stageContentMedia, updateJson, writeNewJson } from "./_export-write.mjs";

const dirs: string[] = [];
const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), "export-write-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the writing half of a content export", () => {
  it("writes a new content file and refuses to write over one", () => {
    const root = tmp();
    const path = join(root, "content", "course", "kurs", "course.json");
    writeNewJson(path, { title: "Kurs" });
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ title: "Kurs" });
    expect(existingOf([path, join(root, "nope.json")])).toEqual([path]);
    expect(() => writeNewJson(path, { title: "anders" })).toThrow(/exists already/);
  });

  it("edits a file it reads back", () => {
    const root = tmp();
    const path = join(root, "block.json");
    writeFileSync(path, JSON.stringify({ slug: "b", units: [{ slug: "a" }] }));
    updateJson(path, (data: { units: object[] }) => ({ ...data, units: [...data.units, { slug: "c" }] }));
    expect(JSON.parse(readFileSync(path, "utf8")).units).toEqual([{ slug: "a" }, { slug: "c" }]);
  });

  it("stages a file and declares it with the numbers content-publish needs", () => {
    const root = tmp();
    const from = join(root, "upload.bin");
    writeFileSync(from, "hello");
    writeFileSync(join(root, "keep.json"), "{}");
    const count = stageContentMedia(root, [
      { from, entry: { path: "kurs/lektion-video.mp4", visibility: "entitled", planKeys: ["basic"] } },
    ]);
    expect(count).toBe(1);
    expect(readFileSync(join(root, ".data", "content-media", "kurs", "lektion-video.mp4"), "utf8")).toBe("hello");
    const manifest = JSON.parse(readFileSync(join(root, "content", "media-manifest.json"), "utf8"));
    expect(manifest.entries).toEqual([
      {
        path: "kurs/lektion-video.mp4",
        visibility: "entitled",
        planKeys: ["basic"],
        sha256: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
        bytes: 5,
      },
    ]);
  });
});
