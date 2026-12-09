/**
 * Gathers what changed in a `Set` and flushes it once, after `delay`
 * milliseconds with no further change, so a burst of edits is one swap.
 */
export function coalesce<T>({ delay, flush }: {
  readonly delay: number;
  readonly flush: (items: ReadonlySet<T>) => void;
}) {
  let batch = new Set<T>();
  let timer: NodeJS.Timeout | undefined;
  return {
    add(item: T) {
      batch.add(item);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const items = batch;
        batch = new Set();
        timer = undefined;
        flush(items);
      }, delay);
    }
  };
}
