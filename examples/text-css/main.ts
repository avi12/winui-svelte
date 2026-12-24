import TextCssApp from "./TextCssApp.svelte";
import type { ExampleHost } from "#examples/harness/contract.ts";
import { mountControl } from "winui-svelte";

// CSS's text properties on real text blocks and controls: line heights and
// letter spacing by the font size, wrapping, decorations, the trimmed text box,
// a text shadow and an accent (test/css/text-css.test.ts reads them back).
export function start(host: ExampleHost) {
  mountControl({
    component: TextCssApp,
    props: {
      host
    }
  });
}
