import SwapApp from "./SwapApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";
import { installAnimations } from "winui-svelte/web-apis/animations";

// A window component that is re-created while the application goes on, as a
// hot update does (test/windows/window-swap.test.ts checks that the process
// survives and that what the new window's content animates runs). The Web
// Animations API is installed first, for the content's element.animate()
export function start(host: ExampleHost) {
  installAnimations();
  mountControl({
    component: SwapApp,
    props: {
      host
    }
  });
}
