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
const NOTE_FILE = "note.txt";
// What the title's control really holds, read back from WinUI, and the syntax and built-ins no engine and no compiler
// takes by itself: a text import, `using` in a component and what `installBuiltIns` adds
const PROBE = `
  import note from "./${NOTE_FILE}" with { type: "text" };
  import { elementRef } from "winui-svelte";
  import { installBuiltIns } from "winui-svelte/ecmascript";
  import { SettingsCard } from "winui-svelte/settings";

  installBuiltIns();
  const PROBE_MILLISECONDS = 100;
  const title = elementRef();
  const token = Math.random();
  let closed = 0;

  function latest() {
    using file = { note, [Symbol.dispose]: () => { closed += 1; } };
    return [...file.note].values().chunks(2).map(pair => pair.join("")).join("-");
  }

  $effect(() => {
    const timer = setInterval(() => console.log("title", title.current?.fontSize, title.current?.text, token, "latest", latest(), closed > 0), PROBE_MILLISECONDS);
    return () => clearInterval(timer);
  });`;

function helloFile(file: string) {
  return readFileSync(path.join(HELLO_FOLDER, file), "utf8");
}

// The guide's App.svelte, which the documentation tests keep equal to the example, and the probe
function writeHello(app: ConsumerApp) {
  app.write({
    file: NOTE_FILE,
    text: "note"
  });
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
    // A component of the package with a <style> of its own beside it
    to: "<SettingsCard header=\"Card\" />\n  <TextBlock class=\"title\" {@attach title.attach}>"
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
      await window.shows(/title 24 Hello from WinUI .* latest no-te true/u);
      app.write({
        file: NOTE_FILE,
        text: "saved"
      });
      await window.shows(/ latest sa-ve-d true/u);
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

// Builds the guide's app around the given window thread, and waits for what its window shows
async function showsWhenBuilt({ app, runtime, files }: {
  readonly app: ConsumerApp;
  readonly runtime: Runtime;
  readonly files: Readonly<Record<string, string>>;
}) {
  writeHello(app);
  for (const [file, text] of Object.entries({
    "main.ts": WINDOW_HOST,
    ...files
  })) {
    app.write({
      file,
      text
    });
  }

  app.run({
    runtime,
    file: "build.ts"
  });
  const window = app.start({
    runtime,
    file: path.join("dist-app", "main.js")
  });
  try {
    await window.shows(/title 24 Hello from WinUI .* latest no-te true/u);
  } finally {
    window.stop();
  }
}

const productionBuild: Scenario = {
  name: "buildApp: the built window shows the same component",
  run: options => showsWhenBuilt({
    ...options,
    files: {
      "window.ts": WINDOW_THREAD,
      "build.ts": BUILD_SCRIPT
    }
  })
};

const SWAPPABLE_WINDOW_THREAD = `import { loadThreadModule } from "winui-svelte/dev/runtime";
import { runOnUiThread } from "winui-svelte/thread";

await runOnUiThread(async () => {
  const thread = await loadThreadModule({
    thread: "ui",
    bundled: () => import("./ui-thread.ts")
  });
  await thread.open();
});
`;
const UI_THREAD = `import { createWindow, runWindow } from "winui-svelte/window";
import component from "./App.svelte";

export function open() {
  return runWindow({
    onStart() {
      createWindow({ component, title: "Consumer", isBackground: true });
    }
  });
}
`;
const BUILD_ROOT_LINE = "  root: import.meta.dirname,\n";

const swappableBuild: Scenario = {
  name: "buildApp with threadFormat \"runner\": the window made of the dev server's modules shows the same component",
  run: options => showsWhenBuilt({
    ...options,
    files: {
      "window.ts": SWAPPABLE_WINDOW_THREAD,
      "ui-thread.ts": UI_THREAD,
      "build.ts": BUILD_SCRIPT.replace(BUILD_ROOT_LINE, line => `${line}  threadFormat: "runner",\n  threads: { ui: "ui-thread.ts" },\n`)
    }
  })
};

// What runs in a build, an editor or the host's own process, never in a window
const TOOLING_EXPORT = /^\.\/(?:compile|config|css\/sheet-module|css\/vite|dev|dotnet|preprocess|runner|stylelint|testing|vite)(?:\/|$)/u;
const SCRIPT_EXPORT = /^\.(?:\/[^.*]+)?$/u;
const EVERYTHING_FILE = "everything.ts";
const SERVE_SCRIPT = `import { startModuleServer, WINDOW_ENVIRONMENT } from "winui-svelte/vite";

const server = await startModuleServer({ root: import.meta.dirname });
const environment = server.environments[WINDOW_ENVIRONMENT];
const importers = new Map([["/${EVERYTHING_FILE}", undefined]]);
for (const [url, importer] of importers) {
  try {
    const fetched = await environment.fetchModule(url, importer);
    const compiled = "id" in fetched ? environment.moduleGraph.getModuleById(fetched.id).transformResult : null;
    for (const imported of [...compiled?.deps ?? [], ...compiled?.dynamicDeps ?? []]) {
      if (!importers.has(imported)) {
        importers.set(imported, fetched.id);
      }
    }
  } catch {
    process.exitCode = 1;
  }
}

console.log("served", importers.size);
await server.close();
process.exit();
`;

const everyModule: Scenario = {
  name: "the dev server serves every module a window can import from the package",
  async run({ app, runtime }) {
    const windowExports = app.packageExports().filter(name => SCRIPT_EXPORT.test(name) && !TOOLING_EXPORT.test(name));
    app.write({
      file: EVERYTHING_FILE,
      text: windowExports.map((name, i) => `export * as part${i} from "${name.replace(".", "winui-svelte")}";\n`).join("")
    });
    app.write({
      file: "serve.ts",
      text: SERVE_SCRIPT
    });
    app.run({
      runtime,
      file: "serve.ts"
    });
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
export const SCENARIOS: readonly Scenario[] = [gettingStarted, everyModule, productionBuild, swappableBuild, scaffoldedApp];
