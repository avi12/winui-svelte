import { requestTrayUpdate, trayPipeName } from "./client.ts";
import { serveLiveTray } from "./host.ts";
import { trayDevelopment, trayFiles, trayLifecycle, updateTray } from "./updates.ts";
import type { TrayLink } from "./updates.ts";
import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

test("a change to the tray rebuilds and updates, another file does nothing, and changes during a build fold into one more", async () => {
  const calls: string[] = [];
  const releases: (() => void)[] = [];
  const development = trayDevelopment({
    build() {
      calls.push("build");
      return new Promise<void>(resolve => {
        releases.push(resolve);
      });
    },
    apply() {
      calls.push("apply");
      return Promise.resolve();
    },
    isTrayFile: file => file === "tray.ts"
  });
  await development.changed("other.ts");
  assert.deepEqual(calls, []);
  const first = development.changed("tray.ts");
  void development.changed("tray.ts");
  void development.changed("tray.ts");
  releases.shift()?.();
  await new Promise(resolve => setImmediate(resolve));
  releases.shift()?.();
  await first;
  assert.deepEqual(calls, ["build", "apply", "build", "apply"]);
});

test("the files that count are the modules of the last good build, from any folder", () => {
  const files = trayFiles(path.resolve("app", "entrypoints", "tray.ts"));
  assert.equal(files.has(path.resolve("app", "entrypoints", "tray.ts")), true);
  assert.equal(files.has(path.resolve("app", "shared", "menu.ts")), false);
  files.replace([path.resolve("app", "shared", "menu.ts").replaceAll("\\", "/")]);
  assert.equal(files.has(path.resolve("app", "shared", "menu.ts")), true);
  assert.equal(files.has(path.resolve("app", "entrypoints", "tray.ts")), true);
  assert.equal(files.has(path.resolve("app", "shared", "other.ts")), false);
});

test("an entrypoint added while running starts the tray, once", async () => {
  const calls: string[] = [];
  const found: { file?: string } = {};
  const lifecycle = trayLifecycle({
    discover: () => found.file,
    develop(file) {
      return trayDevelopment({
        build() {
          calls.push(`build ${file}`);
          return Promise.resolve();
        },
        apply() {
          calls.push("apply");
          return Promise.resolve();
        },
        isTrayFile: changed => changed === file
      });
    }
  });
  await lifecycle.begin();
  await lifecycle.changed("a.ts");
  assert.deepEqual(calls, []);

  found.file = "tray.ts";
  await lifecycle.changed("tray.ts");
  assert.deepEqual(calls, ["build tray.ts", "apply"]);

  await lifecycle.changed("other.ts");
  await lifecycle.changed("tray.ts");
  assert.deepEqual(calls, ["build tray.ts", "apply", "build tray.ts", "apply"]);
});

test("a build that fails does not apply, and the next change builds again", async () => {
  const calls: string[] = [];
  let isBroken = true;
  const development = trayDevelopment({
    build() {
      calls.push("build");
      return isBroken ? Promise.reject(new Error("broken")) : Promise.resolve();
    },
    apply() {
      calls.push("apply");
      return Promise.resolve();
    },
    isTrayFile: () => true
  });
  await assert.rejects(development.changed("x"), /broken/);
  isBroken = false;
  await development.changed("x");
  assert.deepEqual(calls, ["build", "build", "apply"]);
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
    claim: () => true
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
  server.close();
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

test("the build reports every module of the generation, also from another folder", {
  timeout: BUILD_TIMEOUT_MILLISECONDS
}, async () => {
  const root = mkdtempSync(path.join(tmpdir(), "live-tray-modules-"));
  const outDirectory = path.join(root, "out");
  const file = path.join(root, "entrypoints", "tray.ts");
  const helper = path.join(root, "shared", "label.ts");
  const fake = path.join(root, "fake.js");
  mkdirSync(path.dirname(file));
  mkdirSync(path.dirname(helper));
  writeFileSync(fake, FAKE_PACKAGE);
  writeFileSync(helper, `export const label = "one";\n`);
  writeFileSync(path.join(root, "entrypoints", "tray.ico"), "");
  const source = `import { defineTray } from "winui-svelte/tray/standalone";
import { label } from "../shared/label.ts";
export default defineTray({ icon: "tray.ico", tooltip: label, guid: "g" });
`;
  writeFileSync(file, source);
  let modules: readonly string[] = [];
  try {
    await buildTray({
      root,
      file,
      outDirectory,
      isFirst: false,
      isMinified: false,
      development: {
        pipeName: trayPipeName(outDirectory)
      },
      onModules(files) {
        modules = files;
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
    const tracked = trayFiles(file);
    tracked.replace(modules);
    assert.equal(tracked.has(helper), true);
    assert.equal(modules.some(module => module.includes("\0")), false);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});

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
