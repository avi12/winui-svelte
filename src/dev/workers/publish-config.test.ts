import { DEV_MODULE_SERVER_ENV, DEV_THREADS_ENV } from "#src/dev/attach/dev-variables.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { devRunFilePath } from "./dev-run-file.ts";
import { publishDevConfig } from "./publish-config.ts";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("the pipe for the children is not in the dev run file, and serves their UI thread but not the main one", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "publish-config-"));
  const appId = "publish-config-test";
  writeFileSync(path.join(root, "winui.config.ts"), `export default { manifest: { id: "${appId}" }, dev: { threads: { main: "main.ts", ui: "ui.ts" } } };\n`);
  const environment: NodeJS.ProcessEnv = {
    LOCALAPPDATA: root
  };
  const childModuleServer = modulePipeName();
  const { unpublish } = await publishDevConfig({
    root,
    environment,
    childModuleServer
  });
  try {
    assert.equal(environment[DEV_MODULE_SERVER_ENV], childModuleServer);
    assert.deepEqual(JSON.parse(environment[DEV_THREADS_ENV] ?? ""), {
      ui: path.join(root, "ui.ts")
    });
    const file = readFileSync(
      devRunFilePath({
        appId,
        environment
      }),
      "utf8"
    );
    assert.doesNotMatch(file, /winui-svelte-dev-/u);
    assert.match(file, /main\.ts/u);
  } finally {
    unpublish();
    await removeFolder(root);
  }
});
