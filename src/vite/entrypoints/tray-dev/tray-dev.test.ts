import { requestTrayRemoval, requestTrayUpdate, trayPipeName } from "./client.ts";
import { serveLiveTray } from "./host.ts";
import { trayFiles } from "./files.ts";
import { trayDevelopment, updateTray } from "./updates.ts";
import type { TrayLink } from "./updates.ts";
import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

// No icon is ever made: the tray's calls are stand-ins, here and in the built
// tray.js, whose package imports are aliased to a module that writes a log.

const BUILD_TIMEOUT_MILLISECONDS = 60_000;

interface Tray {
  guid: string;
  label: string;
}

function fakeLink(reply: Awaited<ReturnType<TrayLink["request"]>>) {
  const calls: string[] = [];
  const link: TrayLink = {
    request() {
      calls.push("request");
      return Promise.resolve(reply);
    },
    start() {
      calls.push("start");
      return Promise.resolve({ ok: true });
    }
  };
  return {
    link,
    calls
  };
}

test("a running tray is updated and not started again; one is started when none answers", async () => {
  const running = fakeLink({ ok: true });
  await updateTray(running.link);
  assert.deepEqual(running.calls, ["request"]);

  const absent = fakeLink(null);
  await updateTray(absent.link);
  assert.deepEqual(absent.calls, ["request", "start"]);
});

const TRAY = path.resolve("app", "entrypoints", "tray.ts");
const MOVED_TRAY = path.resolve("app", "entrypoints", "tray", "index.ts");

// A tray whose build, update and removal are recorded; `placed` is where its entrypoint is
function fakeDevelopment(options: {
  readonly build?: () => Promise<void>;
  readonly settle?: () => Promise<void>;
} = {}) {
  const calls: string[] = [];
  const placed: { files: string[] } = { files: [TRAY] };
  const development = trayDevelopment({
    discover() {
      calls.push("discover");

      if (placed.files.length > 1) {
        throw new Error("declared twice");
      }

      return placed.files[0];
    },
    settle: options.settle ?? (() => Promise.resolve()),
    build(file) {
      calls.push(`build ${path.basename(file)}`);
      return options.build?.() ?? Promise.resolve();
    },
    apply() {
      calls.push("apply");
      return Promise.resolve();
    },
    remove() {
      calls.push("remove");
      return Promise.resolve();
    },
    isTrayFile: file => file === TRAY || file === MOVED_TRAY
  });
  return {
    development,
    placed,
    /** What was called since the last time, without the looks for the entrypoint. */
    done() {
      return calls.splice(0).filter(call => call !== "discover");
    },
    calls
  };
}

test("a change to the tray rebuilds and updates, another file does nothing, and changes during a build fold into one more", async () => {
  const releases: (() => void)[] = [];
  const { development, calls, done } = fakeDevelopment({
    build: () => new Promise<void>(resolve => {
      releases.push(resolve);
    })
  });
  await development.changed("other.ts");
  assert.deepEqual(calls, []);
  const first = development.changed(TRAY);
  void development.changed(TRAY);
  void development.changed(TRAY);
  await new Promise(resolve => setImmediate(resolve));
  releases.shift()?.();
  await new Promise(resolve => setImmediate(resolve));
  releases.shift()?.();
  await first;
  assert.deepEqual(done(), ["build tray.ts", "apply", "build tray.ts", "apply"]);
});

test("a change that arrives during a build that fails is built", async () => {
  const outcomes: ((error?: Error) => void)[] = [];
  const { development, done } = fakeDevelopment({
    build: () => new Promise<void>((resolve, reject) => {
      outcomes.push(error => error ? reject(error) : resolve());
    })
  });
  const first = development.changed(TRAY);
  await development.changed(TRAY);
  outcomes.shift()?.(new Error("broken"));
  await new Promise(resolve => setImmediate(resolve));
  outcomes.shift()?.();
  await assert.rejects(first, /broken/u);
  assert.deepEqual(done(), ["build tray.ts", "build tray.ts", "apply"]);
});

test("an app without a tray looks for one only when a file appears where a tray may be", async () => {
  const { development, placed, calls, done } = fakeDevelopment();
  placed.files = [];
  await development.start();
  calls.length = 0;
  for (const file of ["a.ts", "b.svelte", path.resolve("app", "entrypoints", "window.ts")]) {
    await development.changed(file);
  }

  assert.deepEqual(calls, []);
  placed.files = [TRAY];
  await development.changed(TRAY);
  assert.deepEqual(done(), ["build tray.ts", "apply"]);
});

test("an entrypoint that moves is followed, with its two events in either order, and one that is deleted takes the tray away", async () => {
  const { development, placed, done } = fakeDevelopment({
    settle() {
      placed.files = placed.files.length > 1 ? [MOVED_TRAY] : placed.files;
      return Promise.resolve();
    }
  });
  await development.start();
  done();
  // Added first: for a moment there are two
  placed.files = [TRAY, MOVED_TRAY];
  await development.changed(MOVED_TRAY);
  assert.deepEqual(done(), ["build index.ts", "apply"]);

  placed.files = [];
  await development.changed(MOVED_TRAY);
  assert.deepEqual(done(), ["remove"]);

  placed.files = [TRAY];
  await development.changed(TRAY);
  assert.deepEqual(done(), ["build tray.ts", "apply"]);
});

test("the files that count are the places of the entrypoint and what the last good build read; a failed one adds to them", () => {
  const menu = path.resolve("app", "shared", "menu.ts");
  const label = path.resolve("app", "shared", "label.ts");
  const added = path.resolve("app", "shared", "added", "index.ts");
  const files = trayFiles([TRAY, MOVED_TRAY]);
  assert.deepEqual([TRAY, MOVED_TRAY, menu].map(files.has), [true, true, false]);

  files.update({
    isBuilt: true,
    files: [menu.replaceAll("\\", "/")],
    missing: []
  });
  assert.deepEqual([TRAY, menu, label].map(files.has), [true, true, false]);

  files.update({
    isBuilt: false,
    files: [label],
    missing: ["@/shared/added.js"]
  });
  assert.deepEqual([menu, label, added].map(files.has), [true, true, true]);

  files.update({
    isBuilt: true,
    files: [label],
    missing: []
  });
  assert.deepEqual([menu, label, added].map(files.has), [false, true, false]);
});

test("the live tray replaces its icons on request, and keeps them when the new entrypoint fails", async () => {
  const calls: string[] = [];
  let entry: () => Tray = () => ({
    guid: "g",
    label: "one"
  });
  const pipeName = trayPipeName(`live-${process.pid}`);
  assert.equal(await requestTrayUpdate(pipeName), null);
  const server = serveLiveTray<Tray>({
    pipeName,
    load: () => Promise.resolve().then(() => ({
      trays: [entry()],
      create({ label }: Tray) {
        if (label === "bad icon") {
          throw new Error(label);
        }

        calls.push(`show ${label}`);
        return { remove: () => calls.push(`remove ${label}`) };
      }
    })),
    claim: () => true,
    end: () => calls.push("end")
  });
  await once(server, "listening");

  entry = () => ({
    guid: "g",
    label: "two"
  });
  assert.deepEqual(await requestTrayUpdate(pipeName), { ok: true });

  entry = () => {
    throw new Error("broken");
  };
  assert.deepEqual(await requestTrayUpdate(pipeName), {
    ok: false,
    error: "broken"
  });

  entry = () => ({
    guid: "g",
    label: "bad icon"
  });
  assert.deepEqual(await requestTrayUpdate(pipeName), {
    ok: false,
    error: "bad icon"
  });
  assert.deepEqual(calls, ["show one", "remove one", "show two", "remove two", "show two"]);

  calls.length = 0;
  assert.deepEqual(await requestTrayRemoval(pipeName), { ok: true });
  assert.deepEqual(calls, ["remove two", "end"]);
  assert.equal(await requestTrayUpdate(pipeName), null);
});

const FAKE_PACKAGE = `import { appendFileSync } from "node:fs";
export const defineTray = options => options;
export const claimTrayInstance = () => true;
export function createStandaloneTray({ tooltip }) {
  appendFileSync("calls.log", \`show \${tooltip} \${process.pid};\`);
  const timer = setInterval(() => {}, 1000);
  return {
    remove() {
      clearInterval(timer);
      appendFileSync("calls.log", \`remove \${tooltip};\`);
    }
  };
}
`;

function entrypointSource(tooltip: string) {
  return `import { defineTray } from "winui-svelte/tray/standalone";
export default defineTray({ icon: "tray.ico", tooltip: "${tooltip}", guid: "g" });
`;
}

test("the built dev tray.js stays the same process and loads the rebuilt entrypoint", {
  timeout: BUILD_TIMEOUT_MILLISECONDS
}, async () => {
  const root = mkdtempSync(path.join(tmpdir(), "live-tray-"));
  const outDirectory = path.join(root, "out");
  const file = path.join(root, "tray.ts");
  const fake = path.join(root, "fake.js");
  writeFileSync(fake, FAKE_PACKAGE);
  writeFileSync(path.join(root, "tray.ico"), "");
  const pipeName = trayPipeName(outDirectory);
  async function build(tooltip: string) {
    writeFileSync(file, entrypointSource(tooltip));
    await buildTray({
      root,
      file,
      outDirectory,
      isFirst: false,
      isMinified: false,
      development: {
         pipeName 
      },
      config: {
        resolve: {
          alias: {
            "winui-svelte/app": fake,
            "winui-svelte/tray/standalone": fake
          }
        }
      }
    });
  }

  await build("one");
  const tray = fork(path.join(outDirectory, "tray.js"), [], {
    cwd: outDirectory,
    stdio: "ignore"
  });
  try {
    const [first] = await once(tray, "message");
    assert.deepEqual(first, { ok: true });
    await build("two");
    assert.deepEqual(await requestTrayUpdate(pipeName), { ok: true });
    const log = readFileSync(path.join(outDirectory, "calls.log"), "utf8");
    assert.equal(log, `show one ${tray.pid};remove one;show two ${tray.pid};`);
  } finally {
    const exited = once(tray, "exit");
    tray.kill();
    await exited;
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
