import InitialToggleApp from "./InitialToggleApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// The initial toggle example (test/controls/initial-toggle.test.ts shows a
// switch that is on from the start and reads what state it was in when WinUI
// first drew it).
export function start(host: ExampleHost) {
  mountControl({
    component: InitialToggleApp,
    props: {
      host
    }
  });
}
