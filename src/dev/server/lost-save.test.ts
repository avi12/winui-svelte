import { startHostKernel } from "#src/dev/kernel/host-kernel.js";
import { ClientKind } from "#src/dev/kernel/protocol.js";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { MessageChannel } from "node:worker_threads";

// A write made while the new server generation's watcher is still scanning:
// the watcher says nothing of it, and the generation must find it by comparing

const GENERATION = path.join(import.meta.dirname, "generation.ts");
const DEFINE_CONFIG = pathToFileURL(path.join(import.meta.dirname, "../../config/define-config.ts")).href;
const HOLD_SUFFIX = ".hold";
const POLL_MILLISECONDS = 25;
const TOLD_LIMIT_MILLISECONDS = 5000;
// While the hold file exists, the generation's watcher is a scan that has not finished: no event, and no `ready`
// The hold file lies beside the app, where its removal is no event of the watcher
function slowWatcherConfig(holdFile: string) {
  return `import { existsSync } from "node:fs";
import { defineConfig } from "${DEFINE_CONFIG}";

const POLL_MILLISECONDS = ${POLL_MILLISECONDS};

export default defineConfig({
  vite: {
    plugins: [{
      name: "slow-watcher",
      configureServer({ watcher }) {
        const holdFile = ${JSON.stringify(holdFile)};
        if (!existsSync(holdFile)) {
          return;
        }

        const emit = watcher.emit.bind(watcher);
        let isHeld = true;
        watcher.emit = (event, ...rest) => (isHeld && event !== "error" ? false : emit(event, ...rest));
        const timer = setInterval(() => {
          if (!existsSync(holdFile)) {
            clearInterval(timer);
            isHeld = false;
            emit("ready");
          }
        }, POLL_MILLISECONDS);
        timer.unref();
      }
    }]
  }
});
`;
}

test("a write made before the new generation's watcher is ready is told of once it is", async () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-lost-")));
  const manifest = {
    name: "lost-app",
    type: "module"
  };
  writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
  const holdFile = `${root}${HOLD_SUFFIX}`;
  writeFileSync(path.join(root, "winui.config.ts"), slowWatcherConfig(holdFile));
  const kernel = await startHostKernel({
    root,
    generationFile: GENERATION
  });
  const channel = new MessageChannel();
  kernel.addClient({
    port: channel.port1,
    environment: ClientKind.WINDOW
  });
  let isSaved = false;
  kernel.onSaved(() => {
    isSaved = true;
  });
  try {
    writeFileSync(holdFile, "");
    await kernel.requestServer("a second generation");
    isSaved = false;
    appendFileSync(path.join(root, "winui.config.ts"), "\n");
    await sleep(POLL_MILLISECONDS * 4);
    assert.equal(isSaved, false, "the held watcher says nothing");
    unlinkSync(holdFile);
    const deadline = Date.now() + TOLD_LIMIT_MILLISECONDS;
    while (!isSaved && Date.now() < deadline) {
      await sleep(POLL_MILLISECONDS);
    }

    assert.equal(isSaved, true, "the write was told of");
  } finally {
    await kernel.close();
    channel.port2.close();
    rmSync(root, {
      recursive: true,
      force: true
    });
    rmSync(holdFile, { force: true });
  }
});
