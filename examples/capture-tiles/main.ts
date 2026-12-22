import TilesApp from "./TilesApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// One live preview tile per monitor, each at the refresh rate of the monitor
// the window is on, capped by its own, printing the rate it reaches. Runs
// unpackaged as it is, and packaged with the capture capabilities and the Win2D
// entries in its manifest (see "Live monitor previews" in API.md).
// test/graphics/capture-feed.test.ts drives it.
//
//   bun examples/harness/launch.ts examples/capture-tiles/main.ts [--target 120] [--software true]
export function start(host: ExampleHost) {
  mountControl({
    component: TilesApp,
    props: {
      host
    }
  });
}
