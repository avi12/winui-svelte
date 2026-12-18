import { loadThreadModule } from "#src/dev/runtime/thread-module.js";
import { devRunFilePath } from "#src/dev/workers/dev-run-file.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { startDev } from "#src/dev/start-dev.js";

const APP_ID = "attach-demo";
const POLL_MILLISECONDS = 100;
const SETTLE_MILLISECONDS = 600;
const DEADLINE_MILLISECONDS = 30_000;
const DEV_VARIABLE_PREFIX = "WINUI_DEV_";
const RUNTIME = pathToFileURL(path.join(import.meta.dirname, "..", "runtime", "index.ts")).href;
const COUNTER_V1 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v1:${count}`;\n}\n";
const COUNTER_V2 = "let count = 0;\nexport function next() {\n  count += 1;\n  return `v2:${count}`;\n}\n";
const SWAPPED = /^main:v2:(?<main>\d+)\|ui:v2:(?<ui>\d+)$/u;

function threadEntry(thread: string) {
  return `import { next } from "./counter.ts";\nexport function ask() {\n  return \`${thread}:\${next()}\`;\n}\n`;
}

// The installed app: started with none of the dev run's variables, it finds the
// run by its id (baked into each thread, as a build does), loads its main thread
// here and its UI thread in a worker
const APP_SCRIPT = `import { Worker } from "node:worker_threads";
globalThis.__WINUI_APP_ID__ = ${JSON.stringify(APP_ID)};
const runtime = ${JSON.stringify(RUNTIME)};
const { loadThreadModule } = await import(runtime);
const main = await loadThreadModule({ thread: "main", bundled: async () => ({ ask: () => "bundled" }) });
const ui = new Worker(\`
globalThis.__WINUI_APP_ID__ = \${JSON.stringify(globalThis.__WINUI_APP_ID__)};
const { parentPort } = require("node:worker_threads");
import(\${JSON.stringify(runtime)})
  .then(({ loadThreadModule }) => loadThreadModule({ thread: "ui", bundled: async () => ({ ask: () => "bundled" }) }))
  .then(thread => {
    parentPort.on("message", () => parentPort.postMessage(thread.ask()));
    parentPort.postMessage("ready");
  });
\`, { eval: true });
ui.once("message", () => {
  process.stdout.write("ready\\n");
  process.stdin.on("data", () => {
    ui.once("message", reply => process.stdout.write(\`\${main.ask()}|\${reply}\\n\`));
    ui.postMessage("go");
  });
});
`;

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function appFolder() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-attach-")));
  const entrypoints = path.join(root, "entrypoints");
  mkdirSync(entrypoints);
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: APP_ID,
    type: "module"
  })
  );
  writeFileSync(path.join(entrypoints, "main.ts"), threadEntry("main"));
  writeFileSync(path.join(entrypoints, "window.ts"), threadEntry("ui"));
  writeFileSync(path.join(entrypoints, "counter.ts"), COUNTER_V1);
  writeFileSync(path.join(root, "app.mjs"), APP_SCRIPT);
  return {
    root,
    counter: path.join(entrypoints, "counter.ts")
  };
}

async function until(isDone: () => boolean) {
  const deadline = Date.now() + DEADLINE_MILLISECONDS;
  while (!isDone()) {
    const isLate = Date.now() > deadline;
    if (isLate) {
      throw new Error("timed out");
    }

    await wait(POLL_MILLISECONDS);
  }
}

function launchedEnvironment(localAppData: string) {
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith(DEV_VARIABLE_PREFIX));
  return {
    ...Object.fromEntries(inherited),
    LOCALAPPDATA: localAppData
  };
}

test("an app the OS started loads each thread from an attached dev run and swaps a module in place", async () => {
  const { root, counter } = appFolder();
  const localAppData = path.join(root, "local");
  const saved = process.env["LOCALAPPDATA"];
  process.env["LOCALAPPDATA"] = localAppData;
  const stop = new AbortController();
  const run = startDev({
    root,
    attach: true,
    signal: stop.signal
  });
  const file = devRunFilePath({ appId: APP_ID });
  // The OS starts the app once the dev run is up; it looks for the run once
  await until(() => existsSync(file));
  const app = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "app.mjs")], {
    env: launchedEnvironment(localAppData),
    stdio: ["pipe", "pipe", "inherit"]
  });
  try {
    const lines = createInterface({ input: app.stdout });
    const replies: string[] = [];
    lines.on("line", line => replies.push(line));
    await until(() => replies.includes("ready"));
    replies.length = 0;
    app.stdin.write("go\n");
    await until(() => replies.length > 0);
    assert.equal(replies.at(-1), "main:v1:1|ui:v1:1");
    await wait(SETTLE_MILLISECONDS);
    writeFileSync(counter, COUNTER_V2);
    await until(() => {
      app.stdin.write("go\n");
      return SWAPPED.test(replies.at(-1) ?? "");
    });
    const counts = SWAPPED.exec(replies.at(-1) ?? "")?.groups;
    // The same threads, each counter kept, the new code
    assert.equal(Number(counts?.["main"]) > 1, true);
    assert.equal(Number(counts?.["ui"]) > 1, true);
  } finally {
    app.kill();
    await once(app, "exit");
    stop.abort();
    assert.equal(await run, 0);
    process.env["LOCALAPPDATA"] = saved;
    for (const name of Object.keys(process.env).filter(variable => variable.startsWith(DEV_VARIABLE_PREFIX))) {
      delete process.env[name];
    }
  }

  assert.equal(existsSync(file), false);
  rmSync(root, {
    recursive: true,
    force: true
  });
});

test("without a dev run a thread loads its bundle", async () => {
  const loaded = await loadThreadModule({
    thread: "ui",
    bundled: () => Promise.resolve({ ask: () => "bundled" })
  });
  assert.equal(loaded.ask(), "bundled");
});

test("a thread loaded from one dev run is taken over by the next, swapping only what changed, its state kept", async () => {
  const { root, counter } = appFolder();
  const localAppData = path.join(root, "local");
  const saved = process.env["LOCALAPPDATA"];
  process.env["LOCALAPPDATA"] = localAppData;
  const file = devRunFilePath({ appId: APP_ID });
  const first = new AbortController();
  const runA = startDev({
    root,
    attach: true,
    signal: first.signal
  });
  await until(() => existsSync(file));
  const app = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "app.mjs")], {
    env: launchedEnvironment(localAppData),
    stdio: ["pipe", "pipe", "inherit"]
  });
  const second = new AbortController();
  let runB: Promise<number> | undefined;
  try {
    const lines = createInterface({ input: app.stdout });
    const replies: string[] = [];
    lines.on("line", line => replies.push(line));
    await until(() => replies.includes("ready"));
    replies.length = 0;
    app.stdin.write("go\n");
    await until(() => replies.length > 0);
    assert.equal(replies.at(-1), "main:v1:1|ui:v1:1");

    // The dev server restarts: run A ends, the source changes, run B starts
    first.abort();
    assert.equal(await runA, 0);
    await until(() => !existsSync(file));
    writeFileSync(counter, COUNTER_V2);
    runB = startDev({
      root,
      attach: true,
      signal: second.signal
    });
    await until(() => {
      app.stdin.write("go\n");
      return SWAPPED.test(replies.at(-1) ?? "");
    });
    const counts = SWAPPED.exec(replies.at(-1) ?? "")?.groups;
    assert.equal(Number(counts?.["main"]) > 1, true);
    assert.equal(Number(counts?.["ui"]) > 1, true);
  } finally {
    app.kill();
    await once(app, "exit");
    first.abort();
    second.abort();
    await runA;
    await runB;
    process.env["LOCALAPPDATA"] = saved;
    for (const name of Object.keys(process.env).filter(variable => variable.startsWith(DEV_VARIABLE_PREFIX))) {
      delete process.env[name];
    }
  }

  rmSync(root, {
    recursive: true,
    force: true
  });
});
