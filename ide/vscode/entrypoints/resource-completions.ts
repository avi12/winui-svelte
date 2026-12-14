import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { completionItems, TRIGGER_CHARACTERS } from "@/utils/previews/resource-hints.ts";
import { defineCompletionItemProvider } from "vscode-svelte/entrypoints";

// The WinUI resource names after `var(`, with a light and dark swatch beside each color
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
