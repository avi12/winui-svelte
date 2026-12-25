import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// `winui dev` on a background entrypoint of the built package. From source the
// package's modules are not rewritten for the hot swap, so what a rebuild of
// the package does to a running app shows only here.

// For the watcher to see the files the app loaded
const SETTLE_MILLISECONDS = 2000;
const STARTED = /main started \d+/gu;

const PRINTING_BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { isDevRun } from "winui-svelte/dev/runtime";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

export default defineBackground({
  main({ args }) {
    const started = Date.now();
    console.log("main started", started, "arguments", JSON.stringify(args));
    setInterval(() => console.log("label", label(), "in a dev run", isDevRun(), "since", started), TICK_MILLISECONDS);
  }
});
`;
// A module of the package that the background loads through its runner, and what `isDevRun` returns there
const PACKAGE_MODULE = path.join("dist", "dev", "workers", "dev-entries.js");
const IS_DEV_RUN_RESULT = "return environment[DEV_ENTRIES_ENV] !== undefined;";

/** The help of the command, and an app that takes a `-h` of its own. */
export const helpAsked: Scenario = {
  name: "winui dev -h in the background's folder prints the help and starts nothing, and winui dev -- -h hands -h to the app",
  async run({ app, runtime }) {
    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    app.write({
      file: BACKGROUND_FILE,
      text: PRINTING_BACKGROUND
    });
    const help = app.start({
      runtime,
      command: ["dev", "-h"]
    });
    try {
      await help.shows(/usage: winui dev/u);
      const text = await help.ends();
      if (text.includes("main started")) {
        throw new Error(`winui dev -h started the app:\n${text}`);
      }
    } finally {
      help.stop();
    }

    const background = app.start({
      runtime,
      command: ["dev", "--", "-h"]
    });
    try {
      await background.shows(/main started \d+ arguments \["-h"\]/u);
    } finally {
      background.stop();
    }
  }
};

/** 0.2.4 ran the app's `main` again in the same process at each rebuild. */
export const mainOnce: Scenario = {
  name: "a background whose main returned runs it once over two rebuilds of the package",
  // Under Bun a background runs its bundle, which a rebuild does not reach
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    app.write({
      file: BACKGROUND_FILE,
      text: PRINTING_BACKGROUND
    });
    const linked = await app.linkPackage();
    const file = path.join(linked.folder, PACKAGE_MODULE);
    const packageModule = app.read(file);
    const background = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await background.shows(/label one in a dev run true/u);
      for (const rebuild of ["first", "second"]) {
        await sleep(SETTLE_MILLISECONDS);
        app.write({
          file,
          text: packageModule.replace(IS_DEV_RUN_RESULT, () => `return "${rebuild}";`)
        });
        await background.shows(new RegExp(`label one in a dev run ${rebuild}`, "u"));
      }

      await sleep(SETTLE_MILLISECONDS);
      const starts = background.matches(STARTED);
      if (starts.length !== 1) {
        throw new Error(`main ran ${starts.length} times: ${starts.join(", ")}`);
      }
    } finally {
      background.stop();
      app.write({
        file,
        text: packageModule
      });
      await linked.restore();
    }
  }
};
