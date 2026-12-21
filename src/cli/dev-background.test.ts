import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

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
const TICK_PATTERN = /tick (?<label>\w+) (?<started>\d+)/gu;

const BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

export default defineBackground({
  main() {
    const started = Date.now();
    setInterval(() => console.log(\`tick \${label()} \${started}\`), 100);
  }
});
`;

function labelModule(label: string) {
  return `export function label() {\n  return "${label}";\n}\n`;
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

  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", BIN, "dev"], {
    cwd: root,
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

function stopApp({ root, installed, child }: ReturnType<typeof startApp>) {
  // The background is a process of its own under `winui dev`
  spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
  // The link first, so removing the app can never follow it into the repository.
  unlinkSync(installed);
  rmSync(root, {
    recursive: true,
    force: true
  });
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
    stopApp(app);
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
    stopApp(app);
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
    stopApp(app);
  }
});
