import { BACKGROUND_FILE } from "./label.ts";

/** The window of the install scenarios: a counter that prints what it holds and what the screen shows. */
export const APP = `<script lang="ts">
  import { StackPanel, TextBlock } from "winui-svelte/components";
  import { isDevRun } from "winui-svelte/dev/runtime";
  import { elementRef } from "winui-svelte";
  import { label } from "./label.ts";

  const TICK_MILLISECONDS = 100;
  const born = Math.random();
  const text = elementRef();
  let count = $state(0);

  $effect(() => {
    const timer = setInterval(() => {
      count += 1;
      // What the control holds says whether the screen still follows the state
      console.log("window", process.pid, "born", born, "count", count, "shown", text.current?.text, "package", isDevRun(), "label", label());
    }, TICK_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock class="count" text={\`count \${count}\`} {@attach text.attach} />
</StackPanel>

<style>
  .count { font-size: 24px; }
</style>
`;

// A window in a process of the background's, as an app under \`winui dev\` opens it
export const WINUI_DEV_FILES = {
  "winui.config.ts": `import { defineConfig } from "winui-svelte/config";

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
