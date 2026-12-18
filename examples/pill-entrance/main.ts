import PillEntranceApp from "./PillEntranceApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";
import { installAnimations } from "winui-svelte/web-apis/animations";

// A pill window as an app shows one: transparent, borderless, a tool window on
// top, sized to its content from its bottom-right corner, hidden until shown,
// and its content mounted with an `in:` rise in the same tick it is shown
// (test/windows/pill-entrance.test.ts reads every frame of the entrance). The
// Web Animations API is installed first, for an entrance with element.animate()
export function start(host: ExampleHost) {
  installAnimations();
  mountControl({
    component: PillEntranceApp,
    props: {
      host
    }
  });
}
