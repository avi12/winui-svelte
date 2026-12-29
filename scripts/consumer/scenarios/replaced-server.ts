import { Runtime } from "#scripts/consumer/consumer-app.ts";
import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { startDev } from "./dev-run.ts";
import type { DevProcess } from "./dev-run.ts";
import { helloFile, writeHello } from "./hello.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { setTimeout as sleep } from "node:timers/promises";

// Two quick replacements of the dev server, as two saves of winui.config.ts
// make: a save after them must be applied at once, not after a limit

const KEEP_ALIVE_MILLISECONDS = 1000;
const SETTLE_MILLISECONDS = 2000;
const BETWEEN_SAVES_MILLISECONDS = 500;
const AFTER_REPLACEMENTS_MILLISECONDS = 12_000;
const ROUNDS = 2;
// The worker is busy while both replacements happen, so the changes of both servers reach it together, the first one's after its server is gone
const WORKER_BUSY_MILLISECONDS = 5000;
const SAVE_LIMIT_MILLISECONDS = 10_000;
const MILLISECONDS_PER_SECOND = 1000;
const WORKER_FILE = "job.ts";
const WINUI_CONFIG = `import { defineConfig } from "winui-svelte/config";

export default defineConfig({ build: { entries: { job: "${WORKER_FILE}" } } });
`;
const BUSY_FILE = "busy.flag";
const WORKER = `import { existsSync, unlinkSync } from "node:fs";

const POLL_MILLISECONDS = 50;
// Busy: the thread takes no message while the servers are replaced
setInterval(() => {
  if (existsSync("${BUSY_FILE}")) {
    unlinkSync("${BUSY_FILE}");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${WORKER_BUSY_MILLISECONDS});
  }
}, POLL_MILLISECONDS);
`;
const CONFIG_FILE = "winui.config.ts";

function background(round: number) {
  return `import { spawn } from "node:child_process";
import { defineBackground, definePart } from "winui-svelte/entrypoints";
import { spawnWorker } from "winui-svelte/dev/runtime";
import { label } from "../label.ts";

const KEEP_ALIVE_MILLISECONDS = ${KEEP_ALIVE_MILLISECONDS};

// The app's window runs in a process of its own, with a dev server of its own
const windowProcess = definePart({
  name: "windowProcess",
  start() {
    const child = spawn(process.execPath, ["main.ts"], { stdio: "inherit" });
    console.log("window process started");
    return child;
  },
  stop: child => child.kill()
});

const storage = definePart({
  name: "storage",
  start() {
    console.log("storage begins round${round}", label());
  }
});

export default defineBackground({
  parts: [windowProcess, storage],
  main() {
    console.log("main begins");
    spawnWorker({ entry: "job", url: new URL("./job.js", import.meta.url) });
    setInterval(() => undefined, KEEP_ALIVE_MILLISECONDS);
  }
});
`;
}

// Starts the app, waits until its window and its part run, and stops it once `run` ends
async function whileRunning({ app, runtime, run }: {
  readonly app: ConsumerApp;
  readonly runtime: Runtime;
  readonly run: (dev: DevProcess) => Promise<void>;
}) {
  writeHello(app);
  app.write({
    file: "vite.config.ts",
    text: helloFile("vite.config.ts")
  });
  app.write({
    file: "main.ts",
    text: helloFile("main.ts")
  });
  const dev = startDev({
    app,
    runtime,
    files: {
      [CONFIG_FILE]: WINUI_CONFIG,
      [WORKER_FILE]: WORKER,
      [LABEL_FILE]: labelModule("one"),
      [BACKGROUND_FILE]: background(0)
    }
  });
  try {
    await dev.shows(/storage begins round0/u);
    await dev.shows(/title /u);
    await sleep(SETTLE_MILLISECONDS);
    await run(dev);
  } finally {
    dev.stop();
  }
}

async function expectSaveApplied({ app, dev, round }: {
  readonly app: ConsumerApp;
  readonly dev: DevProcess;
  readonly round: number;
}) {
  const saved = performance.now();
  app.write({
    file: BACKGROUND_FILE,
    text: background(round)
  });
  await dev.shows(new RegExp(`storage begins round${round}`, "u"));
  const milliseconds = performance.now() - saved;
  if (milliseconds > SAVE_LIMIT_MILLISECONDS) {
    throw new Error(`round ${round}: the save was applied after ${(milliseconds / MILLISECONDS_PER_SECOND).toFixed(1)} s`);
  }
}

/** 0.3.0 held a save for about two minutes after two replacements of the server within a second. */
export const savesAfterReplacements: Scenario = {
  name: "a part saved after two quick replacements of the dev server is applied at once",
  // Under Bun a background runs its bundle, which a save does not reach
  runtimes: [Runtime.NODE],
  run: ({ app, runtime }) => whileRunning({
    app,
    runtime,
    async run(dev) {
      for (let round = 1; round <= ROUNDS; round++) {
        app.write({
          file: BUSY_FILE,
          text: "busy"
        });
        await sleep(BETWEEN_SAVES_MILLISECONDS);
        const replaced = dev.matches(/the dev server is replaced/gu).length;
        for (const copy of [1, 2]) {
          app.write({
            file: CONFIG_FILE,
            text: `${WINUI_CONFIG}${"\n".repeat(round * 2 + copy)}`
          });
          await sleep(BETWEEN_SAVES_MILLISECONDS);
        }

        await sleep(AFTER_REPLACEMENTS_MILLISECONDS);
        const isReplaced = dev.matches(/the dev server is replaced/gu).length > replaced;
        if (!isReplaced) {
          throw new Error(`round ${round}: the server was not replaced:\n${dev.matches(/^.*$/gmu).slice(-30).join("\n")}`);
        }

        await expectSaveApplied({
          app,
          dev,
          round
        });
      }
    }
  })
};

const FIRST_GAP_MILLISECONDS = 1500;
const SECOND_GAP_MILLISECONDS = 2000;
const SPACED_ROUNDS = 3;

/** A save that lands while the second of two replacements waits for the threads (PC Wellbeing's timing: 1.5 s, then 2 s) was held until the next change of the config. */
export const savesBetweenSpacedReplacements: Scenario = {
  name: "a part saved while the second replacement of the dev server waits is applied at once",
  runtimes: [Runtime.NODE],
  run: ({ app, runtime }) => whileRunning({
    app,
    runtime,
    async run(dev) {
      for (let round = 1; round <= SPACED_ROUNDS; round++) {
        app.write({
          file: CONFIG_FILE,
          text: `${WINUI_CONFIG}${"\n".repeat(round * 2 + 1)}`
        });
        await sleep(FIRST_GAP_MILLISECONDS);
        app.write({
          file: CONFIG_FILE,
          text: `${WINUI_CONFIG}${"\n".repeat(round * 2 + 2)}`
        });
        await sleep(SECOND_GAP_MILLISECONDS);
        await expectSaveApplied({
          app,
          dev,
          round
        });
        await sleep(SETTLE_MILLISECONDS);
      }
    }
  })
};

const BULK_FILES = 3000;
const BULK_FOLDER = "bulk";
const RANDOM_ROUNDS = 15;
const RANDOM_CONFIG_SAVES = 3;
const MIN_GAP_MILLISECONDS = 300;
const GAP_SPREAD_MILLISECONDS = 3200;
const SEED = 11;
const LCG_MULTIPLIER = 1_103_515_245;
const LCG_INCREMENT = 12_345;
const LCG_MODULUS = 2 ** 31;

// The same gaps on every run, so a failure can be run again
function gaps() {
  let state = SEED;
  return () => {
    state = (state * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
    return MIN_GAP_MILLISECONDS + state % GAP_SPREAD_MILLISECONDS;
  };
}

/** The watcher of each new server is blind while it scans a big folder, and its `ready` says nothing of it: a save after any number of replacements was lost. */
export const savesAfterRandomReplacements: Scenario = {
  name: "a part saved after config saves at random gaps, in a big app folder, is applied",
  runtimes: [Runtime.NODE],
  run: ({ app, runtime }) => whileRunning({
    app,
    runtime,
    async run(dev) {
      for (let i = 0; i < BULK_FILES; i++) {
        app.write({
          file: `${BULK_FOLDER}/file-${i}.txt`,
          text: `${i}\n`
        });
      }

      const nextGap = gaps();
      for (let round = 1; round <= RANDOM_ROUNDS; round++) {
        for (let save = 1; save <= RANDOM_CONFIG_SAVES; save++) {
          app.write({
            file: CONFIG_FILE,
            text: `${WINUI_CONFIG}${"\n".repeat(round * RANDOM_CONFIG_SAVES + save)}`
          });
          await sleep(nextGap());
        }

        await expectSaveApplied({
          app,
          dev,
          round
        });
      }
    }
  })
};
