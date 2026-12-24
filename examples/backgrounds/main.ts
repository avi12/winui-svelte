import BackgroundsApp from "./BackgroundsApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

export function start(host: ExampleHost) {
  mountControl({
    component: BackgroundsApp,
    props: {
      host
    }
  });
}
