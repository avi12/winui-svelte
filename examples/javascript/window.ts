import type { JavascriptReport } from "./report.ts";
import { parentPort } from "node:worker_threads";
import { installBuiltIns } from "winui-svelte/ecmascript";
import { runOnUiThread } from "winui-svelte/thread";

// The window's thread: built-ins belong to a thread, so it installs its own.
installBuiltIns();

await runOnUiThread(async () => {
  const { createWindow, runWindow } = await import("winui-svelte/window");
  const { default: component } = await import("./App.svelte");
  await runWindow({
    onStart() {
      createWindow({
        component,
        props: {
          report: (message: JavascriptReport) => parentPort?.postMessage(message)
        },
        title: "JavaScript",
        isBackground: process.env["WINUI_SVELTE_BACKGROUND"] === "1"
      });
    }
  });
});
