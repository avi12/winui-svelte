/** A chooser that picks the first candidate. */
export function pickFirst<T>({ candidates }: { candidates: readonly T[] }) {
  return Promise.resolve(candidates.slice(0, 1));
}

/** Whether an error is the DOMException of this name. */
export function isDomError(name: string) {
  return (error: unknown) => error instanceof DOMException && error.name === name;
}
