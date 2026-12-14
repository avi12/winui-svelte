import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { completionItems, TRIGGER_CHARACTERS } from "@/utils/previews/cursor-completions.ts";
import { defineCompletionItemProvider } from "vscode-svelte/entrypoints";

// The `cursor` keywords after `cursor:`, each with the cursor drawn in its documentation, what WinUI shows (or that
// WinUI lacks it) and the MDN and Learn links. Svelte files only: in a stylesheet VS Code's own CSS rows stand, and the
// symbol docs put the same drawing and links in their hover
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
