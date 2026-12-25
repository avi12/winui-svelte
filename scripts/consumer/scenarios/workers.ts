import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { type DevProcess, restartInPlace, startDev } from "./dev-run.ts";
import { helloFile, SCRIPT_OPENING, writeHello } from "./hello.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { setTimeout as sleep } from "node:timers/promises";

// For the watcher to see the files the app loaded
const SETTLE_MILLISECONDS = 2000;
const WORKER_FILE = "job.ts";
const WORKER_CONFIG = `import { defineConfig } from "winui-svelte/config";

export default defineConfig({ build: { entries: { job: "${WORKER_FILE}" } } });
`;
const WORKER_BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { spawnWorker } from "winui-svelte/dev/runtime";

export default defineBackground({
  main() {
    spawnWorker({ entry: "job", url: new URL("./job.js", import.meta.url) });
  }
});
`;
const WORKER = `import { label } from "./label.ts";

const TICK_MILLISECONDS = 100;
const started = Date.now();
setInterval(() => console.log("worker label", label(), "since", started), TICK_MILLISECONDS);
`;
const WORKER_LINE = /worker label \w+ since \d+/gu;

function expectOneStart(output: DevProcess) {
  const starts = new Set(output.matches(WORKER_LINE).map(line => line.split(" ").at(-1)));
  if (starts.size !== 1) {
    throw new Error(`the worker started ${starts.size} times`);
  }
}

/** 0.2.4 could not link such a worker to the dev server, so it kept the code it started with. */
export const workerSwap: Scenario = {
  name: "a worker the background starts takes a saved file in place, again after the module server restarted",
  // Under Bun a worker runs its bundle
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    const background = startDev({
      app,
      runtime,
      files: {
        "winui.config.ts": WORKER_CONFIG,
        [LABEL_FILE]: labelModule("one"),
        [WORKER_FILE]: WORKER,
        [BACKGROUND_FILE]: WORKER_BACKGROUND
      }
    });
    try {
      await background.shows(/worker label one/u);
      await sleep(SETTLE_MILLISECONDS);
      await restartInPlace({
        app,
        background,
        shown: /worker label two/u
      });
      await sleep(SETTLE_MILLISECONDS);
      app.write({
        file: LABEL_FILE,
        text: labelModule("three")
      });
      await background.shows(/worker label three/u);
      expectOneStart(background);
    } finally {
      background.stop();
    }
  }
};

const JOB_STARTER = `
  import { spawnWorker } from "winui-svelte/dev/runtime";

  spawnWorker({ entry: "job", url: new URL("./job.js", import.meta.url) });`;

/** In 0.2.4 the window's thread had no line to the dev server to hand its workers. */
export const windowWorkerSwap: Scenario = {
  name: "a worker a component of startDev's window starts takes a saved file in place",
  // Under Bun a worker runs its bundle
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    writeHello(app);
    app.edit({
      file: "App.svelte",
      from: SCRIPT_OPENING,
      to: `${SCRIPT_OPENING}${JOB_STARTER}`
    });
    for (const [file, text] of Object.entries({
      "winui.config.ts": WORKER_CONFIG,
      "vite.config.ts": helloFile("vite.config.ts"),
      "main.ts": helloFile("main.ts"),
      [LABEL_FILE]: labelModule("one"),
      [WORKER_FILE]: WORKER
    })) {
      app.write({
        file,
        text
      });
    }

    const window = app.start({
      runtime,
      file: "main.ts"
    });
    try {
      await window.shows(/worker label one/u);
      await sleep(SETTLE_MILLISECONDS);
      app.write({
        file: LABEL_FILE,
        text: labelModule("two")
      });
      await window.shows(/worker label two/u);
      expectOneStart(window);
    } finally {
      window.stop();
    }
  }
};
