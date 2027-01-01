import type { ConsumerApp, Runtime } from "#scripts/consumer/consumer-app.ts";
import { writeHello } from "./hello.ts";
import type { Scenario } from "./scenario.ts";
import path from "node:path";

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
/** The main thread of a built app: the SDK, and the window's thread. */
export const WINDOW_HOST = `import path from "node:path";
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

/** A build with the default thread format. */
export const productionBuild: Scenario = {
  name: "buildApp: the built window shows the same component",
  run: options => showsWhenBuilt({
    ...options,
    files: {
      "window.ts": WINDOW_THREAD,
      "build.ts": BUILD_SCRIPT
    }
  })
};

/** A window's thread whose code a dev run can take over. */
export const SWAPPABLE_WINDOW_THREAD = `import { loadThreadModule } from "winui-svelte/dev/runtime";
import { runOnUiThread } from "winui-svelte/thread";

await runOnUiThread(async () => {
  const thread = await loadThreadModule({
    thread: "ui",
    bundled: () => import("./ui-thread.ts")
  });
  await thread.open();
});
`;
/** The code of that thread: the window of App.svelte. */
export const UI_THREAD = `import { createWindow, runWindow } from "winui-svelte/window";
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

/** A build a later dev run can take over. */
export const swappableBuild: Scenario = {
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
