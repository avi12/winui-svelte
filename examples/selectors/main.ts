import SelectorsApp from "./SelectorsApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// One of each kind of selector the build and the window answer between them:
// the state of an ancestor or a sibling, what an element holds, the states of a
// field, a form and a player, and the parts of a text field
// (test/css/selectors.test.ts changes each state and reads the styles back).
export function start(host: ExampleHost) {
  mountControl({
    component: SelectorsApp,
    props: {
      host
    }
  });
}
