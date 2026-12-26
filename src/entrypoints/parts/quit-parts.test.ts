import { definePart, PartStopReason } from "./define-part.ts";
import { partsRegistry } from "./part-group.ts";
import { quitParts } from "./quit-parts.ts";
import { runParts } from "./run-parts.ts";
import { commitSwap } from "#src/dev/runtime/swap-report.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const CHILD = path.join(import.meta.dirname, "fixtures", "quit-child.ts");
const SHORT_LIMIT = 50;
const SETTLE_MILLISECONDS = 300;

async function quitOfChild(mode: "build" | "dev") {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "parts-quit-")), "stops.txt");
  const code = `const { main } = await import(${JSON.stringify(pathToFileURL(CHILD).href)}); await main({ outputFile: process.env.QUIT_FILE, isDev: process.env.QUIT_MODE === "dev" });`;
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", code], {
    env: {
      ...process.env,
      QUIT_FILE: file,
      QUIT_MODE: mode
    },
    stdio: ["ignore", "inherit", "inherit", "ipc"]
  });
  await once(child, "message");
  const ended = once(child, "exit");
  child.send("quit");
  await ended;
  return readFileSync(file, "utf8").trim().split("\n");
}

test("a build's process that is asked to end stops its parts last to first with the reason quit", async () => {
  assert.deepEqual(await quitOfChild("build"), ["timer:quit", "tray:quit", "storage:quit"]);
});

test("the same under winui dev", async () => {
  assert.deepEqual(await quitOfChild("dev"), ["timer:quit", "tray:quit", "storage:quit"]);
});

test("a part whose stop never ends is left after its limit, and the others still stop", async () => {
  globalThis.__WINUI_DEV__ = false;
  const registry = partsRegistry();
  registry.groups.clear();
  delete registry.quitting;
  const lines: string[] = [];
  const events: string[] = [];
  const parts = [
    definePart({
      name: "storage",
      start: () => 1,
      stop: (_value, { reason }) => events.push(`storage:${reason}`)
    }),
    definePart({
      name: "stuck",
      start: () => 2,
      stop: () => new Promise(() => undefined)
    })
  ];
  await runParts({
    name: "limits",
    parts: () => parts,
    report: line => lines.push(line)
  });
  await quitParts({ limitMilliseconds: SHORT_LIMIT });
  assert.deepEqual(events, [`storage:${PartStopReason.QUIT}`]);
  assert.ok(lines.some(line => line.startsWith("part stuck did not stop")), lines.join("\n"));
  registry.groups.clear();
  delete registry.quitting;
});

test("a save that arrives once the app has begun to quit starts no part again", async () => {
  globalThis.__WINUI_DEV__ = true;
  const registry = partsRegistry();
  registry.groups.clear();
  delete registry.quitting;
  const events: string[] = [];
  const parts = (version: string) => () => [
    definePart({
      name: `late-${version}`,
      start: () => events.push(`${version}:start`),
      stop: (_value, { reason }) => events.push(`${version}:${reason}`)
    })
  ];
  await runParts({
    name: "late",
    parts: parts("one"),
    report: () => undefined
  });
  await quitParts();
  await runParts({
    name: "late",
    parts: parts("two"),
    report: () => undefined
  });
  commitSwap({ modules: [] });
  await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
  assert.deepEqual(events, ["one:start", `one:${PartStopReason.QUIT}`]);
  registry.groups.clear();
  delete registry.quitting;
  globalThis.__WINUI_DEV__ = false;
});
