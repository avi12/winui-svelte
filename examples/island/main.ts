import IslandApp from "./IslandApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { createXamlIsland } from "winui-svelte/island";

// WinUI content inside a window another process made (test/windows/island.test.ts
// plays that process): `attach` takes its handle, `close` takes the content out.
export function start(host: ExampleHost) {
  let island: { close(): void } | undefined;
  host.onCommand(command => {
    const isAttach = command["cmd"] === "attach";
    if (isAttach) {
      island = createXamlIsland({
        hwnd: BigInt(String(command["hwnd"])),
        component: IslandApp,
        props: {
          onreport: (report: object) => host.report(report)
        }
      });
      return;
    }

    const isClose = command["cmd"] === "close";
    if (isClose) {
      island?.close();
      host.report({
        kind: "closed"
      });
    }
  });
}
