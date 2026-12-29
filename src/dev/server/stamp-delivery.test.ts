import { startHostKernel } from "#src/dev/kernel/host-kernel.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import { createLineModuleRunner } from "#src/vite/dev/runner.js";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { MessageChannel } from "node:worker_threads";

// A save of a module made while the dev server is replaced (two saves of
// winui.config.ts) must reach the runner that evaluated it

const GENERATION = path.join(import.meta.dirname, "generation.ts");
const DEFINE_CONFIG = pathToFileURL(path.join(import.meta.dirname, "../../config/define-config.ts")).href;
const CONFIG_FILE = "winui.config.ts";
const MODULE_FILE = "part.ts";
const GAPS_MILLISECONDS = [0, 600, 3000];
const DEADLINE_MILLISECONDS = 20_000;
const POLL_MILLISECONDS = 50;
const SETTLE_MILLISECONDS = 1500;
const SLOW_HANDLING_MILLISECONDS = 1500;
const SLOW_GAP_MILLISECONDS = 200;
// A server that takes a while to handle a saved module, as a new generation does while it analyzes the module graph
const SLOW_CONFIG = `import { defineConfig } from "${DEFINE_CONFIG}";

export default defineConfig({
  vite: {
    plugins: [{
      name: "slow-handling",
      async hotUpdate({ file }) {
        if (file.endsWith("${MODULE_FILE}")) {
          await new Promise(resolve => setTimeout(resolve, ${SLOW_HANDLING_MILLISECONDS}));
        }
      }
    }]
  }
});
`;

function moduleText(version: number) {
  return `export const version = ${version};\n`;
}

function saveConfig(root: string) {
  appendFileSync(path.join(root, CONFIG_FILE), "\n");
}

async function oneRound({ gap, isSlow }: {
  readonly gap: number;
  readonly isSlow: boolean;
}) {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-stamp-")));
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
    name: "stamp-app",
    type: "module"
  })
  );
  writeFileSync(path.join(root, MODULE_FILE), moduleText(0));
  writeFileSync(path.join(root, CONFIG_FILE), isSlow ? SLOW_CONFIG : "export default {};\n");
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION
  });
  const channel = new MessageChannel();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  const line = {
    send(payload: unknown) {
      channel.port2.postMessage(payload);
    },
    listen(handler: (message: unknown) => void) {
      channel.port2.on("message", handler);
    }
  };
  const { runner } = createLineModuleRunner({ line });
  try {
    const loaded: unknown = await runner.import(`/${MODULE_FILE}`);
    await sleep(SETTLE_MILLISECONDS);

    if (isSlow) {
      // The save is still being handled when the server is replaced
      writeFileSync(path.join(root, MODULE_FILE), moduleText(1));
      await sleep(SLOW_GAP_MILLISECONDS);
      saveConfig(root);
      await sleep(SLOW_GAP_MILLISECONDS);
      saveConfig(root);
    } else {
      saveConfig(root);
      await sleep(gap);
      saveConfig(root);
      await sleep(gap);
      writeFileSync(path.join(root, MODULE_FILE), moduleText(1));
    }

    const isTold = () => typeof loaded === "object" && loaded !== null && "version" in loaded && loaded.version === 1;
    const deadline = Date.now() + DEADLINE_MILLISECONDS;
    while (!isTold() && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    return isTold();
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
}

for (const gap of GAPS_MILLISECONDS) {
  test(`a save of a module ${gap} ms after two config saves reaches the runner`, async () => {
    assert.equal(
      await oneRound({
      gap,
      isSlow: false
    }), true, "the save was lost"
    );
  });
}

test("a save still being handled when the server is replaced twice reaches the runner", async () => {
  assert.equal(
    await oneRound({
    gap: SLOW_GAP_MILLISECONDS,
    isSlow: true
  }), true, "the save was lost"
  );
});
