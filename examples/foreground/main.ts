import ForegroundApp from "./ForegroundApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// The foreground example: a window that follows the window in front
// (winui-svelte/window/foreground) the way a `track` command asks, and brings
// itself to the front when asked.
// test/windows/foreground.test.ts runs two of them on a desktop of its own and
// measures what following costs while nothing changes.
export function start(host: ExampleHost) {
  mountControl({
    component: ForegroundApp,
    props: {
      host
    }
  });
}
