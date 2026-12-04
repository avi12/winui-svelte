import type { TextDocument } from "vscode";

/**
 * What `compute` makes of each document, kept until the document's next version. Each run of the extension makes
 * its own, so no entry outlives the run; `clear` drops them all when a setting that shapes them changes.
 */
export function documentCache<Value>(compute: (document: TextDocument) => Promise<Value>) {
  const entries = new Map<string, {
    version: number;
    value: Value;
  }>();

  async function get(document: TextDocument) {
    const key = document.uri.toString();
    const cached = entries.get(key);
    const isFresh = cached?.version === document.version;
    if (isFresh) {
      return cached.value;
    }

    const value = await compute(document);
    entries.set(key, {
      version: document.version,
      value
    });
    return value;
  }

  function clear() {
    entries.clear();
  }

  return {
    get,
    clear
  };
}
