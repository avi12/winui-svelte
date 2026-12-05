import type { NativeHost } from "#src/renderer/tree/tree.js";

/**
 * An element of a host with no native side: a generated component writes its
 * props to the control it is handed, here a plain object.
 */
export interface FakeNative {
  readonly control: Record<string, unknown>;
}

const EVENT_SUBSCRIBER = /^on[A-Z]/;

// Reads a property written to it back, and takes any event subscription
// (`onClick(handler)`) as one that never fires.
function fakeControl() {
  const written: Record<string, unknown> = {};
  return new Proxy(written, {
    get(target, member) {
      if (typeof member !== "string") {
        return undefined;
      }

      return EVENT_SUBSCRIBER.test(member) ? () => () => {} : target[member];
    }
  });
}

/** The host that gives each element such a control. */
export const noNativeHost: NativeHost<FakeNative> = {
  create: () => ({
    control: fakeControl()
  }),
  setAttribute() {},
  removeAttribute() {},
  removed() {},
  fragmentChanged() {},
  childrenChanged() {},
  listen: () => () => {}
};
