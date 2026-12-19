#!/usr/bin/env node
// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// What this app loads from other websites, and who may show it inside theirs.
//
//   node run.mjs embed                                    where it stands
//   node run.mjs embed allow youtube                      a known provider
//   node run.mjs embed allow https://x.example.com        any address, in an iframe
//   node run.mjs embed allow https://x.example.com --for script,connect
//   node run.mjs embed allow https://x.example.com --permissions camera,microphone
//   node run.mjs embed remove youtube
//   node run.mjs embed allow-site https://www.example.com    may show /embed/ pages
//   node run.mjs embed remove-site https://www.example.com
//   node run.mjs embed enforce | report                   what happens outside DEV
//
// It writes config/embeds.json and nothing else: a tracked file, so `git diff`
// shows the change and a deploy carries it. Anything the app would refuse to read
// is refused here before it is written.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { USES, embedConfigFrom, embedProblems } from "../../lib/embeds/policy.mjs";
import { PROVIDERS } from "../../lib/embeds/providers.mjs";
import { flagsFrom } from "../lib/args.mjs";
import { blockedEmbeds } from "./scan.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FILE = join(ROOT, "config", "embeds.json");

const [command, target, ...rest] = process.argv.slice(2);
const flag = flagsFrom(rest);

function refuse(lines) {
  for (const line of [lines].flat()) console.error(`✗ ${line}`);
  process.exit(2);
}

function read() {
  try {
    return JSON.parse(readFileSync(FILE, "utf8"));
  } catch (error) {
    return refuse(`config/embeds.json cannot be read: ${error.message}`);
  }
}

function write(config, done) {
  const problems = embedProblems(config);
  if (problems.length > 0) refuse([...problems, "Nothing was changed."]);
  writeFileSync(FILE, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`✓ ${done}`);
}

/** `https://x.example.com/some/page` → `https://x.example.com`; anything else as it is. */
function address(value) {
  try {
    const { origin } = new URL(value);
    return origin === "null" ? value : origin;
  } catch {
    return value;
  }
}

const list = (value) => value?.split(",").map((part) => part.trim()).filter(Boolean);
const originOf = (entry) => (typeof entry === "string" ? entry : entry.origin);
const need = (what) => target && !target.startsWith("--") ? target : refuse(`${command} needs ${what}.`);

function sources(dir, files = []) {
  let entries;
  try {
    entries = readdirSync(join(ROOT, dir), { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sources(path, files);
    else if (entry.name.endsWith(".tsx")) files.push(path);
  }
  return files;
}

function status() {
  const raw = read();
  const problems = embedProblems(raw);
  if (problems.length > 0) {
    console.error("✗ config/embeds.json is ignored as a whole, so nothing is allowed:");
    for (const problem of problems) console.error(`    ${problem}`);
    process.exitCode = 1;
    return;
  }
  const config = embedConfigFrom(raw);

  console.log("This app may load from other websites:");
  const embeds = raw.embeds ?? [];
  if (embeds.length === 0) console.log("  nothing");
  for (const entry of embeds) {
    if (typeof entry === "string") console.log(`  ${entry}  (${PROVIDERS[entry].label})`);
    else {
      const lent = entry.permissions?.length ? `, may use ${entry.permissions.join(", ")}` : "";
      console.log(`  ${entry.origin}  (${entry.for.join(", ")}${lent})`);
    }
  }
  console.log("\nThese websites may show its /embed/ pages inside theirs:");
  if (config.embeddedBy.length === 0) console.log("  none");
  for (const origin of config.embeddedBy) console.log(`  ${origin}`);
  console.log(
    config.mode === "enforce"
      ? "\nOnce deployed: everything else is BLOCKED."
      : "\nOnce deployed: everything else is REPORTED, not blocked yet (node run.mjs embed enforce).",
  );
  console.log("While building, on this machine: always blocked.");

  const missing = ["app", "components", "modules"].flatMap((dir) =>
    sources(dir).flatMap((file) =>
      blockedEmbeds(readFileSync(join(ROOT, file), "utf8"), config).map((hit) => ({ file, ...hit })),
    ),
  );
  if (missing.length > 0) {
    console.error("\n✗ The code embeds something that is not allowed:");
    for (const { file, line, origin, use } of missing) {
      console.error(`    ${relative(ROOT, join(ROOT, file)).split(sep).join("/")}:${line}  ${origin} (${use})`);
    }
    process.exitCode = 1;
  }
}

switch (command) {
  case undefined:
    status();
    break;

  case "allow": {
    const name = need(`a name (${Object.keys(PROVIDERS).join(", ")}) or an https:// address`);
    const uses = list(flag("for"));
    const permissions = list(flag("permissions"));
    const why = flag("why");
    const config = read();
    config.embeds ??= [];
    if (!name.includes(":") && !name.includes(".")) {
      const known = name.toLowerCase();
      if (uses || permissions) refuse(`${name} is a known provider and brings its own list. For more, allow the address itself.`);
      if (config.embeds.includes(known)) {
        console.log(`✓ ${known} is allowed already.`);
        break;
      }
      if (!Object.hasOwn(PROVIDERS, known)) {
        refuse([
          `"${name}" is no known provider. Known are ${Object.keys(PROVIDERS).join(", ")}.`,
          "For anything else give the address the embed code loads: node run.mjs embed allow https://…",
        ]);
      }
      config.embeds.push(known);
      write(config, `${PROVIDERS[known].label} may be embedded now.`);
      break;
    }
    const origin = address(name.includes(":") ? name : `https://${name}`);
    const entry = config.embeds.find((one) => typeof one === "object" && one.origin === origin);
    const merged = {
      ...entry,
      origin,
      for: [...new Set([...(entry?.for ?? []), ...(uses ?? (entry ? [] : ["frame"]))])],
      ...(permissions || entry?.permissions
        ? { permissions: [...new Set([...(entry?.permissions ?? []), ...(permissions ?? [])])] }
        : {}),
      ...(why ? { why } : {}),
    };
    config.embeds = entry ? config.embeds.map((one) => (one === entry ? merged : one)) : [...config.embeds, merged];
    write(config, `${origin} is allowed now, as: ${merged.for.join(", ")}.`);
    if (merged.for.includes("script")) {
      console.log(
        "⚠️  A script from another website can do everything a signed-in visitor can do on the\n" +
          "   page it runs on. Keep it off the dashboard, and prefer an iframe where there is one.",
      );
    }
    break;
  }

  case "remove": {
    const name = need("the name or address to take out");
    const config = read();
    const gone = new Set([name.toLowerCase(), address(name.includes(":") ? name : `https://${name}`)]);
    const kept = (config.embeds ?? []).filter((entry) => !gone.has(originOf(entry)));
    if (kept.length === (config.embeds ?? []).length) refuse(`${name} is not in the list.`);
    write({ ...config, embeds: kept }, `${name} is no longer allowed.`);
    break;
  }

  case "allow-site": {
    const origin = address(need("the https:// address of the website that shows this app"));
    const config = read();
    if ((config.embeddedBy ?? []).includes(origin)) {
      console.log(`✓ ${origin} is allowed already.`);
      break;
    }
    write(
      { ...config, embeddedBy: [...(config.embeddedBy ?? []), origin] },
      `${origin} may show this app's pages under /embed/. Every other page stays refused.`,
    );
    break;
  }

  case "remove-site": {
    const origin = address(need("the https:// address to take out"));
    const config = read();
    const kept = (config.embeddedBy ?? []).filter((one) => one !== origin);
    if (kept.length === (config.embeddedBy ?? []).length) refuse(`${origin} is not in the list.`);
    write({ ...config, embeddedBy: kept }, `${origin} may no longer show this app.`);
    break;
  }

  case "enforce":
  case "report": {
    write(
      { ...read(), mode: command },
      command === "enforce"
        ? "With the next deploy the live app blocks what is not allowed."
        : "With the next deploy the live app only reports what is not allowed.",
    );
    break;
  }

  default:
    refuse(
      `Unknown: ${command}. Possible: allow, remove, allow-site, remove-site, enforce, report, ` +
        `or nothing for where it stands. Uses for --for: ${Object.keys(USES).join(", ")}.`,
    );
}
