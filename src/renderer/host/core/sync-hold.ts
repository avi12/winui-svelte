import type { FragmentNode, TreeNode } from "#src/renderer/tree/tree.js";
import type { WinuiElement, WinuiNative } from "./host-types.ts";

/**
 * Holds the renderer's native syncs while a hot update swaps a component, so
 * that a structure that ends up as it was makes no native call, and a control
 * that moves from one container to another is out of the first before it is
 * put in the second. While held, `sync`, a fragment change and a removal only
 * collect; the release does them in an order that cannot fail on a control
 * that has a parent.
 */

/** What the release does with what it collected; the host gives it, so this module reaches no control. */
export interface SyncActions {
  /** Makes a control match its node. */
  readonly sync: (element: WinuiElement) => void;

  /** What takes out of a control only what it must no longer hold, for each of the elements. */
  readonly takeOutOf: (options: {
    readonly elements: readonly WinuiElement[];
    readonly fragments: Iterable<FragmentNode<WinuiNative>>;
  }) => (element: WinuiElement) => void;

  /** Tells the watcher of a mount target its first control. */
  readonly changeFragment: (fragment: FragmentNode<WinuiNative>) => void;

  /** Lets go of a subtree no one holds any more. */
  readonly release: (node: TreeNode<WinuiNative>) => void;
}

interface Held {
  readonly elements: Set<WinuiElement>;
  readonly fragments: Set<FragmentNode<WinuiNative>>;
  readonly discarded: Set<TreeNode<WinuiNative>>;
}

let held: Held | undefined;
let holds = 0;

/** Whether native syncs are held now. */
export function isSyncHeld() {
  return held !== undefined;
}

/**
 * Notes that an element's control must match its node when the hold ends.
 *
 * @param element - The element whose children or properties changed.
 * @returns Whether it was held; false when it is to sync now.
 */
export function holdSync(element: WinuiElement) {
  held?.elements.add(element);
  return held !== undefined;
}

/**
 * Notes that a mount target's children changed.
 *
 * @param fragment - The mount target.
 * @returns Whether it was held; false when it is to be told now.
 */
export function holdFragment(fragment: FragmentNode<WinuiNative>) {
  held?.fragments.add(fragment);
  return held !== undefined;
}

/**
 * Notes that a subtree was removed. It is let go of when the hold ends, unless
 * it has a parent again by then: a component moved to another place.
 *
 * @param node - The removed subtree.
 * @returns Whether it was held; false when it is to be released now.
 */
export function holdRemoval(node: TreeNode<WinuiNative>) {
  held?.discarded.add(node);
  return held !== undefined;
}

function topOf(element: WinuiElement) {
  let top: TreeNode<WinuiNative> | FragmentNode<WinuiNative> = element;
  while (top.parent !== null) {
    top = top.parent;
  }

  return top;
}

function depthOf(element: WinuiElement) {
  let depth = 0;
  for (let ancestor = element.parent; ancestor !== null; ancestor = ancestor.parent) {
    depth++;
  }

  return depth;
}

// Runs each of the release's steps for all of its subjects: one control that
// refuses what it is given must not leave the others as they were.
function createSteps() {
  const errors: unknown[] = [];
  return {
    step<Subject>({ subjects, action }: {
      readonly subjects: Iterable<Subject>;
      readonly action: (subject: Subject) => void;
    }) {
      for (const subject of subjects) {
        try {
          action(subject);
        } catch (error) {
          errors.push(error);
        }
      }
    },
    /** Throws what was thrown first. */
    end() {
      if (errors.length > 0) {
        throw errors[0];
      }
    }
  };
}

// Parents before children, so a container holds what it should before its own children are looked at.
function settle({ taken, actions }: {
  readonly taken: Held;
  readonly actions: SyncActions;
}) {
  const sorted = [...taken.elements].sort((first, second) => depthOf(first) - depthOf(second));
  const discarded: ReadonlySet<unknown> = taken.discarded;
  function isGone(element: WinuiElement) {
    return discarded.has(topOf(element));
  }

  const gone = sorted.filter(isGone);
  const live = sorted.filter(element => !isGone(element));
  const { step, end } = createSteps();
  // What a removed subtree held goes first: its controls leave their containers
  step({
    subjects: gone,
    action: actions.sync
  });
  // A control that moved from one container to another is out of the first before the second takes it
  step({
    subjects: live,
    action: actions.takeOutOf({
      elements: live,
      fragments: taken.fragments
    })
  });
  // A mount target's old root leaves its place before a panel of the new one takes it
  step({
    subjects: taken.fragments,
    action: actions.changeFragment
  });
  step({
    subjects: live,
    action: actions.sync
  });
  step({
    subjects: [...taken.discarded].filter(({ parent }) => parent === null),
    action: actions.release
  });
  end();
}

/**
 * Starts holding native syncs. Holds nest: the syncs are done when the
 * outermost one is released.
 *
 * @param actions - What the release does with what it collected.
 * @returns The release; calling it twice does nothing the second time.
 */
export function holdSyncs(actions: SyncActions) {
  holds++;
  held ??= {
    elements: new Set(),
    fragments: new Set(),
    discarded: new Set()
  };
  let isReleased = false;
  return function releaseHold() {
    if (isReleased) {
      return;
    }

    isReleased = true;
    holds--;
    const taken = held;
    const isStillHeld = holds > 0 || taken === undefined;
    if (isStillHeld) {
      return;
    }

    held = undefined;
    settle({
      taken,
      actions
    });
  };
}
