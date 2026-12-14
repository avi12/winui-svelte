import { missingWarnings } from "@/utils/previews/picture-previews.ts";
import { pictureSession } from "@/utils/previews/picture-session.ts";
import { scopedRefresh } from "@/utils/scoped-refresh.ts";
import { defineDiagnosticCollection } from "vscode-svelte/entrypoints";
import { window, workspace } from "vscode";

// A warning for a picture file that is not there
export default defineDiagnosticCollection({
  name: "winui-svelte-pictures",
  onCollection(collection, context) {
    const { pictures, onSettled } = pictureSession(context);
    const { refresh, refreshVisible } = scopedRefresh({
      context,
      compute: pictures,
      apply({ document, result }) {
        const warnings = missingWarnings({
          document,
          resolved: result
        });
        collection.set(document.uri, warnings);
      }
    });
    refreshVisible();
    context.subscriptions.push(
      onSettled(() => refreshVisible()),
      window.onDidChangeVisibleTextEditors(() => refreshVisible()),
      workspace.onDidChangeTextDocument(change => refresh(change.document)),
      workspace.onDidChangeConfiguration(() => refreshVisible())
    );
  }
});
