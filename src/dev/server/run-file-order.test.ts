import { startHostKernel } from "#src/dev/kernel/host-kernel.js";
import { devRunFilePath } from "#src/dev/workers/dev-run-file.js";
import { connectModulePipe, ModuleEnvironmentName, modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { lazy } from "#src/vite/dev/swap/timing/lazy.js";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";

const APP_ID = "run-file-order";
const LATE_READY = path.join(import.meta.dirname, "fixtures", "late-ready.ts");
const LIMIT_MILLISECONDS = 30_000;
const POLL_MILLISECONDS = 5;

function appFolder() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-run-file-")));
  const manifest = {
    name: APP_ID,
    type: "module"
  };
  mkdirSync(path.join(root, "entrypoints"));
  writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
  writeFileSync(path.join(root, "entrypoints", "main.ts"), "export const value = 1;\n");
  return root;
}

// 0.2.6 and earlier wrote the file first: an app that read it at once found no pipe, never tried again and took no save of that run
test("the pipe a dev run names is open by the time the run file names it, and closes after the file is gone", async () => {
  const root = appFolder();
  const environment = {
    ...process.env,
    LOCALAPPDATA: path.join(root, "local")
  };
  const file = devRunFilePath({
    appId: APP_ID,
    environment
  });
  const pipe = modulePipeName();
  const starting = startHostKernel({
    root,
    pipe,
    environment,
    generationFile: LATE_READY
  });
  const close = lazy(() => starting.then(kernel => kernel.close()));
  try {
    const signal = AbortSignal.timeout(LIMIT_MILLISECONDS);
    while (!existsSync(file)) {
      await wait(POLL_MILLISECONDS, undefined, { signal });
    }

    const line = connectModulePipe({
      name: pipe,
      environment: ModuleEnvironmentName.WINDOW
    });
    const closed = once(line, "close");
    const question = {
      type: "custom",
      event: "vite:invoke",
      data: {
        name: "getBuiltins",
        id: "send:1",
        data: []
      }
    };
    line.postMessage(question);
    const answered = once(line, "message", { signal });
    const outcome = await Promise.race([answered.then(() => "answered"), closed.then(() => "closed")]);
    assert.equal(outcome, "answered");

    const isFileLeft = closed.then(() => existsSync(file));
    await close();
    assert.equal(await isFileLeft, false);
  } finally {
    await close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
