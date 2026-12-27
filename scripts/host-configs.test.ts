// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The host configuration that ships with the app — `render.yaml`, the one host
// the guidance names (docs/DEPLOY.md), and the image for every other.
//
// None of them is READ by anything here (scripts/foreign-config.test.ts says so
// for each). What this file holds are the few lines whose loss would be
// invisible until it hurt somebody: a secret in an image, a free plan that
// sleeps, a migration that no longer runs first.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

describe("render.yaml", () => {
  // Read as text: no YAML parser is a dependency of this app,
  // and these assertions are about a handful of exact lines.
  const render = read("render.yaml");

  it("migrates before a new version takes traffic, on plans that have the hook", () => {
    expect(render).toMatch(/^\s*preDeployCommand:\s*npm run db:migrate$/m);
    expect(render).not.toMatch(/^\s*plan:\s*free\b/m);
    expect(render.match(/^\s*plan:/gm)).toHaveLength(2);
  });

  it("🚨 keeps the database closed to the internet", () => {
    expect(render).toMatch(/^databases:$[\s\S]*^\s*ipAllowList: \[\]$/m);
  });

  it("checks a route that exists", () => {
    expect(render).toMatch(/^\s*healthCheckPath:\s*\/api\/healthz$/m);
    expect(existsSync(path.join(ROOT, "app", "api", "healthz", "route.ts"))).toBe(true);
  });

  it("carries every variable the app refuses to start without, and no secret value", () => {
    const keys = [...render.matchAll(/^\s*- key:\s*(\S+)$/gm)].map((m) => m[1]);
    for (const key of ["DATABASE_URL", "AUTH_SECRET", "APP_URL", "APP_ENV", "MEDIA_DRIVER"]) {
      expect(keys, key).toContain(key);
    }
    // A literal `value:` only for the four that are the same in every app.
    const literal = [...render.matchAll(/^\s*- key:\s*(\S+)\n\s*value:/gm)].map((m) => m[1]).sort();
    expect(literal).toEqual(["APP_ENV", "AUTH_TRUST_HOST", "MEDIA_DRIVER", "TRUSTED_CLIENT_IP_HEADER"]);
  });
});

describe("Dockerfile.selfhost", () => {
  it("🚨 keeps .env out of the image and migrates before it serves", () => {
    expect(read("Dockerfile.selfhost.dockerignore")).toMatch(/^\*\*\/\.env\*$/m);
    // The older builder never reads that list, so the build stage looks again,
    // after the copy and before anything is built.
    const image = read("Dockerfile.selfhost");
    expect(image).toMatch(/^COPY \. \.$[\s\S]*^RUN found=.*-name '\.env\*'[\s\S]*exit 1; fi$[\s\S]*^RUN npm run build/m);
    expect(read("Dockerfile.selfhost")).toMatch(/^CMD \["node", "scripts\/docker-start\.mjs"\]$/m);
    expect(read("scripts/docker-start.mjs")).toMatch(/migrate\.mjs/);
  });
});
