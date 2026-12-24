import FunctionsApp from "./FunctionsApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// A window whose styles are written with CSS's functions and keywords
// (test/css/functions.test.ts reads the elements back).
export function start(host: ExampleHost) {
  mountControl({
    component: FunctionsApp,
    props: {
      host
    }
  });
}
