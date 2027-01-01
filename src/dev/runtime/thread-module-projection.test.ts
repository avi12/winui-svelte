import { startDev } from "#src/dev/start-dev.js";
import { devRunFilePath } from "#src/dev/workers/dev-run-file.js";
import { buildApp } from "#src/vite/build.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

// An app built in the default thread format, started while a dev run serves
// its source from a checkout with a copy of the projection of its own. The
// thread loads the bundle's: the Windows App SDK is started in the addon of one
// copy, by another thread, and every other copy says it is not initialized.
// What the dev run serves asks for the projection by an import, and through a
// CommonJS file as the bindings are.

const APP_ID = "projection-demo";
const REPOSITORY = path.join(import.meta.dirname, "..", "..", "..");
const RUNTIME = path.join(import.meta.dirname, "index.ts").replaceAll("\\", "/");
const LINKS = ["winui-svelte", "svelte"];
const DEADLINE_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;

const ENTRY = `import { loadThreadModule } from ${JSON.stringify(RUNTIME)};
const thread = await loadThreadModule({ thread: "ui", bundled: async () => undefined });
const names = thread?.projections.map(projection => projection.name);
process.stdout.write(JSON.stringify({ names, isOne: new Set(thread?.projections).size === 1 }), () => process.exit(0));
`;
const FILES = {
  "package.json": `{ "name": "${APP_ID}", "type": "module" }\n`,
  "winui.config.ts": "export default { dev: { threads: { ui: \"threads/ui.ts\" } } };\n",
  "host.ts": ENTRY,
  "threads/ui.ts": "import { DynWinRtValue } from \"@microsoft/dynwinrt\";\nimport { required } from \"fixture-binding\";\nexport const projections = [DynWinRtValue, required];\n",
  "node_modules/fixture-binding/package.json": "{ \"name\": \"fixture-binding\", \"version\": \"1.0.0\", \"main\": \"index.cjs\" }\n",
  "node_modules/fixture-binding/index.cjs": "exports.required = require(\"@microsoft/dynwinrt\").DynWinRtValue;\n",
  // The checkout's copy, laid out as the package is: a file for each subpath over the one that loads the addon
  "node_modules/@microsoft/dynwinrt/package.json": "{ \"name\": \"@microsoft/dynwinrt\", \"version\": \"1.0.0\", \"main\": \"dist/winrt.js\" }\n",
  "node_modules/@microsoft/dynwinrt/dist/winrt.js": "exports.DynWinRtValue = require(\"./index.js\").DynWinRtValue;\n",
  "node_modules/@microsoft/dynwinrt/dist/index.js": "exports.DynWinRtValue = class CheckoutValue {};\n"
};

function appFolder() {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-thread-projection-")));
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }

  for (const name of LINKS) {
    const target = name === "winui-svelte" ? REPOSITORY : realpathSync.native(path.join(REPOSITORY, "node_modules", name));
    symlinkSync(target, path.join(root, "node_modules", name), "junction");
  }

  return root;
}

test("code a dev run serves to an app built in the default format gets the projection of the bundle", async () => {
  const root = appFolder();
  const saved = process.env["LOCALAPPDATA"];
  process.env["LOCALAPPDATA"] = path.join(root, "local");
  const stop = new AbortController();
  let run: Promise<number> | undefined;
  try {
    const outDirectory = path.join(root, "out");
    const host = path.join(root, "host.ts");
    await buildApp({
      root,
      outDirectory,
      appId: APP_ID,
      // An entry in a folder of its own finds the projection above it
      entries: {
        host,
        "threads/host": host
      }
    });
    run = startDev({
      root,
      attach: true,
      signal: stop.signal
    });
    const runFile = devRunFilePath({ appId: APP_ID });
    const deadline = Date.now() + DEADLINE_MILLISECONDS;
    while (!existsSync(runFile) && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    for (const entry of ["host.js", "threads/host.js"]) {
      const { stdout } = await promisify(execFile)(process.execPath, [path.join(outDirectory, entry)], {
        windowsHide: true,
        timeout: DEADLINE_MILLISECONDS
      });
      assert.deepEqual(JSON.parse(stdout), {
        names: [DynWinRtValue.name, DynWinRtValue.name],
        isOne: true
      }, entry);
    }
  } finally {
    stop.abort();
    await run;

    if (saved === undefined) {
      delete process.env["LOCALAPPDATA"];
    } else {
      process.env["LOCALAPPDATA"] = saved;
    }

    for (const name of LINKS) {
      unlinkSync(path.join(root, "node_modules", name));
    }

    await removeFolder(root);
  }
});
