/** The slice of `import.meta.hot` a module's store lives in. */
export interface StoreHost {
  // undefined once Vite pruned the module and kept its context (see dataOf)
  readonly data: Record<string, unknown> | undefined;
}

// The hot data of a module whose context lost it: Vite's runner keeps a
// module's hot context by URL, but drops its data when the module is pruned
// (no module imports it for a moment, as in a move of files), so imported
// again the module reads `data` as undefined from then on, and every swap of
// it threw. The context itself stays the same object, so it keys the data
// in its place.
const orphanedData = new WeakMap<StoreHost, Record<string, unknown>>();

function dataOf(hot: StoreHost) {
  const { data } = hot;
  if (data !== undefined) {
    return data;
  }

  const orphaned = orphanedData.get(hot) ?? {};
  orphanedData.set(hot, orphaned);
  return orphaned;
}

/**
 * A module's store of state kept across its evaluations, in the hot data Vite
 * keeps for the module: the one made before, or a new one.
 * @param options Where to look, under which key, how to recognise a store and how to make one.
 */
export function hotStore<TStore>({ hot, key, isStore, create }: {
  hot: StoreHost | undefined;
  key: string;
  isStore: (value: unknown) => value is TStore;
  create: () => TStore;
}) {
  const data = hot === undefined ? undefined : dataOf(hot);
  const existing = data?.[key];
  if (isStore(existing)) {
    return existing;
  }

  const store = create();
  if (data !== undefined) {
    data[key] = store;
  }

  return store;
}
