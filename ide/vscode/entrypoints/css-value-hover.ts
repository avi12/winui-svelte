import { hover, STYLE_LANGUAGES } from "@/utils/previews/css-value-hover.ts";
import { defineHoverProvider } from "vscode-svelte/entrypoints";

// The drawing of a CSS value in the hover: gradients, `box-shadow` and `text-shadow`, `transform`, `filter`,
// `clip-path`, easings, and the `font` shorthand and font families set in their own font, in `.css`, `.scss`, `.less`,
// a Svelte `<style>` block and a `style` attribute. VS Code's own CSS hover shows only text and a link to MDN
export default defineHoverProvider({
  selector: STYLE_LANGUAGES,
  createProvider: () => ({
    provideHover: (document, position) => hover({
      document,
      position
    })
  })
});
