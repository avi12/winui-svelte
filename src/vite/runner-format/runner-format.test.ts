import { buildApp } from "#src/vite/build.js";
import { startDev } from "#src/dev/start-dev.js";
import { devRunFilePath } from "#src/dev/workers/dev-run-file.js";
import { manifestFile } from "./manifest.ts";
import { ThreadFormat } from "./thread-format.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const APP_ID = "runner-format-demo";
const POLL_MILLISECONDS = 100;
const SETTLE_MILLISECONDS = 600;
const DEADLINE_MILLISECONDS = 60_000;
const DEV_VARIABLE_PREFIX = "WINUI_DEV_";
const RUNTIME = path.join(import.meta.dirname, "..", "..", "dev", "runtime", "index.ts").replaceAll("\\", "/");
// The tag comes from a CommonJS package, and the version passes through a binding the
// package generated (DeviceClass.All is 0); the tag is then read back from a WinRT Uri made
// by the class of a binding imported dynamically, as a namespace: all are shipped as copies
// in the runner format. The reply also says how often an unchanged module compiled by
// Svelte has evaluated, and that a component with a <style> of its own still loads; what stands
// between its parts is a text import
function counter(version: number) {
  return `import { tag } from "fixture-tag";
import { DeviceClass } from "winui-svelte/devices";
import { roInitialize } from "@microsoft/dynwinrt";
import { evaluations } from "@/threads/effects.svelte.ts";
import Badge from "../../package/Badge.svelte";
import separator from "./separator.txt" with { type: "text" };
roInitialize();
const bindings = await import("winui-svelte/bindings/windows/foundation/Uri");
const [host] = new bindings.Uri(\`https://\${tag}.example/\`).host.split(".");
let count = 0;
export function next() {
  count += 1;
  return [\`\${host}\${${version} + DeviceClass.All}\`, count, evaluations(), typeof Badge].join(separator);
}
`;
}

// A top-level side effect, as an app's update checker or device watcher starts: it runs once
// per thread, whatever dev run takes the thread over
const EFFECTS = `const key = Symbol.for("fixture.effects");
Reflect.set(globalThis, key, (Reflect.get(globalThis, key) ?? 0) + 1);
export const level = $state({ value: 1 });
export function evaluations() {
  return Reflect.get(globalThis, key);
}
`;

const BADGE = `<script>
  let { label = "badge" } = $props();
</script>

<text-block text={label} />

<style>
  text-block {
    margin: 4px;
  }
</style>
`;

const REPOSITORY = path.join(import.meta.dirname, "..", "..", "..");
const LINKED_PACKAGE = path.join("node_modules", "winui-svelte");
const SVELTE = path.join("node_modules", "svelte");
const DYNWINRT = path.join("node_modules", "@microsoft", "dynwinrt");

// The app links this checkout, as a consumer that develops against it does, and has Svelte
// and the WinRT projection of its own; the package beside it links the checkout and Svelte, as a
// workspace package does
const LINKS = [[LINKED_PACKAGE, REPOSITORY], [SVELTE, path.join(REPOSITORY, SVELTE)], [DYNWINRT, path.join(REPOSITORY, DYNWINRT)]] as const;

function linksOf(root: string) {
  const app = LINKS.map(([link, target]) => [path.join(root, link), target] as const);
  const besideApp = LINKS.slice(0, 2).map(([link, target]) => [path.join(root, "..", PACKAGE_FOLDER, link), target] as const);
  return [...app, ...besideApp];
}

function linkPackage(root: string) {
  for (const [link, target] of linksOf(root)) {
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(realpathSync.native(target), link, "junction");
  }
}

// The links go first, so removing the app (and the package beside it) never reaches the checkout
function removeApp(root: string) {
  for (const [link] of linksOf(root)) {
    unlinkSync(link);
  }

  rmSync(path.dirname(root), {
    recursive: true,
    force: true
  });
}

const STARTED = "main:v1:1:1:function|ui:v1:1:1:function";
// Each thread evaluated its unchanged modules once, before and after the dev run took it over
const SWAPPED = /^main:v2:(?<main>\d+):1:function\|ui:v2:(?<ui>\d+):1:function$/u;
const BUNDLED = "bundled";
const NODE_ENVIRONMENT = "NODE_ENV";
const APP_FOLDER = "app";
const PACKAGE_FOLDER = "package";
// A swap report of the dev run, and a module it could not serve
const SWAP_LINE = /\[vite\] swapped (?<count>\d+) module/u;
const SERVE_ERROR = "[vite] Error";
const ATTACHED = "dev: attached to";
// The thread on the main thread and the one in the worker
const THREAD_COUNT = 2;
// Long enough for each thread to find the run and compare what it serves
const TAKEOVER_MILLISECONDS = 4000;

// The `@/` alias comes from a plugin of winui.config.ts, as an app's own does
function threadSource(thread: string) {
  return `import { next } from "@/threads/counter.ts";\nexport function ask() {\n  return \`${thread}:\${next()}\`;\n}\n`;
}

// The host: its main thread and its UI thread's worker load their code with loadThreadModule
const MAIN_ENTRY = `import { Worker } from "node:worker_threads";
import path from "node:path";
import { loadThreadModule } from ${JSON.stringify(RUNTIME)};
const main = await loadThreadModule({ thread: "main", bundled: async () => ({ ask: () => ${JSON.stringify(BUNDLED)} }) });
const ui = new Worker(path.join(import.meta.dirname, "window.js"));
ui.once("message", () => {
  process.stdout.write("ready\\n");
  process.stdin.on("data", () => {
    ui.once("message", reply => process.stdout.write(\`\${main.ask()}|\${reply}\\n\`));
    ui.postMessage("go");
  });
});
`;
const WINDOW_ENTRY = `import { parentPort } from "node:worker_threads";
import { loadThreadModule } from ${JSON.stringify(RUNTIME)};
const thread = await loadThreadModule({ thread: "ui", bundled: async () => ({ ask: () => ${JSON.stringify(BUNDLED)} }) });
parentPort.on("message", () => parentPort.postMessage(thread.ask()));
parentPort.postMessage("ready");
`;

const CONFIG = `import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("./", import.meta.url));
const alias = {
  name: "app-alias",
  resolveId(id) {
    return id.startsWith("@/") ? root + id.slice(2) : undefined;
  }
};
export default {
  dev: { threads: { main: "threads/main-thread.ts", ui: "threads/ui-thread.ts" } },
  vite: { plugins: [alias] }
};
`;

// The app, and beside it, outside its root, a package of its workspace with a styled component
function appFolder() {
  const parent = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-runner-format-")));
  const root = path.join(parent, APP_FOLDER);
  for (const folder of ["entrypoints", "threads", path.join("node_modules", "fixture-tag"), path.join("..", PACKAGE_FOLDER)]) {
    mkdirSync(path.join(root, folder), { recursive: true });
  }

  const files = {
    "package.json": JSON.stringify({
      name: APP_ID,
      type: "module"
    }),
    "winui.config.ts": CONFIG,
    "entrypoints/main.ts": MAIN_ENTRY,
    "entrypoints/window.ts": WINDOW_ENTRY,
    "threads/main-thread.ts": threadSource("main"),
    "threads/ui-thread.ts": threadSource("ui"),
    "threads/counter.ts": counter(1),
    "threads/effects.svelte.ts": EFFECTS,
    "threads/separator.txt": ":",
    [`../${PACKAGE_FOLDER}/Badge.svelte`]: BADGE,
    "node_modules/fixture-tag/package.json": JSON.stringify({
      name: "fixture-tag",
      main: "index.cjs"
    }),
    "node_modules/fixture-tag/index.cjs": "exports.tag = \"v\";\n"
  };
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(path.join(root, name), text);
  }

  linkPackage(root);

  return root;
}

const BUILD_MODULE = pathToFileURL(path.join(import.meta.dirname, "..", "build.ts")).href;

// The build runs in a process of its own, started from another folder than the dev run's (as an
// install script builds from one folder and a workspace script runs the dev run from another):
// Svelte names a component's scoping class from its path relative to the process's working folder
// unless it is told a root
async function buildElsewhere({ root, outDirectory, folder }: { readonly root: string; readonly outDirectory: string; readonly folder: string }) {
  const options = {
    root,
    outDirectory,
    appId: APP_ID,
    threadFormat: ThreadFormat.RUNNER,
    threads: {
      main: "threads/main-thread.ts",
      ui: "threads/ui-thread.ts"
    }
  };
  const script = `const { buildApp } = await import(${JSON.stringify(BUILD_MODULE)});
await buildApp(${JSON.stringify(options)});
`;
  const build = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "--eval", script], {
    cwd: folder,
    stdio: ["ignore", "inherit", "inherit"]
  });
  const [code] = await once(build, "exit");
  assert.equal(code, 0);
}

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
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

function countsOf(reply: string | undefined) {
  const groups = SWAPPED.exec(reply ?? "")?.groups;
  return {
    main: Number(groups?.["main"] ?? 0),
    ui: Number(groups?.["ui"] ?? 0)
  };
}

// How many modules each swap the dev run told of had, in order
function swapCounts(output: readonly string[]) {
  return output.flatMap(text => SWAP_LINE.exec(text)?.groups?.["count"] ?? []);
}

test("a thread started from a runner-format build is taken over by a dev run that starts later, keeping its state", async () => {
  const root = appFolder();
  const outDirectory = path.join(root, "out");
  await buildElsewhere({
    root,
    outDirectory,
    folder: path.join(root, "..", PACKAGE_FOLDER)
  });
  assert.equal(
    existsSync(
                 manifestFile({
    outDirectory,
    thread: "ui"
  })
               ), true
  );
  const localAppData = path.join(root, "local");
  mkdirSync(localAppData);
  // The installed app, started with no dev run
  const app = spawn(process.execPath, [path.join(outDirectory, "main.js")], {
    env: launchedEnvironment(localAppData),
    stdio: ["pipe", "pipe", "inherit"]
  });
  const saved = process.env["LOCALAPPDATA"];
  const savedNodeEnvironment = process.env[NODE_ENVIRONMENT];
  const runFile = devRunFilePath({
    appId: APP_ID,
    environment: {
       LOCALAPPDATA: localAppData 
    }
  });
  const stop = new AbortController();
  let run: Promise<number> | undefined;
  // The dev run's output, which it writes to this process's stderr
  const output: string[] = [];
  const write = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk: string | Uint8Array) => {
    output.push(String(chunk));
    return write(chunk);
  };
  try {
    const lines = createInterface({ input: app.stdout });
    const replies: string[] = [];
    lines.on("line", line => replies.push(line));
    await until(() => replies.includes("ready"));
    replies.length = 0;
    app.stdin.write("go\n");
    await until(() => replies.length > 0);
    assert.equal(replies.at(-1), STARTED);

    // A dev run starts later, with nothing changed since the build: a process of its own (this
    // one), whose NODE_ENV no build has set and whose working folder is not the build's
    process.env["LOCALAPPDATA"] = localAppData;
    delete process.env[NODE_ENVIRONMENT];
    run = startDev({
      root,
      attach: true,
      signal: stop.signal
    });
    await until(() => output.some(text => text.includes(ATTACHED)));
    await wait(TAKEOVER_MILLISECONDS);
    replies.length = 0;
    app.stdin.write("go\n");
    await until(() => replies.length > 0);
    // The takeover swapped nothing: the build and the run serve every module alike
    assert.deepEqual(output.filter(text => SWAP_LINE.test(text) || text.includes(SERVE_ERROR)), []);
    assert.equal(replies.at(-1), "main:v1:2:1:function|ui:v1:2:1:function");

    // Then the source changes: that one module swaps, in each thread
    writeFileSync(path.join(root, "threads", "counter.ts"), counter(2));
    await until(() => {
      app.stdin.write("go\n");
      return SWAPPED.test(replies.at(-1) ?? "");
    });
    // Each thread runs the new code a moment before the dev run prints that it swapped
    await until(() => swapCounts(output).length >= THREAD_COUNT);
    assert.deepEqual(output.filter(text => text.includes(SERVE_ERROR)), []);
    assert.deepEqual(swapCounts(output), ["1", "1"]);
    const swapped = countsOf(replies.at(-1));
    // The same threads, each counter kept, the new code
    assert.equal(swapped.main > 1, true);
    assert.equal(swapped.ui > 1, true);

    // The run ends: the threads keep the code they last ran
    stop.abort();
    assert.equal(await run, 0);
    await wait(SETTLE_MILLISECONDS);
    replies.length = 0;
    app.stdin.write("go\n");
    await until(() => replies.length > 0);
    const kept = countsOf(replies.at(-1));
    assert.equal(kept.main > swapped.main, true);
    assert.equal(kept.ui > swapped.ui, true);
  } finally {
    app.kill();
    await once(app, "exit");
    stop.abort();
    await run;
    process.env["LOCALAPPDATA"] = saved;
    process.stderr.write = write;

    if (savedNodeEnvironment !== undefined) {
      process.env[NODE_ENVIRONMENT] = savedNodeEnvironment;
    }

    for (const name of Object.keys(process.env).filter(variable => variable.startsWith(DEV_VARIABLE_PREFIX))) {
      delete process.env[name];
    }
  }

  assert.equal(existsSync(runFile), false);
  removeApp(root);
});

test("a build of the default thread format carries no runner-format code", async () => {
  const root = appFolder();
  const outDirectory = path.join(root, "out");
  await buildApp({
    root,
    outDirectory,
    appId: APP_ID
  });
  const bundle = readFileSync(path.join(outDirectory, "main.js"), "utf8");
  assert.doesNotMatch(bundle, /loadSwappableThread|localLine/u);
  assert.equal(
    existsSync(
                 manifestFile({
    outDirectory,
    thread: "main"
  })
               ), false
  );
  removeApp(root);
});
