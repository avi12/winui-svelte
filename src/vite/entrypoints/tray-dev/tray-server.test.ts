import { requestTrayRemoval, trayPipeName } from "./client.ts";
import { trayDevelopmentPlugin } from "./plugin.ts";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createLogger, createServer } from "vite";
import type { ViteDevServer } from "vite";

// The whole of the tray's development: a real dev server watching real files,
// the real build and the real tray process. Only the package the tray imports
// is a stand-in, which writes a log instead of making an icon.

const STEP_MILLISECONDS = 30_000;
const POLL_MILLISECONDS = 25;
// Long enough for a build that should not happen to show
const QUIET_MILLISECONDS = 1500;

const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "tray-server-")));
const root = path.join(folder, "app");
const LOG_FILE = path.join(folder, "calls.log");
const TRAY_FILE = path.join("app", "entrypoints", "tray.ts");
const MOVED_TRAY_FILE = path.join("app", "entrypoints", "tray", "index.ts");
const LABEL_FILE = path.join("app", "shared", "label.ts");
const OUTSIDE_FILE = path.join("beside", "suffix.ts");
const errors: string[] = [];
let server: ViteDevServer;

const STAND_IN = `import { appendFileSync } from "node:fs";
const log = line => appendFileSync(${JSON.stringify(LOG_FILE)}, line + "\\n");
export const defineTray = options => options;
export const claimTrayInstance = () => true;
export function createStandaloneTray({ tooltip }) {
  log("show " + tooltip + " " + process.pid);
  const timer = setInterval(() => {}, 1000);
  return {
    remove() {
      clearInterval(timer);
      log("remove " + tooltip);
    }
  };
}
`;

function traySource(shared: string) {
  return `import { defineTray } from "winui-svelte/tray/standalone";
import { label } from "${shared}/label.ts";
export default defineTray({ icon: "tray.ico", tooltip: label, guid: "g" });
`;
}

function labelSource(label: string) {
  return `import { suffix } from "../../beside/suffix.ts";
export const label = "${label}" + suffix;
`;
}

function write({ file, text }: {
  readonly file: string;
  readonly text: string;
}) {
  const target = path.join(folder, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function log() {
  return existsSync(LOG_FILE) ? readFileSync(LOG_FILE, "utf8").trim().split("\n") : [];
}

async function until({ isReached, what }: {
  readonly isReached: () => boolean;
  readonly what: string;
}) {
  const deadline = Date.now() + STEP_MILLISECONDS;
  while (!isReached()) {
    assert.ok(Date.now() < deadline, `${what} did not happen\nlog: ${log().join(", ")}\nerrors: ${errors.join("\n")}`);
    await sleep(POLL_MILLISECONDS);
  }
}

// Waits for the last line of the log, and returns the process it names
async function shows(tooltip: string) {
  await until({
    isReached: () => log().at(-1)?.startsWith(`show ${tooltip} `) === true,
    what: `showing ${tooltip}`
  });
  return Number(log().at(-1)?.split(" ").at(-1));
}

function isAlive(pid: number) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

before(async () => {
  write({
    file: path.join("app", "package.json"),
    text: `{ "type": "module" }`
  });
  write({
    file: path.join("app", "node_modules", "winui-svelte", "package.json"),
    text: JSON.stringify({
      name: "winui-svelte",
      type: "module",
      exports: {
        "./app": "./index.js",
        "./tray/standalone": "./index.js"
      }
    })
  });
  write({
    file: path.join("app", "node_modules", "winui-svelte", "index.js"),
    text: STAND_IN
  });
  write({
    file: OUTSIDE_FILE,
    text: `export const suffix = "";\n`
  });
  write({
    file: LABEL_FILE,
    text: "export const label = ;\n"
  });
  const logger = createLogger("silent");
  logger.error = message => {
    errors.push(message);
  };
  server = await createServer({
    configFile: false,
    root,
    appType: "custom",
    customLogger: logger,
    server: {
      middlewareMode: true,
      ws: false
    },
    plugins: [trayDevelopmentPlugin()]
  });
  await until({
    isReached: () => Object.values(server.watcher.getWatched()).some(names => names.includes(path.basename(LABEL_FILE))),
    what: "the watch"
  });
});

after(async () => {
  await server.close();
  await requestTrayRemoval(trayPipeName(path.join(root, ".winui", "tray")));
  rmSync(folder, {
    recursive: true,
    force: true,
    maxRetries: 10
  });
});

test("the tray of a dev server follows its files, its entrypoint's moves and its repairs", async context => {
  let pid = 0;

  await context.test("a first build that fails is repaired in a file the entrypoint imports", async () => {
    write({
      file: path.join("app", "entrypoints", "tray.ico"),
      text: ""
    });
    write({
      file: TRAY_FILE,
      text: traySource("../shared")
    });
    await until({
      isReached: () => errors.length > 0,
      what: "the failure"
    });
    assert.deepEqual(log(), []);
    write({
      file: LABEL_FILE,
      text: labelSource("one")
    });
    pid = await shows("one");
  });

  await context.test("a file outside the app's folder counts, a file the tray does not import does not", async () => {
    write({
      file: OUTSIDE_FILE,
      text: `export const suffix = "-more";\n`
    });
    assert.equal(await shows("one-more"), pid);
    const lines = log().length;
    write({
      file: path.join("app", "shared", "other.ts"),
      text: "export {};\n"
    });
    await sleep(QUIET_MILLISECONDS);
    assert.equal(log().length, lines);
  });

  await context.test("a build that fails keeps the tray, and the file it lacked repairs it", async () => {
    const lines = log().length;
    errors.length = 0;
    write({
      file: LABEL_FILE,
      text: `export { label } from "./added.ts";\n`
    });
    await until({
      isReached: () => errors.length > 0,
      what: "the failure"
    });
    assert.equal(log().length, lines);
    write({
      file: path.join("app", "shared", "added.ts"),
      text: `export const label = "two";\n`
    });
    assert.equal(await shows("two"), pid);
  });

  await context.test("a new icon reaches the tray", async () => {
    const lines = log().length;
    write({
      file: path.join("app", "entrypoints", "tray.ico"),
      text: "new"
    });
    await until({
      isReached: () => log().length === lines + 2,
      what: "the update"
    });
    assert.equal(readFileSync(path.join(root, ".winui", "tray", "tray.ico"), "utf8"), "new");
  });

  await context.test("an entrypoint that moves is followed by the same process", async () => {
    errors.length = 0;
    write({
      file: path.join("app", "entrypoints", "tray", "tray.ico"),
      text: "moved"
    });
    write({
      file: TRAY_FILE,
      text: traySource("../../shared")
    });
    await until({
      isReached: () => errors.length > 0,
      what: "the failure of an import that is right only after the move"
    });
    errors.length = 0;
    renameSync(path.join(folder, TRAY_FILE), path.join(folder, MOVED_TRAY_FILE));
    await until({
      isReached: () => readFileSync(path.join(root, ".winui", "tray", "tray.ico"), "utf8") === "moved",
      what: "the build of the moved entrypoint"
    });
    write({
      file: path.join("app", "shared", "added.ts"),
      text: `export const label = "three";\n`
    });
    assert.equal(await shows("three"), pid);
    assert.deepEqual(errors, []);
  });

  await context.test("an entrypoint that is deleted takes its tray and its process with it, and one that is back starts anew", async () => {
    rmSync(path.join(folder, MOVED_TRAY_FILE));
    await until({
      isReached: () => log().at(-1) === "remove three" && !isAlive(pid),
      what: "the end of the tray"
    });
    write({
      file: TRAY_FILE,
      text: traySource("../shared")
    });
    assert.notEqual(await shows("three"), pid);
  });
});
