/**
 * Which ordinary saves a thread is still taking. A saved component mounts in
 * an effect, which runs before the thread's next turn, so a save is in flight
 * until its handler resolved and that turn has passed.
 */
export function createSaveTracker() {
  let count = 0;
  return {
    get isInFlight() {
      return count > 0;
    },
    /** Notes a save that begins; the function it returns notes that its handler is done. */
    begin() {
      count += 1;
      let isDone = false;
      return () => {
        if (isDone) {
          return;
        }

        isDone = true;
        setImmediate(() => {
          count -= 1;
        });
      };
    }
  };
}
