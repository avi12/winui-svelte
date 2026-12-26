import { Runtime } from "#scripts/consumer/consumer-app.ts";
import type { ConsumerApp } from "#scripts/consumer/consumer-app.ts";
import { startDev } from "./dev-run.ts";
import type { DevProcess } from "./dev-run.ts";
import { helloFile, NOTE_FILE, SCRIPT_OPENING, writeHello } from "./hello.ts";
import { BACKGROUND_FILE, LABEL_FILE, labelModule } from "./label.ts";
import type { Scenario } from "./scenario.ts";
import { setTimeout as sleep } from "node:timers/promises";

// The files that configure the app, not its code: Vite reads them again by
// restarting its own server, and a restart must not reach the window, the
// state in it or a background that runs beside it. Only a built package shows
// it, since from source the dev server is not the one under test.

// For the watcher to see the files the app loaded, and for a restart that should not come
const SETTLE_MILLISECONDS = 2000;
const ENV_FILE = ".env";
const TSCONFIG_FILE = "tsconfig.json";
const VITE_CONFIG_FILE = "vite.config.ts";
const WINUI_CONFIG_FILE = "winui.config.ts";
const TSCONFIG = "{\n  \"compilerOptions\": { \"strict\": true }\n}\n";
const WINUI_CONFIG = "import { defineConfig } from \"winui-svelte/config\";\n\nexport default defineConfig({});\n";
const STARTED = /main started \d+/gu;
// A `$state` that counts up: a hot swap of the component carries it over, and a new window starts it at 0 again
const KEPT_PROBE = `
  const KEPT_MILLISECONDS = 100;
  let kept = $state(0);

  $effect(() => {
    const timer = setInterval(() => {
      kept += 1;
      console.log("kept", kept);
    }, KEPT_MILLISECONDS);
    return () => clearInterval(timer);
  });`;
const KEPT_LINES = /kept \d+/gu;
const KEPT_LINE = /kept \d+/u;
const NOTE_WORDS = ["aabb", "ccdd", "eeff", "gghh"] as const;

// What a save of each file changes, besides the text of the file itself
const CONFIG_EDITS: readonly (readonly [file: string, text: (round: number) => string])[] = [
  [ENV_FILE, round => `VITE_ROUND=${round}\n`],
  [TSCONFIG_FILE, round => TSCONFIG.replace("true", round % 2 === 0 ? "true" : "false")],
  [VITE_CONFIG_FILE, round => `${helloFile(VITE_CONFIG_FILE)}\n// round ${round}\n`],
  [WINUI_CONFIG_FILE, round => `${WINUI_CONFIG}\n// round ${round}\n`]
];

const PRINTING_BACKGROUND = `import { defineBackground } from "winui-svelte/entrypoints";
import { label } from "../label.ts";

const TICK_MILLISECONDS = 100;

export default defineBackground({
  main() {
    const started = Date.now();
    console.log("main started", started);
    setInterval(() => console.log("label", label(), "since", started), TICK_MILLISECONDS);
  }
});
`;

// How often the count went back, which only a state that started over does
function restartsOf(output: DevProcess) {
  const counts = output.matches(KEPT_LINES).map(line => Number(line.slice("kept ".length)));
  return counts.filter((count, i) => i > 0 && count < (counts[i - 1] ?? 0)).length;
}

// The guide's window with `probe` in its script
function startHelloWindow({ app, runtime, probe }: {
  readonly app: ConsumerApp;
  readonly runtime: Runtime;
  readonly probe: string;
}) {
  writeHello(app);
  app.edit({
    file: "App.svelte",
    from: SCRIPT_OPENING,
    to: `${SCRIPT_OPENING}${probe}`
  });
  app.write({
    file: VITE_CONFIG_FILE,
    text: helloFile(VITE_CONFIG_FILE)
  });
  app.write({
    file: "main.ts",
    text: helloFile("main.ts")
  });
  return app.start({
    runtime,
    file: "main.ts"
  });
}

// Saves each configuration file, then a note the window shows: the same `$state` afterwards means the same window and state
async function saveConfigs({ app, window }: {
  readonly app: ConsumerApp;
  readonly window: DevProcess;
}) {
  for (const [round, [file, text]] of CONFIG_EDITS.entries()) {
    app.write({
      file,
      text: text(round)
    });
    await sleep(SETTLE_MILLISECONDS);
    const word = NOTE_WORDS[round] ?? "zzzz";
    app.write({
      file: NOTE_FILE,
      text: word
    });

    await window.shows(new RegExp(`latest ${word.slice(0, 2)}-${word.slice(2)}`, "u"));

    if (restartsOf(window) > 0) {
      throw new Error(`a save of ${file} made the window or its state start again`);
    }
  }
}

async function saveConfigsOfBackground({ app, background }: {
  readonly app: ConsumerApp;
  readonly background: DevProcess;
}) {
  for (const [round, [file, text]] of CONFIG_EDITS.entries()) {
    if (file === VITE_CONFIG_FILE) {
      continue;
    }

    app.write({
      file,
      text: text(round)
    });
    await sleep(SETTLE_MILLISECONDS);
    const label = `round${round}`;
    app.write({
      file: LABEL_FILE,
      text: labelModule(label)
    });
    await background.shows(new RegExp(`label ${label}`, "u"));
    const starts = new Set(background.matches(STARTED));
    if (starts.size !== 1) {
      throw new Error(`a save of ${file} ran the background's main ${starts.size} times`);
    }
  }
}

/** A changed `.env`, `tsconfig.json`, Vite config or `winui.config.ts` restarts Vite's server and nothing of the app. */
export const configFilesKeepTheApp: Scenario = {
  name: "a saved .env, tsconfig.json, vite.config.ts and winui.config.ts keep the window, its state and the background",
  // Under Bun a background runs its bundle
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    app.write({
      file: LABEL_FILE,
      text: labelModule("one")
    });
    const window = startHelloWindow({
      app,
      runtime,
      probe: KEPT_PROBE
    });
    try {
      await window.shows(KEPT_LINE);
      await sleep(SETTLE_MILLISECONDS);
      await saveConfigs({
        app,
        window
      });
    } finally {
      window.stop();
    }

    const background = startDev({
      app,
      runtime,
      files: {
        [BACKGROUND_FILE]: PRINTING_BACKGROUND
      }
    });
    try {
      await background.shows(/main started \d+/u);
      await sleep(SETTLE_MILLISECONDS);
      await saveConfigsOfBackground({
        app,
        background
      });
    } finally {
      background.stop();
    }
  }
};

const XAML_FILE = "Theme.xaml";
const XAML_LINE = /xaml key (\w+) loaded/u;
const XAML_PROBE = `
  import theme from "./${XAML_FILE}?raw";
  import { XamlKind, xamlOf } from "winui-svelte/components";

  const XAML_MILLISECONDS = 100;
  const key = /Key="(\\w+)"/u.exec(theme)?.[1];

  $effect(() => {
    const dictionary = xamlOf({ kind: XamlKind.RESOURCE_DICTIONARY, xaml: theme });
    const timer = setInterval(() => console.log("xaml key", key, "loaded", dictionary !== null), XAML_MILLISECONDS);
    return () => clearInterval(timer);
  });`;

function themeXaml(key: string) {
  return `<ResourceDictionary><x:String x:Key="${key}">text</x:String></ResourceDictionary>\n`;
}

/** A `.xaml` file a module imports is a module of the graph, so a save reaches the window without a notice of pending. */
export const importedXamlSwaps: Scenario = {
  name: "a saved .xaml that a component imports with ?raw is loaded again by the open window",
  // Under Bun a window runs its bundle
  runtimes: [Runtime.NODE],
  async run({ app, runtime }) {
    app.write({
      file: XAML_FILE,
      text: themeXaml("First")
    });
    const window = startHelloWindow({
      app,
      runtime,
      probe: XAML_PROBE
    });
    try {
      await window.shows(XAML_LINE);
      await sleep(SETTLE_MILLISECONDS);
      app.write({
        file: XAML_FILE,
        text: themeXaml("Second")
      });
      await window.shows(/xaml key Second loaded true/u);
    } finally {
      window.stop();
    }
  }
};
