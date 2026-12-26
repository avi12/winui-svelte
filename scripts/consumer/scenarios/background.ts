import { Runtime } from "#scripts/consumer/consumer-app.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import { startDev } from "./dev-run.ts";
import { writeHello } from "./hello.ts";
import type { Scenario } from "./scenario.ts";
import { BUILD_STAMP } from "#src/vite/dev/live/package-build.js";
import { removeFolder } from "#test/support/remove-folder.ts";
import { rmSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// `winui dev` on a background entrypoint of the built package. From source the
// package's modules are not rewritten for the hot swap, so what a rebuild of
// the package does to a running app shows only here.

const CONFIG_FILE = "winui.config.ts";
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
    // A checkout's build removes its stamp, writes dist/ and puts the stamp back; without one the linked
    // copy is an installed package, whose files are taken only once they match its build manifest
    const stamp = path.join(linked.folder, BUILD_STAMP);
    app.write({
      file: stamp,
      text: ""
    });
    const background = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await background.shows(/label one in a dev run true/u);
      for (const rebuild of ["first", "second"]) {
        await sleep(SETTLE_MILLISECONDS);
        rmSync(stamp);
        app.write({
          file,
          text: packageModule.replace(IS_DEV_RUN_RESULT, () => `return "${rebuild}";`)
        });
        app.write({
          file: stamp,
          text: ""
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
      await removeFolder(path.dirname(stamp));
      await linked.restore();
    }
  }
};

const THREAD_FILES = {
  [CONFIG_FILE]: `import { defineConfig } from "winui-svelte/config";

export default defineConfig({
  build: { entries: { host: "host.ts", ui: "ui.ts" } },
  dev: { threads: { ui: "ui-thread.ts" } }
});
`,
  [BACKGROUND_FILE]: `import { defineBackground } from "winui-svelte/entrypoints";
import { spawnEntryProcess } from "winui-svelte/dev/runtime";

export default defineBackground({
  main() {
    spawnEntryProcess({ entry: "host", url: new URL("./host.js", import.meta.url), stdio: "inherit" });
  }
});
`,
  "host.ts": `import { initWindowsAppSdk } from "winui-svelte/bootstrap";
import { spawnWorker } from "winui-svelte/dev/runtime";

initWindowsAppSdk();
spawnWorker({ entry: "ui", url: new URL("./ui.js", import.meta.url) });
`,
  "ui.ts": `import { loadThreadModule } from "winui-svelte/dev/runtime";
import { runOnUiThread } from "winui-svelte/thread";

await runOnUiThread(async () => {
  const thread = await loadThreadModule({
    thread: "ui",
    bundled: () => import("./ui-thread.ts")
  });
  await thread.open();
});
`,
  "ui-thread.ts": `import { createWindow, runWindow } from "winui-svelte/window";
import component from "./App.svelte";

export function open() {
  return runWindow({
    onStart() {
      createWindow({ component, title: "Consumer", isBackground: true });
    }
  });
}
`
};

/** 0.2.4 had Node load such a thread, which knows no `.svelte` file. */
export const threadModule: Scenario = {
  name: "a window process of the background that uses loadThreadModule opens its window, which follows a save",
  // Under Bun the entries run their bundles, which this app has not built
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    writeHello(app);
    const background = startDev({
      app,
      runtime,
      files: THREAD_FILES
    });
    try {
      await background.shows(/title 24 Hello from WinUI .* latest no-te true/u);
      await sleep(SETTLE_MILLISECONDS);
      app.edit({
        file: "App.svelte",
        from: "Hello from WinUI",
        to: "Hello again"
      });
      await background.shows(/title 24 Hello again/u);
    } finally {
      background.stop();
    }
  }
};
