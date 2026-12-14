import type { TextDocument } from "vscode";

/**
 * What `compute` makes of each document, kept until the document's next version. Each run of the extension makes
 * its own, so no entry outlives the run; an entry is also stale when `stamp` (what the settings and theme that shape it read as) changed, and `clear` drops them all.
 */
export function documentCache<Value>({ compute, stamp = () => "" }: {
  compute: (document: TextDocument) => Promise<Value>;
  stamp?: () => string;
}) {
  const entries = new Map<string, {
    version: number;
    stamp: string;
    value: Value;
  }>();

  async function get(document: TextDocument) {
    const key = document.uri.toString();
    const cached = entries.get(key);
    const current = stamp();
    const isFresh = cached?.version === document.version && cached.stamp === current;
    if (isFresh) {
      return cached.value;
    }

    const value = await compute(document);
    entries.set(key, {
      version: document.version,
      stamp: current,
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
