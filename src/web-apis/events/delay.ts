/**
 * Resolves after a time, or at once when the signal aborts.
 *
 * @param options - The time to wait and an optional signal that ends the wait.
 * @returns A promise that resolves when the wait is over.
 */
export function delay({ milliseconds, signal }: {
  milliseconds: number;
  signal?: AbortSignal;
}) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, milliseconds);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}
