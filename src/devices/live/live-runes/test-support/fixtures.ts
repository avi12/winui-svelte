import "#src/state/test-support/svelte-runes.js";

const { flushSync } = await import("svelte");

/**
 *
 */
export function deliver(work: () => void) {
  work();
  flushSync();
}

// A source of change a test fires by hand.
/**
 *
 */
export class Trigger {
  private readonly listeners = new Set<() => void>();

  get listenerCount() {
    return this.listeners.size;
  }

  subscription = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };

  fire() {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
