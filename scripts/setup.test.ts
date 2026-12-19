// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// The guarantees the setup rests on.
//
// `portability.test.ts` next door keeps the tooling free of Linux-only
// commands. This file keeps the *setup* honest, and it guards three things that
// each break silently and only on a machine nobody here owns:
//
//   1. every tool has an install instruction for all three systems,
//   2. the skill carries no install commands of its own — it reads them,
//   3. both database drivers are handled everywhere the database is touched.
//
// All three are the kind of mistake that passes review, passes the tests that
// exist, and then greets one Windows user with a dead end.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FIXES, PLATFORMS, fixLine, render, serverlessHostCheck } from "./dev/doctor.mjs";
import { DB_DRIVERS } from "./db/driver.mjs";
import { PROFILE_FILE, readAgentProfile } from "./dev/agent-configs.mjs";
import { notChecked } from "@/lib/test-not-checked";
import { blankCommentsFor } from "@/scripts/lib/source-text.mjs";

const ROOT = path.join(import.meta.dirname, "..");

/**
 * 🚨 A MIXED corpus through one door — four `.md` files, `.env.example`,
 * `package.json` and `lib/env-guard.ts` — so the blanking question is asked per
 * FILE. `blankComments()` here would be wrong in both directions at once: the
 * source half would keep reporting a file for explaining itself, and the docs
 * half would lose the very sentences these assertions are about, several of
 * which are POSITIVE (`toContain`) and would then go quietly green.
 */
const read = (file: string) => blankCommentsFor(file, readFileSync(path.join(ROOT, file), "utf8"));

describe("every tool can be installed on all three systems", () => {
  it.each(Object.keys(FIXES))("%s has an entry per platform", (tool) => {
    const fix = FIXES[tool as keyof typeof FIXES] as Record<string, unknown>;
    expect(Object.keys(fix).sort()).toEqual([...PLATFORMS].sort());
  });

  it.each(Object.keys(FIXES))("%s says something usable on every platform", (tool) => {
    const fix = FIXES[tool as keyof typeof FIXES] as Record<string, object>;
    // A command, a link or at the very least a sentence — an empty entry looks
    // handled in the table and reads as "missing, no idea" on the machine.
    for (const platform of PLATFORMS) {
      expect(fixLine(fix[platform]), `${tool} on ${platform}`).not.toEqual("");
    }
  });
});

describe("a missing npm is a terminal question, not a Node install", () => {
  it("doctor's npm check never offers to install Node first", () => {
    // doctor runs IN Node — so when npm is missing, Node is there. The fix
    // reopens the terminal and the AI program; reinstalling is the last resort.
    const src = read("scripts/dev/doctor.mjs");
    const at = src.indexOf('id: "npm"');
    expect(at).toBeGreaterThan(0);
    const call = src.slice(at, src.indexOf("});", at));
    expect(call).toContain("fix: FIXES.npm");
    expect(call).not.toContain('withPlatformFix("node")');
    for (const platform of PLATFORMS) {
      expect(fixLine((FIXES as Record<string, Record<string, object>>).npm[platform])).toMatch(/open both again/);
    }
  });
});

// Why this is a test and not a note in the file: the moment a document carries
// its own `brew install …`, there are two tables. The one in doctor.mjs gets
// maintained because commands run through it; the copy in the prose does not,
// and it is the copy the agent reads out to the user.
const INSTALLERS = [
  /\bbrew\s+install\b/,
  /\bwinget\s+install\b/,
  /\bapt(-get)?\s+install\b/,
  /\bdnf\s+install\b/,
  /\bpacman\s+-S\b/,
  /\bsnap\s+install\b/,
  /\bxcode-select\b/,
  /\bnpm\s+install\s+-g\b/,
  // A pipe from the network into a shell — never, and least of all out of prose.
  /\|\s*(ba)?sh\b/,
];

describe("the setup skill reads the commands, it does not know them", () => {
  const skill = read(".claude/skills/setup-machine/SKILL.md");

  it.each(INSTALLERS.map((re) => [String(re), re] as const))(
    "contains no %s",
    (_label, pattern) => {
      expect(skill).not.toMatch(pattern);
    },
  );

  it("points at doctor --json as its source", () => {
    expect(skill).toContain("node run.mjs doctor --json");
  });
});

// The same rule, one step further along the path: the hosting CLIs are
// installed per system too, and the deploy is the moment somebody is on a
// machine none of us has seen. `docs/DEPLOY.md` is in here as well because it
// is where a person reads the same instruction — a stale command there is a
// stale command whether an agent or a human follows it.
describe("the hosting instructions read the commands too", () => {
  it.each(
    [".claude/skills/setup-hosting/SKILL.md", "docs/DEPLOY.md"].flatMap((file) =>
      INSTALLERS.map((re) => [file, String(re), re] as const),
    ),
  )("%s contains no %s", (file, _label, pattern) => {
    expect(read(file)).not.toMatch(pattern);
  });

  it.each([".claude/skills/setup-hosting/SKILL.md", "docs/DEPLOY.md"])(
    "%s points at doctor --deploy as its source",
    (file) => {
      expect(read(file)).toContain("node run.mjs doctor --deploy");
    },
  );

  // Hosting prices are not kept in this repository. They change, and a stale
  // number is worse than none: somebody budgets on it. The agent reads the
  // host's pricing page when it needs one — `setup-hosting` step 2.
  it.each([".claude/skills/setup-hosting/SKILL.md", "docs/DEPLOY.md", "README.md"])(
    "%s quotes no price",
    (file) => {
      expect(read(file)).not.toMatch(/[$€£]\s?\d|\d+\s?(USD|EUR)\b/);
    },
  );

});

// The list of environment variables in DEPLOY.md is what somebody types into a
// hosting dashboard. A name that is wrong there produces an app that starts and
// then fails at the first thing anybody tries — and the name that was wrong for
// a while was `AUTH_RESEND_KEY`, a variable this project has never read.
describe("DEPLOY.md names variables that exist", () => {
  const deploy = read("docs/DEPLOY.md");
  const example = read(".env.example");

  // Tokens that look like an environment variable: SHOUTING_WITH_UNDERSCORES.
  const mentioned = [...new Set(deploy.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? [])];

  // Not variables of this app. Empty since DEPLOY.md names Render alone; kept as
  // the one place a foreign name would be excused, with its reason beside it.
  const FOREIGN: string[] = [];

  it.each(mentioned.filter((name) => !FOREIGN.includes(name)))(
    "%s is declared in .env.example",
    (name) => {
      expect(example).toContain(name);
    },
  );

  // The other direction, for the two the app refuses to start without: whatever
  // lib/env-guard.ts complains about by name has to be findable here.
  it("names every variable the startup check demands", () => {
    const guard = read("lib/env-guard.ts");
    const demanded = [...new Set(guard.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? [])].filter(
      (name) => example.includes(name),
    );
    for (const name of demanded) expect(deploy, name).toContain(name);
  });
});

// The one failure this project cannot see from the inside: a machine with no
// Node. The greeting that would report it is itself a Node program, so it stays
// silent — and silence reads as "all fine". Three things hold that shut, and each
// one is a sentence somebody could tidy away as redundant while removing the only
// warning a whole class of users ever gets.
describe("a machine without Node cannot go unnoticed", () => {
  it("has a shell guard in front of the Node greeting", (ctx) => {
    // ⚠️ This one reads Claude Code's own file, and an app that ran
    // `node run.mjs agent-setup --agent codex|antigravity|opencode --apply` does
    // not have it — that command's documented purpose is to remove the wiring
    // of the programs this app does not use. The claim itself is not lost: the
    // probe-before-greeting order is asserted for ALL FOUR against
    // agent-configs.mjs in `scripts/agent-setup.test.ts`, which is where the
    // shipped files are generated from. What is skipped here is the disk copy.
    const file = ".claude/settings.json";
    if (!existsSync(path.join(ROOT, file))) {
      const profile = readAgentProfile(ROOT);
      return notChecked(
        ctx,
        `${file} is not in this app — it is set up for ${profile.label ?? "another program"} ` +
          `(${PROFILE_FILE}). The same order is asserted against agent-configs.mjs ` +
          `in scripts/agent-setup.test.ts`,
      );
    }
    const settings = JSON.parse(read(file));
    const commands = settings.hooks.SessionStart.flatMap(
      (entry: { hooks: { command: string }[] }) => entry.hooks.map((hook) => hook.command),
    );

    const guard = commands.find((command: string) => command.includes("command -v node"));
    expect(guard, "no SessionStart hook asks whether node exists").toBeTruthy();

    // `if !` and not `||`: a shell that cannot parse this prints NOTHING, where
    // the `||` form would warn somebody whose Node is fine. See CLAUDE.md →
    // Three systems; silence is the safe failure here, a false alarm is not.
    expect(guard).toMatch(/^if !/);
    expect(guard).toContain("setup-machine");

    // In front of it, so the reason is on screen before the missing greeting.
    expect(commands.indexOf(guard)).toBeLessThan(
      commands.findIndex((command: string) => command.includes("session-start.mjs")),
    );
  });

  it("makes build-app run a command instead of reading a line", () => {
    // Reading the greeting cannot work: on the machine this is for, there is no
    // greeting. A command that does not exist is the signal.
    const skill = read(".claude/skills/build-app/SKILL.md");
    const step = skill.slice(skill.indexOf("## Step 0a"), skill.indexOf("## Step 0 "));
    expect(step).toContain("node run.mjs doctor --json");
    expect(step).toContain("STOP");
  });

  it("states the precondition in CLAUDE.md, where it is always read", () => {
    // build-app is not always the way in — "build me an app" can go straight to
    // a Write. So the rule has to live in the file that is loaded every session.
    const rules = read("CLAUDE.md");
    expect(rules).toMatch(/Before the first file .* is written or changed/);
    expect(rules).toContain("node run.mjs doctor --json");
  });
});

describe("both database drivers are handled", () => {
  it("knows exactly docker and local", () => {
    expect(DB_DRIVERS).toEqual(["docker", "local"]);
  });

  // Every place that starts, stops or wipes the database has to branch — one
  // that forgets reaches for `docker compose` on a machine that has no Docker,
  // which is the single thing DB_DRIVER=local exists to avoid.
  it.each([
    ["scripts/db/up.mjs", "usesLocalPostgres"],
    ["scripts/dev/app.mjs", "usesLocalPostgres"],
    ["run.mjs", "usesLocalPostgres"],
  ])("%s branches on the driver", (file, marker) => {
    expect(read(file)).toContain(marker);
  });

  it.each(["run.mjs", "scripts/dev/app.mjs"])(
    "leaves no bare `docker compose` in %s outside a branch",
    (file) => {
      // A compose call has to sit inside the driver branch. The branch may be a
      // line above or below it (`if (…) … else await docker(…)`), so the test
      // looks at the neighbourhood rather than the single line.
      const lines = read(file).split("\n");
      const offenders = lines
        .map((line, index) => [index + 1, line] as const)
        .filter(([, line]) => /(docker\(|"docker",)\s*\[?\s*"compose"/.test(line))
        .filter(
          ([number]) =>
            !lines.slice(Math.max(0, number - 4), number + 2).join("\n").includes("usesLocalPostgres"),
        );
      expect(offenders).toEqual([]);
    },
  );

  it("ships no embedded Postgres by default", () => {
    // It is fetched on demand by whoever needs it. As a dependency it would cost
    // every user ~60 MB, including the majority who run Docker and never touch it.
    const pkg = JSON.parse(read("package.json"));
    const declared = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(declared)).not.toContain("embedded-postgres");
  });

  it("🚨 and the on-demand fetch never writes it into package.json either", () => {
    // The test above reads the SHIPPED package.json, and it is also what a
    // customer's own `npm run test` reads. Until 2026-09-07 the fetch ran
    // `npm install --save-dev`, so on every machine without Docker the first
    // `node run.mjs setup` put the package into package.json, the test above
    // went red in that app for good, and the pre-commit hook refused every
    // commit. The two halves of one rule: not shipped, and not saved.
    const src = read("scripts/db/local.mjs");
    const install = src.match(/runNpm\(\[([^\]]*)\]\)/);
    expect(install, "the npm install call in scripts/db/local.mjs").toBeTruthy();
    expect(install![1]).toContain('"--no-save"');
    expect(install![1]).not.toContain("--save");
  });

  it("🚨 and it lives in a folder of its own, where the app's `npm install` cannot prune it", () => {
    // Installed into the app's node_modules with --no-save it was extraneous,
    // and the next `npm install` removed it while Postgres was running from it
    // (field report 2026-11). Both halves: the fetch targets the runtime
    // folder, and the server never resolves the package from the app.
    const src = read("scripts/db/local.mjs");
    // Whitespace-normalised: the claim is the ARGUMENT PAIR, not the line it
    // happens to be wrapped on — the array grew past one line in 2026-12.
    const install = src.match(/runNpm\(\[([^\]]*)\]\)/)![1].replace(/\s+/g, " ");
    expect(install).toContain('"--prefix", PG_RUNTIME_DIR');
    expect(src).toMatch(/PG_RUNTIME_DIR = `\$\{DEV_DIR\}\/pg-runtime`/);
    const server = read("scripts/db/local-server.mjs");
    expect(server).not.toMatch(/from\s+["']embedded-postgres["']/);
    expect(server).toContain("loadEmbeddedPostgres()");
  });

  it("🚨 npm runs none of the package's install scripts, and we do that job instead", () => {
    // The platform package ships its libraries under VERSIONED names only and
    // creates the names the binaries link against in a `postinstall`. Whether
    // npm runs it stopped being our decision: 11.16 warns and still runs it,
    // 12 blocks it — and blocked, `postgres --version` alone dies with
    // "dyld: Library not loaded: @loader_path/../lib/libzstd.1.dylib", i.e. the
    // Docker-less database is gone on the system most likely to be Docker-less
    // (measured on macOS 27.3 arm64, npm 11.16 and 12.2.3, 2026-12-19). Both
    // halves of the one rule: npm runs nothing, and we link them ourselves.
    const src = read("scripts/db/local.mjs");
    const install = src.match(/runNpm\(\[([^\]]*)\]\)/)![1];
    expect(install).toContain('"--ignore-scripts"');
    expect(src).toContain("function hydrateRuntimeSymlinks(");
    expect(src).toMatch(/symlinkSync\(/);
  });

  it("🚨 and the links are repaired before a start, not only after an install", () => {
    // A folder installed by an npm that DID run the postinstall must keep
    // working, and one whose links never got made must heal rather than be
    // diagnosed by the dynamic loader three layers down. So the pass runs on
    // every `localUp()`, not just behind the `packageInstalled()` branch.
    const src = read("scripts/db/local.mjs");
    const up = src.slice(src.indexOf("export async function localUp("));
    expect(up).toContain("hydrateRuntimeSymlinks()");
    // And it must say what went wrong in words, because the alternative is dyld.
    expect(src).toContain("could not be linked in");
  });

  it("🚨 and the links it makes lead to the library, also over a folder that is half done", () => {
    // The two tests above read the SOURCE; this one runs it, over a folder
    // shaped like the platform package. In a child process with its own cwd,
    // because the runtime folder is relative to it — so the REAL default path
    // is what gets walked, not a fixture path handed in.
    const dir = mkdtempSync(path.join(tmpdir(), "pg-links-"));
    try {
      const base = path.join(dir, ".dev/pg-runtime/node_modules/@embedded-postgres/some-platform");
      const lib = path.join(base, "native/lib");
      mkdirSync(lib, { recursive: true });
      writeFileSync(path.join(lib, "libzstd.1.5.7.dylib"), "the library");
      writeFileSync(
        path.join(base, "native/pg-symlinks.json"),
        JSON.stringify(
          ["libzstd.dylib", "libzstd.1.dylib"].map((name) => ({
            source: "native/lib/libzstd.1.5.7.dylib",
            target: `native/lib/${name}`,
          })),
        ),
      );
      const url = pathToFileURL(path.join(ROOT, "scripts/db/local.mjs")).href;
      const run = () =>
        spawnSync(
          process.execPath,
          [
            "--input-type=module",
            "-e",
            `const m = await import(${JSON.stringify(url)});` +
              "try { console.log(JSON.stringify(m.hydrateRuntimeSymlinks())); }" +
              "catch (e) { console.log(e.message); }",
          ],
          { cwd: dir, encoding: "utf8" },
        );

      // A Windows account without Developer Mode may not create links at all.
      // The real package ships no list there, so nothing is lost — and what is
      // left to measure is that the refusal is a sentence.
      let mayLink = true;
      try {
        symlinkSync("libzstd.1.5.7.dylib", path.join(lib, "probe"));
      } catch {
        mayLink = false;
      }
      if (!mayLink) {
        expect(run().stdout).toContain("could not be linked in");
        return;
      }

      const first = run();
      expect(first.stdout, first.stderr).toContain('"created":2');
      for (const name of ["libzstd.dylib", "libzstd.1.dylib"]) {
        expect(readFileSync(path.join(lib, name), "utf8")).toBe("the library");
        // Relative, so a `.dev/` that moves with its project keeps working.
        expect(path.isAbsolute(readlinkSync(path.join(lib, name)))).toBe(false);
      }

      // One lost, one still there: only the lost one is made again.
      rmSync(path.join(lib, "libzstd.1.dylib"));
      expect(run().stdout).toContain('"created":1');
      expect(lstatSync(path.join(lib, "libzstd.1.dylib")).isSymbolicLink()).toBe(true);
      expect(run().stdout).toContain('"created":0');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a new local cluster is UTF8 on every system", () => {
    // Without the flag initdb takes the system encoding — WIN1252 on a German
    // Windows, where production is UTF8 (field report 2026-11).
    const src = read("scripts/db/local.mjs");
    expect(src).toMatch(/INITDB_FLAGS = \[[^\]]*"--encoding=UTF8"/);
    expect(read("scripts/db/local-server.mjs")).toContain("initdbFlags: INITDB_FLAGS");
  });
});

// The closing line of `node run.mjs doctor` is the one sentence a beginner acts
// on, and "Next: node run.mjs start" over an app that is already up sent one
// to start it twice (measured 2026-09-10). `render()` is pure and is TOLD
// whether the app runs, so both closings are measured here rather than hoped.
describe("doctor's closing line says what to do next", () => {
  const green = [
    { id: "node", label: "Node 20+", ok: true, severity: "blocker" },
    { id: "docker", label: "Docker", ok: true, severity: "optional" },
  ];

  it("points at start when nothing is missing and the app is not running", () => {
    const out = render(green);
    expect(out).toContain("✓ Everything that is needed is there. Next: node run.mjs start");
    expect(out).not.toContain("The app is running");
  });

  it("names the running app's address instead of telling the operator to start it again", () => {
    const out = render(green, { running: { port: 3007 } });
    expect(out).toContain("✓ Everything that is needed is there. The app is running: http://localhost:3007");
    expect(out).not.toContain("Next: node run.mjs start");
  });

  it("a blocker outranks a running app — there is nothing to point at yet", () => {
    // The needle: a render that only looked at `running` would print a green
    // closing over a machine that cannot build.
    const red = [...green, { id: "git", label: "Git", ok: false, severity: "blocker", detail: "not found" }];
    const out = render(red, { running: { port: 3007 } });
    expect(out).not.toContain("Everything that is needed is there");
    expect(out).toContain("✗ 1 thing(s) missing");
  });
});

describe("doctor --deploy: a Vercel or Netlify project", () => {
  it("is said out loud, because the scheduled jobs never run there", () => {
    const check = serverlessHostCheck("/app", (p) => ["/app/vercel.json", "/app/.netlify"].includes(String(p)));
    expect(check).toMatchObject({ id: "serverless-host", ok: false, severity: "blocker" });
    expect(check?.label).toContain("Vercel / Netlify");
    expect(check?.detail).toMatch(/60 days/);
  });
  it("says nothing when the folder carries neither mark", () => {
    expect(serverlessHostCheck("/app", () => false)).toBeNull();
  });
});
