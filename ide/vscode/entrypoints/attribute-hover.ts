import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { attributeHover } from "@/utils/previews/attribute-previews.ts";
import { defineHoverProvider } from "vscode-svelte/entrypoints";

// The preview of a glyph, a color or a font family in the hover
export default defineHoverProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: () => ({
    provideHover: (document, position) => attributeHover({
      document,
      position
    })
  })
});
