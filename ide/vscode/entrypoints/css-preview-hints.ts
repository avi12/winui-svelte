import { SVELTE_LANGUAGE } from "@/utils/ids.ts";
import { cachedPreviewsOf, hints } from "@/utils/previews/css-preview-hints.ts";
import { defineInlayHintsProvider } from "vscode-svelte/entrypoints";
import { EventEmitter, window, workspace } from "vscode";

// The contrast ratio and the `@media` answer as inlay hints; the `@media` answer reads an assumed environment from the
// settings, never the OS
export default defineInlayHintsProvider({
  selector: SVELTE_LANGUAGE,
  createProvider(context) {
    const changed = new EventEmitter<void>();
    context.subscriptions.push(
      changed,
      window.onDidChangeActiveColorTheme(() => changed.fire()),
      workspace.onDidChangeConfiguration(() => changed.fire())
    );
    return {
      onDidChangeInlayHints: changed.event,
      provideInlayHints: async document => hints({
        document,
        previews: await cachedPreviewsOf(document)
      })
    };
  }
});
