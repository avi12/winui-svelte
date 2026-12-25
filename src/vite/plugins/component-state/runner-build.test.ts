import { keptStateSettings } from "#src/vite/plugins/component-state/plugin.js";
import { RUNNER_BUILD_ENVIRONMENT } from "#src/vite/plugins/component-state/runner-build.js";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

// The serve run of a runner format build compiles what an installed app ships.

const root = mkdtempSync(path.join(tmpdir(), "winui-svelte-runner-build-"));
const file = path.join(root, "App.svelte");
after(() => rmSync(root, {
  recursive: true,
  force: true
}));

async function decisions(isBuildingRunner: boolean) {
  const previous = process.env[RUNNER_BUILD_ENVIRONMENT];
  if (isBuildingRunner) {
    process.env[RUNNER_BUILD_ENVIRONMENT] = "1";
  } else {
    delete process.env[RUNNER_BUILD_ENVIRONMENT];
  }

  try {
    const settings = keptStateSettings();
    settings.configure({
      command: "serve",
      isProduction: false,
      root
    });
    return {
      isKept: await settings.isKeptIn(file),
      swapModule: await settings.swapModule()
    };
  } finally {
    if (previous === undefined) {
      delete process.env[RUNNER_BUILD_ENVIRONMENT];
    } else {
      process.env[RUNNER_BUILD_ENVIRONMENT] = previous;
    }
  }
}

test("a dev run keeps component state", async () => {
  const { isKept, swapModule } = await decisions(false);
  assert.equal(isKept, true);
  assert.ok(swapModule !== undefined);
});

test("the serve run of a runner format build keeps none, so no state keeper, site list or patched runtime ships", async () => {
  assert.deepEqual(await decisions(true), {
    isKept: false,
    swapModule: undefined
  });
});
