import { FIX_ALL_KIND, provideCodeActions } from "@/utils/convert/quick-actions.ts";
import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { defineCodeActionsProvider } from "vscode-svelte/entrypoints";
import { CodeActionKind } from "vscode";

export default defineCodeActionsProvider({
  selector: {
     language: SVELTE_LANGUAGE 
  },
  createProvider: () => ({
    provideCodeActions: (document, range) => provideCodeActions({
      document,
      range
    })
  }),
  extra: [{ providedCodeActionKinds: [CodeActionKind.QuickFix, FIX_ALL_KIND] }]
});
