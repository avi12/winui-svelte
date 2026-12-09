import { compileSheetModule } from "#src/css/runtime/sheets/sheet-module.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";

// Real Svelte compiles; the sheet must carry the class the elements get.

export const resources = loadWinuiCatalogue();

export const FILENAME = "C:/app/ui/card.svelte";

// WebStorm reads this template as a Svelte file and parses the custom
// property `--accent` in its <style> as a decrement of `accent`.
// noinspection JSUnresolvedReference
export const SOURCE = `<border class="card" class:big={true}>
  <text-block class="title">hi</text-block>
</border>

<style>
  .card { padding: 12px 16px; background: var(--card-background-fill-color-default) }
  text-block.title { font-weight: 600 }
  :global(:root) { --accent: #0af }
  @media (prefers-color-scheme: dark) { :global(:root) { --accent: #fa0 } }
</style>
`;

export function moduleFor(text: string) {
  return compileSheetModule({
    filename: FILENAME,
    source: text,
    sheetId: "ui/card.svelte",
    resources,
    runtimeModule: "winui-svelte/css"
  });
}

// WebStorm reads the component source below as Svelte, where `extra` and the
// directives have no declaration.
// noinspection JSUnresolvedReference
export const PARENT = `<script>
  import { TextBlock, StackPanel } from "winui-svelte/components";
  let { extra } = $props();
</script>
<StackPanel class="page"><TextBlock class="title">Hi</TextBlock><TextBlock class={extra}>x</TextBlock><TextBlock>y</TextBlock><text-block class="title"/></StackPanel>
<style>
  .page { padding: 4px }
  .title { font-size: 20px }
  :global(.shared) { gap: 3px }
  .missing { opacity: 0.5 }
</style>
`;
