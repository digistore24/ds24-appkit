// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// Two things on a developer's machine that must not answer the whole network:
// the dev server, with its sign-in that asks for no password, and a Postgres
// whose password is `app`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { listenArgs } from "./app.mjs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("what listens on this computer only", () => {
  it("the dev server, unless --lan was typed", () => {
    expect(listenArgs(false)).toEqual(["--hostname", "127.0.0.1"]);
    expect(listenArgs(true)).toEqual([]);
  });

  it("`npm run dev` as well", () => {
    expect(JSON.parse(read("package.json")).scripts.dev).toContain("--hostname 127.0.0.1");
  });

  it("the development database", () => {
    const published = [...read("docker-compose.yml").matchAll(/^\s+- "([^"]*:5432)"$/gm)].map((m) => m[1]);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatch(/^127\.0\.0\.1:/);
  });
});
