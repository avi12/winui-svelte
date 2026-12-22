import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { removeFolder } from "#test/support/remove-folder.ts";
import { PACKAGE_FOLDERS_VARIABLE } from "#src/vite/hot-swap/package-folders.js";

// `winui dev` on an app with a background entrypoint and no window: a saved
// file the background imports swaps into the running process, which keeps
// the state its `main` made.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const BIN = path.join(import.meta.dirname, "bin.ts");
const TIMEOUT_MILLISECONDS = 120_000;
const WAIT_MILLISECONDS = 30_000;
const POLL_MILLISECONDS = 100;
// For the watcher to see the files the background loaded
const SETTLE_MILLISECONDS = 1000;
const TICK_PATTERN = /tick (?<label>\w+) (?<started>\d+) (?<mark>\w+)/gu;

const BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";
import { mark } from "../library/lib/mark.js";

export default defineBackground({
  main() {
    const started = Date.now();
    setInterval(() => console.log(\`tick \${label()} \${started} \${mark()}\`), 100);
  }
});
`;

function labelModule(label: string) {
  return `export function label() {\n  return "${label}";\n}\n`;
}

function markModule(mark: string) {
  return `export function mark() {\n  return "${mark}";\n}\n`;
}

function startApp({ hasLabel }: { readonly hasLabel: boolean }) {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "dev-background-"));
  mkdirSync(path.join(root, "entrypoints"));
  mkdirSync(path.join(root, "node_modules"));
  const installed = path.join(root, "node_modules", "winui-svelte");
  symlinkSync(PACKAGE_ROOT, installed, "junction");
  writeFileSync(path.join(root, "package.json"), "{ \"type\": \"module\" }\n");
  writeFileSync(path.join(root, "entrypoints", "background.ts"), BACKGROUND);

  if (hasLabel) {
    writeFileSync(path.join(root, "label.ts"), labelModule("one"));
  }

  // A package the app is developed beside, whose rebuilds the running process takes
  const library = path.join(root, "library", "lib");
  mkdirSync(library, { recursive: true });
  writeFileSync(path.join(library, "mark.js"), markModule("a"));
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", BIN, "dev"], {
    cwd: root,
    env: {
      ...process.env,
      [PACKAGE_FOLDERS_VARIABLE]: library
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => {
      output += String(chunk);
    });
  }

  return {
    root,
    installed,
    child,
    output: () => output
  };
}

async function stopApp({ root, installed, child }: ReturnType<typeof startApp>) {
  // The background is a process of its own under `winui dev`
  spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
  // The link first, so removing the app can never follow it into the repository.
  unlinkSync(installed);
  await removeFolder(root);
}

function ticksOf(output: string) {
  return [...output.matchAll(TICK_PATTERN)].map(match => match.groups ?? {});
}

async function until({ isMet, output }: { readonly isMet: () => boolean; readonly output: () => string }) {
  const deadline = Date.now() + WAIT_MILLISECONDS;
  while (!isMet() && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
  }

  assert.ok(isMet(), output().slice(-2000));
}

test("winui dev swaps a module the background imports into the running process", { timeout: TIMEOUT_MILLISECONDS }, async () => {
  const app = startApp({ hasLabel: true });
  const { root, output } = app;
  function ticks() {
    return ticksOf(output());
  }

  try {
    await until({
      isMet: () => ticks().some(tick => tick["label"] === "one"),
      output
    });
    const [first] = ticks();
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    writeFileSync(path.join(root, "label.ts"), labelModule("two"));
    await until({
      isMet: () => ticks().some(tick => tick["label"] === "two"),
      output
    });
    const swapped = ticks().find(tick => tick["label"] === "two");
    assert.equal(swapped?.["started"], first?.["started"], "the same process, its main not run again");
    assert.match(output(), /background worker: swapped 1 module/u);
  } finally {
    await stopApp(app);
  }
});

test("a background still swaps the app's modules after a package it runs on was rebuilt", { timeout: TIMEOUT_MILLISECONDS }, async () => {
  const app = startApp({ hasLabel: true });
  const { root, output } = app;
  const isShown = (shown: string) => () => ticksOf(output()).some(tick => `${tick["label"]} ${tick["mark"]}` === shown);
  try {
    await until({
      isMet: isShown("one a"),
      output
    });
    const [first] = ticksOf(output());
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    writeFileSync(path.join(root, "library", "lib", "mark.js"), markModule("b"));
    await until({
      isMet: isShown("one b"),
      output
    });
    for (const label of ["two", "three"]) {
      writeFileSync(path.join(root, "label.ts"), labelModule(label));
      await until({
        isMet: isShown(`${label} b`),
        output
      });
    }

    const starts = new Set(ticksOf(output()).map(tick => tick["started"]));
    assert.deepEqual([...starts], [first?.["started"]], "the same process, its main not run again");
  } finally {
    await stopApp(app);
  }
});

test("a background still swaps after the module server restarted in place, twice", { timeout: TIMEOUT_MILLISECONDS }, async () => {
  const app = startApp({ hasLabel: true });
  const { root, output } = app;
  const isShown = (label: string) => () => ticksOf(output()).some(tick => tick["label"] === label);
  const restarts = () => [...output().matchAll(/a dependency changed; the module server restarts in place/gu)].length;
  try {
    await until({
      isMet: isShown("one"),
      output
    });
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    for (const [iRestart, label] of ["two", "three"].entries()) {
      writeFileSync(path.join(root, "package.json"), `{ "type": "module", "version": "1.0.${iRestart}" }\n`);
      await until({
        isMet: () => restarts() > iRestart,
        output
      });
      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS * 2));
      writeFileSync(path.join(root, "label.ts"), labelModule(label));
      await until({
        isMet: isShown(label),
        output
      });
    }

    assert.doesNotMatch(output(), /runs its bundle/u);
    assert.equal(new Set(ticksOf(output()).map(tick => tick["started"])).size, 1, "the same process, its main not run again");
  } finally {
    await stopApp(app);
  }
});

test("a background that fails to load leaves winui dev up, and starts at the next save", { timeout: TIMEOUT_MILLISECONDS }, async () => {
  const app = startApp({ hasLabel: false });
  const { root, child, output } = app;
  try {
    await until({
      isMet: () => output().includes("starts again when a file is saved"),
      output
    });
    assert.equal(child.exitCode, null, "winui dev is still running");
    writeFileSync(path.join(root, "label.ts"), labelModule("one"));
    await until({
      isMet: () => ticksOf(output()).some(tick => tick["label"] === "one"),
      output
    });
  } finally {
    await stopApp(app);
  }
});

test("an error swapped code throws in a timer keeps the background running on, to take the next save", { timeout: TIMEOUT_MILLISECONDS }, async () => {
  const app = startApp({ hasLabel: true });
  const { root, output } = app;
  function ticks() {
    return ticksOf(output());
  }

  try {
    await until({
      isMet: () => ticks().some(tick => tick["label"] === "one"),
      output
    });
    const [first] = ticks();
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    writeFileSync(path.join(root, "label.ts"), "export function label() {\n  throw new TypeError(\"broken mid-edit\");\n}\n");
    await until({
      isMet: () => output().includes("broken mid-edit"),
      output
    });
    writeFileSync(path.join(root, "label.ts"), labelModule("three"));
    await until({
      isMet: () => ticks().some(tick => tick["label"] === "three"),
      output
    });
    const swapped = ticks().find(tick => tick["label"] === "three");
    assert.equal(swapped?.["started"], first?.["started"], "the same process, its main not run again");
    assert.doesNotMatch(output(), /the background exited/u);
  } finally {
    await stopApp(app);
  }
});
