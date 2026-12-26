import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { BUILD_STAMP } from "#src/vite/dev/live/package-build.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import { rmSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// The dev server runs in a thread of its own that a changed server file of the package replaces while the app runs:
// from source the package's modules are not the built ones, so this shows only here.

const SETTLE_MILLISECONDS = 2000;
const STARTED = /main started \d+/gu;
const SERVER_MODULE = path.join("dist", "vite", "dev", "module-environment.js");
const ANCHOR = "this.isNative = isNative;";
const PROBE = "winui-server-generation-probe";

const BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

export default defineBackground({
  main() {
    const started = Date.now();
    console.log("main started", started, "pid", process.pid);
    setInterval(() => console.log("label", label(), "since", started, "pid", process.pid), TICK_MILLISECONDS);
  }
});
`;

/** The server's own code is taken by a new server generation, with the app's process and start kept. */
export const serverFileTakenLive: Scenario = {
  name: "a rebuilt server file of the package takes effect in a running dev run with the same process and start",
  // Under Bun a background runs its bundle, which a rebuild does not reach
  runtimes: [Runtime.NODE],
  async run({ app }) {
    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    app.write({
      file: BACKGROUND_FILE,
      text: BACKGROUND
    });
    const linked = await app.linkPackage();
    const file = path.join(linked.folder, SERVER_MODULE);
    const original = app.read(file);
    const stamp = path.join(linked.folder, BUILD_STAMP);
    app.write({
      file: stamp,
      text: ""
    });
    const background = app.start({
      runtime: Runtime.NODE,
      command: ["dev"]
    });
    try {
      await background.shows(/label one since \d+ pid \d+/u);
      await sleep(SETTLE_MILLISECONDS);
      rmSync(stamp);
      app.write({
        file,
        text: original.replace(ANCHOR, () => `${ANCHOR}\n    process.stderr.write("${PROBE}\\n");`)
      });
      app.write({
        file: stamp,
        text: ""
      });
      await background.shows(new RegExp(PROBE, "u"));
      app.write({
        file: LABEL_FILE,
        text: labelModule("two")
      });
      await background.shows(/label two since \d+ pid \d+/u);
      const starts = background.matches(STARTED);
      const pids = new Set(background.matches(/pid \d+/gu));
      if (starts.length !== 1 || pids.size !== 1) {
        throw new Error(`the app restarted: ${starts.length} starts, pids ${[...pids].join(", ")}`);
      }
    } finally {
      background.stop();
      app.write({
        file,
        text: original
      });
      await removeFolder(path.dirname(stamp));
      await linked.restore();
    }
  }
};
