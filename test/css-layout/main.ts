import LayoutApp from "./LayoutApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// A window whose elements are placed by the layout CSS of a <style>: auto
// margins, content sizes, grid areas and flow, clips and anchors
// (test/css/layout.test.ts reads where each one is).
export function start(host: ExampleHost) {
  mountControl({
    component: LayoutApp,
    props: {
      host
    }
  });
}
