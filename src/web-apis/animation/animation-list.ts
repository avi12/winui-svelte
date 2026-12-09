import { endTime, progressAt } from "#src/renderer/host/animation/animation-timing.js";
import type { ElementAnimationHandle } from "#src/renderer/host/animation/element-animation.js";
import { PlayState } from "#src/renderer/host/animation/element-animation.js";
import { ElementNode, NodeType } from "#src/renderer/tree/dom.js";

// What `getAnimations()` lists: the web's "relevant" animations, which are
// those still to play or still showing something (a `fill`), in the order they
// were made.

// Whether an animation is current (playing, or still ahead of where it is
// heading) or in effect, as the web defines both.
function isRelevant(handle: ElementAnimationHandle | null) {
  const time = handle?.currentTime ?? null;
  const isIdle = handle === null || time === null;
  if (isIdle) {
    return false;
  }

  const { timing, playState, playbackRate } = handle;
  const isInEffect = progressAt({
    timing,
    time
  }) !== null;
  const isAhead = playbackRate < 0 ? time > 0 : time < endTime(timing);
  return isInEffect || playState !== PlayState.FINISHED && isAhead;
}

/** What the list needs of an animation. */
export interface ListedAnimation {
  /** Its place in the order the animations were made. */
  readonly order: number;
  /** The engine's animation underneath, or null before it has one. */
  readonly handle: ElementAnimationHandle | null;
  /** The element it acts on. */
  readonly target: object | null;
  cancel(): void;
}

/**
 * Whether the element is part of a mounted tree: its topmost ancestor is the
 * fragment a component was mounted on, not an element taken out of it.
 *
 * @param target - The element an animation acts on.
 * @returns True when `document.getAnimations()` counts it.
 */
export function isInDocument(target: object | null) {
  if (!(target instanceof ElementNode)) {
    return false;
  }

  let node = target.parent;
  while (node?.parent) {
    node = node.parent;
  }

  return node?.type === NodeType.FRAGMENT;
}

/**
 * Holds the animations that are relevant, and only those, so one that has
 * ended with nothing to show is not kept alive.
 *
 * @returns The list.
 */
export function createAnimationList<Listed extends ListedAnimation>() {
  const kept = new Set<Listed>();
  return {
    /** Takes the animation in or lets it go, as its state now says. */
    update(animation: Listed) {
      if (isRelevant(animation.handle)) {
        kept.add(animation);
        return;
      }

      kept.delete(animation);
    },
    /** The relevant animations of the targets asked for, oldest first. */
    list(isWanted: (target: object | null) => boolean) {
      return [...kept]
        .filter(animation => isWanted(animation.target) && isRelevant(animation.handle))
        .toSorted((first, second) => first.order - second.order);
    },
    /** Cancels what is still held. */
    cancelAll() {
      for (const animation of kept) {
        animation.cancel();
      }

      kept.clear();
    }
  };
}
