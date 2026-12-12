import { window } from "vscode";
import type { ExtensionContext, TextDocument } from "vscode";

/**
 * The visible editors that show the document: none, one, or more side by side.
 */
export function editorsOf(document: TextDocument) {
  return window.visibleTextEditors.filter(visible => visible.document === document);
}

/**
 * A background refresh of a document that belongs to one run of the extension: `compute` does the async work, and
 * returns `undefined` for a document it skips, and `apply` writes the result to the run's decoration types and
 * collections. A run ends when VS Code deactivates the extension or a live-development swap replaces it with the next
 * version, which disposes them: a refresh still working then is dropped, its result and its error alike.
 */
export function scopedRefresh<Result>({ context, compute, apply }: {
  context: ExtensionContext;
  compute: (document: TextDocument) => Promise<Result | undefined>;
  apply: (update: {
    document: TextDocument;
    result: Result;
  }) => void;
}) {
  let isRunning = true;
  context.subscriptions.push({
    dispose() {
      isRunning = false;
    }
  });

  async function update(document: TextDocument) {
    if (!isRunning) {
      return;
    }

    const { version } = document;
    const result = await compute(document);
    // A result holds offsets of the text it was computed from: after an edit it would land inside other words
    const isStale = document.version !== version || document.isClosed;
    const isDropped = !isRunning || result === undefined || isStale;
    if (isDropped) {
      return;
    }

    apply({
      document,
      result
    });
  }

  function refresh(document: TextDocument) {
    update(document).catch(error => {
      if (isRunning) {
        void window.showErrorMessage(String(error));
      }
    });
  }

  // A new run draws what the previous one showed right away, not on the next editor event
  function refreshVisible() {
    for (const editor of window.visibleTextEditors) {
      refresh(editor.document);
    }
  }

  return {
    refresh,
    refreshVisible
  };
}
