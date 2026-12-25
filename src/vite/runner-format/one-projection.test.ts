import { isBun } from "#src/runtime/runtime-engine.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// Two real copies of a projection (not hard links of one file): a file of
// either folder, asking by `require` or by `import`, gets the first.

const PROJECTION = path.join("node_modules", "@microsoft", "dynwinrt");
const SOURCE = pathToFileURL(path.join(import.meta.dirname, "one-projection.ts")).href;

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

test("a require and an import of the projection, from either folder, load the first copy", async () => {
  const base = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-projection-")));
  try {
    const first = path.join(base, "first");
    const second = path.join(base, "second");
    copyIn(first);
    copyIn(second);
    writeFileSync(path.join(second, "asks.cjs"), "module.exports = require(\"@microsoft/dynwinrt\").origin;\n");
    writeFileSync(path.join(second, "asks.mjs"), "import projection from \"@microsoft/dynwinrt\";\nexport const origin = projection.origin;\n");
    const script = path.join(base, "run.mjs");
    writeFileSync(
      script, `import { keepShippedProjection } from ${JSON.stringify(SOURCE)};
import { createRequire } from "node:module";
import path from "node:path";
keepShippedProjection(${JSON.stringify(first)});
const required = createRequire(${JSON.stringify(path.join(second, "x.cjs"))})("./asks.cjs");
const imported = (await import(${JSON.stringify(pathToFileURL(path.join(second, "asks.mjs")).href)})).origin;
console.log(JSON.stringify({ required, imported }));
`
    );
    const run = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      windowsHide: true
    });
    assert.equal(run.status, 0, run.stderr);
    const answer: unknown = JSON.parse(run.stdout.trim());
    // Bun's `Module._resolveFilename` is called by `require` only: an `import` there still loads the copy beside the importer
    const expected = isBun() ? { required: first } : {
      required: first,
      imported: first
    };
    assert.deepEqual(Object.fromEntries(Object.entries(Object(answer)).filter(([key]) => key in expected)), expected);
  } finally {
    await removeFolder(base);
  }
});
