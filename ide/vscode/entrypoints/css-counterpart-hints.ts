import { counterpartHints, DIAGNOSTIC_SOURCE } from "@/utils/convert/quick-actions.ts";
import { scopedRefresh } from "@/utils/scoped-refresh.ts";
import { defineDiagnosticCollection } from "vscode-svelte/entrypoints";
import { workspace } from "vscode";

// The hints that mark each prop that has a CSS counterpart, kept up to date as documents open, change and close
export default defineDiagnosticCollection({
  name: DIAGNOSTIC_SOURCE,
  onCollection(collection, context) {
    const { refresh } = scopedRefresh({
      context,
      compute: counterpartHints,
      apply({ document, result }) {
        collection.set(document.uri, result);
      }
    });
    for (const document of workspace.textDocuments) {
      refresh(document);
    }

    context.subscriptions.push(
      workspace.onDidOpenTextDocument(refresh),
      workspace.onDidChangeTextDocument(change => refresh(change.document)),
      workspace.onDidCloseTextDocument(document => collection.delete(document.uri))
    );
  }
});
