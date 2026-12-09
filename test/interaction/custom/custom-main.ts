// The window thread of custom-controls.test.ts, loaded through the module server.
import CustomApp from "./CustomApp.svelte";
import { createWindow, runWindow } from "winui-svelte/window";
import { loadDotnet } from "winui-svelte/dotnet";
import { dirname, join } from "node:path";

export async function start(hostAssembly: string) {
  await loadDotnet({
    hostAssembly,
    resourcePriPath: join(dirname(hostAssembly), "WinuiSvelte.Host.pri")
  });
  await runWindow({
    onStart() {
      const opened = createWindow({
        component: CustomApp,
        props: {}
      });
      globalThis.reportToTest?.({
        kind: "window",
        hwnd: String(opened.handle.appWindow.id.value)
      });
    }
  });
}
