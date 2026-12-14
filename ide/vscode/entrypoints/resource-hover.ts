import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { hover } from "@/utils/previews/resource-hints.ts";
import { defineHoverProvider } from "vscode-svelte/entrypoints";

// The light and dark swatch and the details of a WinUI resource name written as `var(--name)`
export default defineHoverProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: () => ({
    provideHover: (document, position) => hover({
      document,
      position
    })
  })
});
