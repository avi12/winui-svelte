import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// A thread of an installed app, in the default thread format, served by a dev
// run: code the dev run serves resolves the projection beside the bundle, not
// the checkout's.

const PROJECTION = path.join("node_modules", "@microsoft", "dynwinrt");
const SOURCE = pathToFileURL(path.join(import.meta.dirname, "thread-module.ts")).href;

function copyIn(folder: string) {
  const root = path.join(folder, PROJECTION);
  mkdirSync(root, { recursive: true });
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: "@microsoft/dynwinrt",
    version: "1.0.0",
    main: "index.js"
  })
  );
  writeFileSync(path.join(root, "index.js"), `module.exports = { origin: ${JSON.stringify(folder)} };\n`);
}

test("a dev-served thread in the default format resolves the projection of the bundle", async () => {
  const base = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-thread-projection-")));
  try {
    const bundle = path.join(base, "bundle");
    const checkout = path.join(base, "checkout");
    copyIn(bundle);
    copyIn(checkout);
    writeFileSync(path.join(checkout, "asks.cjs"), "module.exports = require(\"@microsoft/dynwinrt\").origin;\n");
    const script = path.join(base, "run.mjs");
    writeFileSync(
      script, `import { loadThreadModule } from ${JSON.stringify(SOURCE)};
import { createRequire } from "node:module";
// The pipe does not exist, so loading never ends; the thread has pinned the projection before it asks
void loadThreadModule({ thread: "ui", folder: ${JSON.stringify(bundle)}, bundled: async () => ({}) }).catch(() => undefined);
await new Promise(resolve => setTimeout(resolve, 2000));
const required = createRequire(${JSON.stringify(path.join(checkout, "x.cjs"))})("./asks.cjs");
console.log(JSON.stringify({ required }));
process.exit(0);
`
    );
    const run = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 30_000,
      env: {
        ...process.env,
        WINUI_DEV_THREADS: JSON.stringify({ ui: path.join(checkout, "ui.ts") }),
        WINUI_DEV_MODULE_SERVER: "\\\\.\\pipe\\winui-no-such-pipe"
      }
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout.trim().split("\n").at(-1) ?? ""), { required: bundle });
  } finally {
    await removeFolder(base);
  }
});
