import { devRunFilePath } from "#src/dev/workers/dev-run-file.js";
import { rmSync } from "node:fs";
import path from "node:path";
import { SWAPPABLE_WINDOW_THREAD, UI_THREAD, WINDOW_HOST } from "./build.ts";
import type { Scenario } from "./scenario.ts";

const APP_ID = "winui-svelte-consumer-attach";
// What draws takes the panel's native object, so the package's own code and the bindings must share one projection
const FILES = {
  "main.ts": WINDOW_HOST,
  "window.ts": SWAPPABLE_WINDOW_THREAD,
  "ui-thread.ts": UI_THREAD,
  "winui.config.ts": `import { defineConfig } from "winui-svelte/config";

export default defineConfig({
  manifest: { id: "${APP_ID}" },
  build: { entries: { main: "main.ts", window: "window.ts" } },
  dev: { threads: { ui: "ui-thread.ts" } }
});
`,
  "App.svelte": `<script lang="ts">
  import { SwapChainPanel } from "winui-svelte/components";
  import { isDevRun } from "winui-svelte/dev/runtime";
  import { createDirect3DContext } from "winui-svelte/direct3d";

  function draw(panel: object) {
    const context = createDirect3DContext({ panel, forceFallbackAdapter: true });
    console.log("drawn from the dev run:", isDevRun());
    return () => context.destroy();
  }
</script>

<SwapChainPanel width={64} height={64} {@attach draw} />
`
};

/** A build started while a dev run serves its source: the window is the dev run's, in the process the bundle started. */
export const attachedBuild: Scenario = {
  name: "winui dev --attach: a built app whose window the dev run serves draws on a SwapChainPanel",
  async run({ app, runtime }) {
    for (const [file, text] of Object.entries(FILES)) {
      app.write({
        file,
        text
      });
    }

    app.run({
      runtime,
      command: ["build"]
    });
    const dev = app.start({
      runtime,
      command: ["dev", "--attach"]
    });
    try {
      await dev.shows(/dev: attached to/u);
      const window = app.start({
        runtime,
        file: path.join("dist-app", "main.js")
      });
      try {
        await window.shows(/drawn from the dev run: true/u);
      } finally {
        window.stop();
      }
    } finally {
      dev.stop();
      // A dev run that was ended by force leaves the file the app finds it by
      rmSync(devRunFilePath({ appId: APP_ID }), { force: true });
    }
  }
};
