import { startModuleServer } from "./server.ts";
import { WINDOW_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The server compiles ahead of the window, which asks for one module at a time.

const FILES = {
  "entry.ts": "import \"./part.ts\";\nimport \"./loaded-by-node.js\";\nimport \"./broken.ts\";\n",
  "part.ts": "import \"./leaf.ts\";\nexport const later = () => import(\"./lazy.ts\");\n",
  "leaf.ts": "export const leaf = 1;\n",
  "lazy.ts": "export const lazy = 1;\n",
  "loaded-by-node.js": "export const native = 1;\n",
  "broken.ts": "export const = ;\n"
};
const POLL_MILLISECONDS = 10;
const LATE_MILLISECONDS = 10_000;

test("what the first module imports is compiled before the window asks: not what loads later, what Node loads, or what is broken", async context => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-ahead-")));
  for (const [file, text] of Object.entries(FILES)) {
    writeFileSync(path.join(root, file), text);
  }

  const written = context.mock.method(process.stderr, "write", () => true);
  const server = await startModuleServer({
    root,
    first: "/entry.ts",
    isNative: file => file.endsWith("loaded-by-node.js")
  });
  try {
    const environment = server.environments[WINDOW_ENVIRONMENT];
    assert.ok(environment !== undefined);
    const { moduleGraph } = environment;
    const isCompiled = (file: string) => Boolean(moduleGraph.urlToModuleMap.get(`/${file}`)?.transformResult);
    const deadline = Date.now() + LATE_MILLISECONDS;
    while (!isCompiled("leaf.ts") && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    await environment.waitForRequestsIdle();
    assert.deepEqual(Object.keys(FILES).filter(isCompiled), ["entry.ts", "part.ts", "leaf.ts"]);
    const reports = () => written.mock.calls.map(({ arguments: [text] }) => String(text)).filter(text => text.includes("broken.ts"));
    assert.deepEqual(reports(), []);
    await assert.rejects(environment.fetchModule("/broken.ts"));
    assert.equal(reports().length, 1, "the developer sees the error once the window asks");
  } finally {
    await server.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
