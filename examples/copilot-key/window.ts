import { readSettings, writeEntry } from "./spike-log.ts";
import { parentPort } from "node:worker_threads";
import { runOnUiThread } from "winui-svelte/thread";

// The spike's UI thread: the window that says what to do, and the hidden one
// that asks for the key's messages first, as a tray app would.

const WIDTH = 760;
const HEIGHT = 720;

await runOnUiThread(async () => {
  const { createWindow, exitApplication, runWindow } = await import("winui-svelte/window");
  const { createSpike } = await import("./spike.svelte.ts");
  const { default: appComponent } = await import("./SpikeApp.svelte");
  const settings = readSettings();
  await runWindow({
    onStart() {
      const spike = createSpike(settings);
      const opened = createWindow({
        component: appComponent,
        props: {
          spike
        },
        title: "Copilot key spike",
        size: {
          width: WIDTH,
          height: HEIGHT
        },
        isBackground: settings.isRehearsal
      });
      spike.setVisibleWindow(opened.handle.appWindow.id.value);
      opened.onClosed(() => {
        spike.stop();
        exitApplication();
      });
      parentPort?.on("message", () => opened.close());
      parentPort?.postMessage({ hwnd: String(spike.hiddenWindow) });
    },
    onerror({ error, origin }) {
      writeEntry({
        logFile: settings.logFile,
        entry: {
          kind: "note",
          text: `${origin}: ${String(error)}`
        }
      });
    }
  });
});
