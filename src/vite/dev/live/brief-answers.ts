/**
 * What the disk said of a file or a folder, kept for a moment. A window that
 * opens asks for a thousand modules in a row, and each of their imports asks
 * the same things again, at about 0.1 ms each on Windows. The moment is
 * shorter than the settling of a change, after which everything is asked again.
 */
const KEPT_MILLISECONDS = 250;

/** Reads through `read`, keeping each answer for a moment; `undefined` (nothing there) is never kept. */
export function briefAnswers<Value>(read: (file: string) => Value | undefined) {
  const answers = new Map<string, {
    readonly value: Value;
    readonly readAt: number;
  }>();

  return {
    answer(file: string) {
      const now = performance.now();
      const kept = answers.get(file);
      const isRecent = kept !== undefined && now - kept.readAt < KEPT_MILLISECONDS;
      if (isRecent) {
        return kept.value;
      }

      const value = read(file);
      if (value === undefined) {
        answers.delete(file);
      } else {
        answers.set(file, {
          value,
          readAt: now
        });
      }

      return value;
    },
    /** Asks again for everything: something that was there is gone. */
    forget() {
      answers.clear();
    }
  };
}
