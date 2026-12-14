import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { completionItems, TRIGGER_CHARACTERS } from "@/utils/previews/attribute-previews.ts";
import { defineCompletionItemProvider } from "vscode-svelte/entrypoints";

// The glyphs, colors and font families, with the preview beside each option
export default defineCompletionItemProvider({
  selector: SVELTE_LANGUAGE,
  createProvider: () => ({
    provideCompletionItems: (document, position) => completionItems({
      document,
      position
    })
  }),
  extra: TRIGGER_CHARACTERS
});
