/** The slice of `import.meta.hot` a module's store lives in. */
export interface StoreHost {
  readonly data: Record<string, unknown>;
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
  const existing = hot?.data[key];
  if (isStore(existing)) {
    return existing;
  }

  const store = create();
  if (hot !== undefined) {
    hot.data[key] = store;
  }

  return store;
}
