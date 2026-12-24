import ConditionsApp from "./ConditionsApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// One of each condition a rule can be under: an imported stylesheet with its
// layers and names, a container's size, style and scroll state, and the state of
// the window (test/css/conditions.test.ts changes each and reads the styles back).
export function start(host: ExampleHost) {
  mountControl({
    component: ConditionsApp,
    props: {
      host
    }
  });
}
