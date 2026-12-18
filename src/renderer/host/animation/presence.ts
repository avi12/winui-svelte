/** A node an animation runs on, and the ones around it, up to its window's content. */
export interface PresenceNode {
  readonly native?: { readonly control: object | null };
  readonly parent?: PresenceNode | null;
}

// The content of each window that has not shown its first frame since it was
// shown, with what waits for that frame.
const pending = new WeakMap<object, Set<() => void>>();

// A control that stands for a window's content: the root of a component a
// window holds in a grid of its own.
const aliases = new WeakMap<object, object>();

/** Says that `control` belongs to the window whose content is `content`. */
export function aliasPresence({ control, content }: {
  control: object;
  content: object;
}) {
  aliases.set(control, content);
}

/** Holds what starts in the window of `content` until `presentPresence` says its frame is on screen. */
export function holdPresence(content: object) {
  const isHeld = pending.has(content);
  if (!isHeld) {
    pending.set(content, new Set());
  }
}

/** The window of `content` shows a frame: what waited for it starts now. */
export function presentPresence(content: object) {
  const waiting = pending.get(content);
  pending.delete(content);
  for (const onPresent of waiting ?? []) {
    onPresent();
  }
}

function heldWaitersOf(node: PresenceNode) {
  for (let current: PresenceNode | null | undefined = node; current; current = current.parent) {
    const control = current.native?.control;
    const isControl = control !== undefined && control !== null;
    if (!isControl) {
      continue;
    }

    const waiting = pending.get(aliases.get(control) ?? control);
    if (waiting !== undefined) {
      return waiting;
    }
  }

  return null;
}

/**
 * The Web Animations rule that an animation is pending until the next frame is
 * drawn: an element in a window that has not shown a frame since it was shown
 * (it is hidden, was shown in this same tick, or was never drawn) waits for it.
 *
 * @returns What stops the wait, or null when the window is on screen and `onPresent` is not called.
 */
export function waitForPresence({ node, onPresent }: {
  node: PresenceNode;
  onPresent: () => void;
}) {
  const waiting = heldWaitersOf(node);
  if (waiting === null) {
    return null;
  }

  waiting.add(onPresent);
  return () => {
    waiting.delete(onPresent);
  };
}
