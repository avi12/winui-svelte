import StrokeApp from "./StrokeApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// The stroke budget: a borderless, topmost tool window that draws a freehand
// stroke four ways (a Polyline given all its points, a Polyline appended to,
// Path data, a Canvas 2D drawn on incrementally or in full), with and without
// a glow. A `run` command replays a synthetic stroke and reports every frame's
// update time, frame interval and native call count; a real mouse draws with
// the same renderer (CONTRIBUTING.md has the checklist).
export function start(host: ExampleHost) {
  mountControl({
    component: StrokeApp,
    props: {
      host
    }
  });
}
