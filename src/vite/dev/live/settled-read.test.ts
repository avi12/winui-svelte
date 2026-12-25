import { startModuleServer } from "#src/vite/dev/server.js";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { readSettled } from "./settled-read.ts";

const TEMPORARY_FILES = 5;
const FILE_LIFE_MILLISECONDS = 20;
const SETTLED_MILLISECONDS = 1500;

function readFailing(code: string) {
  return () => Promise.reject(Object.assign(new Error(code), { code }));
}

test("a changed file that is gone when it is read swaps nothing, and any other failed read is reported", async () => {
  assert.deepEqual(await readSettled(readFailing("ENOENT")), []);
  assert.equal(await readSettled(() => "text"), undefined);
  await assert.rejects(readSettled(readFailing("EPERM")), /EPERM/u);
});

test("files created and deleted at once give no server error and no update", async context => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-settled-")));
  writeFileSync(path.join(root, "entry.ts"), "export const value = 1;\n");
  const written: string[] = [];
  context.mock.method(process.stderr, "write", (text: unknown) => {
    written.push(String(text));
    return true;
  });
  context.mock.method(console, "error", (...parts: unknown[]) => {
    written.push(parts.join(" "));
  });
  const server = await startModuleServer({ root });
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    assert.ok(environment !== undefined);
    await environment.fetchModule("/entry.ts", undefined, { cached: false });
    const sent: unknown[] = [];
    context.mock.method(environment.hot, "send", (...payload: unknown[]) => {
      sent.push(payload);
    });
    const seen: string[] = [];
    server.watcher.on("add", file => {
      seen.push(file);
      // Gone before Vite, told of it now, reads it
      rmSync(file, { force: true });
    });
    await sleep(SETTLED_MILLISECONDS);
    const names = Array.from({ length: TEMPORARY_FILES }, (_, iFile) => path.join(root, `sed${iFile}Abc`));
    for (const name of names) {
      writeFileSync(name, "text");
    }

    await sleep(FILE_LIFE_MILLISECONDS * TEMPORARY_FILES);
    for (const name of names) {
      rmSync(name, { force: true });
    }

    await sleep(SETTLED_MILLISECONDS);
    assert.ok(seen.length > 0, "the watcher told of the files");
    assert.doesNotMatch(written.join("\n"), /ENOENT|Internal Server Error/u);
    assert.deepEqual(sent, []);
  } finally {
    await server.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
