import ImplicitGridApp from "./ImplicitGridApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// A grid whose rows are all implicit (test/controls/implicit-grid.test.ts reads where its cells land).
export function start(host: ExampleHost) {
  mountControl({
    component: ImplicitGridApp,
    props: {
      host
    }
  });
}
