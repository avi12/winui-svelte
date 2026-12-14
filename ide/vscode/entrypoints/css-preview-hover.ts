import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { cachedPreviewsOf, hover } from "@/utils/previews/css-preview-hints.ts";
import { defineHoverProvider } from "vscode-svelte/entrypoints";

// The box model, grid tracks, shadow depth, window material and what a declaration becomes in WinUI
export default defineHoverProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: () => ({
    provideHover: async (document, position) => hover({
      document,
      position,
      previews: await cachedPreviewsOf(document)
    })
  })
});
