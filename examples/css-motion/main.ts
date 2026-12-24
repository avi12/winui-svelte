import CssMotionApp from "./CssMotionApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// The CSS of motion in one window: 3D transforms, motion paths, eased
// transitions, and how a scroll viewer scrolls (test/css/motion.test.ts and
// test/css/scrolling.test.ts read it back).
export function start(host: ExampleHost) {
  mountControl({
    component: CssMotionApp,
    props: {
      host
    }
  });
}
