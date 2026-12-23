import type { ConsumerApp } from "./consumer-app.ts";
import { Runtime } from "./consumer-app.ts";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * What a user does with the installed package, each from the first command to
 * a window that shows the right thing. A bug that reached a published version
 * gets its scenario, or a step in one, here.
 */
export interface Scenario {
  readonly name: string;
  readonly run: (options: {
    readonly app: ConsumerApp;
    readonly runtime: Runtime;
  }) => Promise<void>;
}

const HELLO_FOLDER = path.join(import.meta.dirname, "..", "..", "examples", "hello");
const TITLE_OPENING = "<TextBlock class=\"title\">";
const SCRIPT_OPENING = "<script lang=\"ts\">";
// What the title's control really holds, read back from WinUI
const PROBE = `
  import { elementRef } from "winui-svelte";

  const PROBE_MILLISECONDS = 100;
  const title = elementRef();
  const token = Math.random();

  $effect(() => {
    const timer = setInterval(() => console.log("title", title.current?.fontSize, title.current?.text, token), PROBE_MILLISECONDS);
    return () => clearInterval(timer);
  });`;

function helloFile(file: string) {
  return readFileSync(path.join(HELLO_FOLDER, file), "utf8");
}

// The guide's App.svelte, which the documentation tests keep equal to the example, and the probe
function writeHello(app: ConsumerApp) {
  app.write({
    file: "App.svelte",
    text: helloFile("App.svelte")
  });
  app.edit({
    file: "App.svelte",
    from: SCRIPT_OPENING,
    to: `${SCRIPT_OPENING}${PROBE}`
  });
  app.edit({
    file: "App.svelte",
    from: TITLE_OPENING,
    to: "<TextBlock class=\"title\" {@attach title.attach}>"
  });
}

const gettingStarted: Scenario = {
  name: "the getting started guide: a window under the dev server follows a saved style and text",
  async run({ app, runtime }) {
    writeHello(app);
    for (const file of ["vite.config.ts", "main.ts"]) {
      app.write({
        file,
        text: helloFile(file)
      });
    }

    const window = app.start({
      runtime,
      file: "main.ts"
    });
    try {
      await window.shows(/title 24 Hello from WinUI/u);
      app.edit({
        file: "App.svelte",
        from: "font-size: 24px",
        to: "font-size: 30px"
      });
      await window.shows(/title 30 Hello from WinUI/u);
      app.edit({
        file: "App.svelte",
        from: "Hello from WinUI",
        to: "Hello again"
      });
      await window.shows(/title 30 Hello again/u);
    } finally {
      window.stop();
    }
  }
};

const WINDOW_THREAD = `import { runOnUiThread } from "winui-svelte/thread";

await runOnUiThread(async () => {
  const { createWindow, runWindow } = await import("winui-svelte/window");
  const { default: component } = await import("./App.svelte");
  await runWindow({
    onStart() {
      createWindow({ component, title: "Consumer", isBackground: true });
    }
  });
});
`;
const WINDOW_HOST = `import path from "node:path";
import { Worker } from "node:worker_threads";
import { initWindowsAppSdk } from "winui-svelte/bootstrap";

initWindowsAppSdk();
new Worker(path.join(import.meta.dirname, "window.js"));
`;
const BUILD_SCRIPT = `import path from "node:path";
import { buildApp } from "winui-svelte/vite";

await buildApp({
  root: import.meta.dirname,
  entries: {
    main: path.join(import.meta.dirname, "main.ts"),
    window: path.join(import.meta.dirname, "window.ts")
  },
  outDirectory: path.join(import.meta.dirname, "dist-app")
});
`;

const productionBuild: Scenario = {
  name: "buildApp: the built window shows the same component",
  async run({ app, runtime }) {
    writeHello(app);
    app.write({
      file: "window.ts",
      text: WINDOW_THREAD
    });
    app.write({
      file: "main.ts",
      text: WINDOW_HOST
    });
    app.write({
      file: "build.ts",
      text: BUILD_SCRIPT
    });
    app.run({
      runtime,
      file: "build.ts"
    });
    const window = app.start({
      runtime,
      file: path.join("dist-app", "main.js")
    });
    try {
      await window.shows(/title 24 Hello from WinUI/u);
    } finally {
      window.stop();
    }
  }
};

const LABEL_FILE = "label.ts";
const BACKGROUND_FILE = path.join("entrypoints", "background.ts");
const BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

export default defineBackground({
  main() {
    setInterval(() => console.log("label", label()), TICK_MILLISECONDS);
  }
});
`;

function labelModule(label: string) {
  return `export function label() {\n  return "${label}";\n}\n`;
}

const scaffoldedApp: Scenario = {
  name: "winui init, dev and build: the scaffolded app runs, follows a save, and again after package.json changed",
  async run({ app, runtime }) {
    app.run({
      runtime,
      command: ["init"]
    });
    const template = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await template.shows(/started/u);
    } finally {
      template.stop();
    }

    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    app.write({
      file: BACKGROUND_FILE,
      text: BACKGROUND
    });
    const background = app.start({
      runtime,
      command: ["dev"]
    });
    try {
      await background.shows(/label one/u);

      // Under Bun a background runs its bundle and takes a change when it starts again
      if (runtime === Runtime.NODE) {
        app.write({
          file: LABEL_FILE,
          text: labelModule("two")
        });
        await background.shows(/label two/u);
        app.edit({
          file: "package.json",
          from: "\"private\":true",
          to: "\"private\":true,\"version\":\"1.0.1\""
        });
        await background.shows(/restarts in place/u);
        app.write({
          file: LABEL_FILE,
          text: labelModule("three")
        });
        await background.shows(/label three/u);
      }
    } finally {
      background.stop();
    }

    app.run({
      runtime,
      command: ["build"]
    });
    const built = app.start({
      runtime,
      file: path.join("dist-app", "main.js")
    });
    try {
      await built.shows(runtime === Runtime.NODE ? /label three/u : /label one/u);
    } finally {
      built.stop();
    }
  }
};

/** Every scenario, in the order they run. */
export const SCENARIOS: readonly Scenario[] = [gettingStarted, productionBuild, scaffoldedApp];
