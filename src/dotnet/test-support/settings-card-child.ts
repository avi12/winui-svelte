// A process of its own for settings-card.test.ts: real .NET, a XAML thread and no window.
import { bindDotnetControl } from "#src/dotnet/control/bound-control.js";
import { loadDotnet } from "#src/dotnet/index.js";
import { armDotnetExit } from "#src/dotnet/loading/main.js";
import { exitApplication, runWindow } from "#src/window/application/application.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { StackPanel } from "#winui/microsoft/ui/xaml/controls/StackPanel";
import { writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { inspect } from "node:util";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const STDOUT = 1;
const CARD_WIDTH = 321;
const EVENT = "DataContextChanged";

async function useSettingsCard(hostAssembly: string) {
  const folder = dirname(hostAssembly);
  const libraryPath = join(folder, "CommunityToolkit.WinUI.Controls.SettingsControls.dll");
  const libraries = await loadDotnet({
    hostAssembly,
    resourcePriPath: join(folder, "WinuiSvelte.Host.pri")
  });
  await runWindow({
    onStart() {
      const description = libraries.loadLibrary(libraryPath);
      writeSync(STDOUT, `controls ${description.controls.map(({ name }) => name).join(",")}\n`);
      const panel = StackPanel.createInstance(null);
      const card = libraries.create("CommunityToolkit.WinUI.Controls.SettingsCard");
      panel.children.append(card.element);
      const binding = bindDotnetControl(card);
      binding.applyEvents({ [EVENT]: () => writeSync(STDOUT, "event\n") });
      binding.applyProperties({
        Header: "Title",
        IsClickEnabled: true,
        Width: CARD_WIDTH,
        DataContext: "context",
        ContentAlignment: "Vertical",
        Padding: "1,2,3,4",
        Background: "Red",
        MaxWidth: 400,
        HeaderIcon: null,
        Content: StackPanel.createInstance(null)
      });
      binding.applyProperties({
        Header: StackPanel.createInstance(null),
        Background: null,
        Width: null
      });
      writeSync(STDOUT, `children ${panel.children.size} width ${card.element.width} max ${card.element.maxWidth}\n`);
      binding.dispose();
      exitApplication();
    }
  });
}

if (isMainThread) {
  armDotnetExit();
  initWindowsAppSdk();
  const worker = new Worker(new URL(import.meta.url), { workerData: process.argv[2] });
  worker.once("message", () => process.exit());
  worker.once("error", error => {
    process.stderr.write(`${inspect(error)}\n`);
    process.exit(1);
  });
} else {
  await useSettingsCard(String(workerData));
  writeSync(STDOUT, "ended\n");
  parentPort?.postMessage(null);
  // Stays alive until the main thread ends the process.
  parentPort?.on("message", () => {});
}
