/** Runs `load` on the first call only and gives every call its result. */
export function lazy<T>(load: () => Promise<T>) {
  let loading: Promise<T> | undefined;
  return () => {
    loading ??= load();
    return loading;
  };
}
