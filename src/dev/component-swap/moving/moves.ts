import { readsSameContexts, renewContexts } from "./context-reads.ts";
import { childrenOf, effectsOf, linkBefore, moveToBoundary, nodesOf, replaceBounds, unlink } from "./effect-tree.ts";
import type { RowRoots } from "./row-roots.ts";
import type { Unwell } from "./unwell.ts";
import type { RenderedNode, SvelteInternals } from "#src/dev/component-swap/internals.js";
import { moveToOwner } from "#src/dev/component-swap/records.js";
import type { ComponentRecord, Effect } from "#src/dev/component-swap/records.js";
import type { Claim, ComponentContext, LeavingBranch } from "#src/dev/component-swap/slot.js";

// A component written in a saved one is not made again: the live instance,
// its effects and its nodes, moves to where the new version renders it, and
// its props object stands for the new version's props from then on.
//
// What a move takes apart is kept until the swap ends, so a version that
// throws late (inside the content of a moved component) is undone by moving
// everything back: a branch another replaces waits for the end, and comes back
// when the block that shows it runs again with the old props.

interface Move {
  readonly record: ComponentRecord;
  readonly undo: () => void;
}

/** How many claims and moves there were, to undo what came after. */
export interface MovesMark {
  readonly claims: number;
  readonly done: number;
}

/**
 * The moves of one swap.
 *
 * @param options - The Svelte runtime, the rows of the lists, and whether an effect is the one a component's versions are mounted in.
 */
export function createMoves({ svelte, rows, unwell }: {
  readonly svelte: SvelteInternals;
  readonly rows: RowRoots;
  readonly unwell: Unwell;
}) {
  const claims: Claim[] = [];
  const done: Move[] = [];
  const unsettled: Effect[] = [];
  // The components saved with the one that is swapped: their own new versions come last
  const saved: Effect[] = [];
  const marks: RenderedNode[] = [];
  let leaving: LeavingBranch[] = [];
  // What a block that renders again showed: its new content takes over what is live in it
  let replaced: readonly Effect[] = [];
  let isUndoing = false;
  let isEnded = false;
  const { flags } = svelte;

  function isGone({ f: state }: Effect) {
    return (state & flags.DESTROYED) !== 0;
  }

  function isPaused({ f: state }: Effect) {
    return (state & flags.INERT) !== 0;
  }

  function isBranch({ f: state }: Effect) {
    return (state & flags.BRANCH_EFFECT) !== 0;
  }

  // Something in the component was about to run before it moved: the branches
  // around its new place let Svelte through to it.
  function openPath(block: Effect) {
    const isPending = (block.f & flags.CLEAN) === 0 || childrenOf(block).some(effect => isBranch(effect) && (effect.f & flags.CLEAN) === 0);
    for (let effect = isPending ? block.parent : null; effect !== null && !unwell.isHost(effect); effect = effect.parent) {
      effect.f &= isBranch(effect) ? ~flags.CLEAN : effect.f;
    }
  }

  // The effects of the wrapper itself were made in the parent's context.
  function setContext({ record, block, context }: Pick<Claim, "record" | "block" | "context">) {
    const before = block.ctx;
    const branches = childrenOf(block);
    for (const effect of [block, ...branches, ...branches.flatMap(childrenOf)]) {
      if (effect.ctx === before) {
        effect.ctx = context;
      }
    }

    if (record.context !== undefined) {
      record.context.p = context;
    }

    renewContexts({
      effects: () => effectsOf(block),
      before,
      after: context
    });
  }

  // Moves a component, and gives where it was; a comment holds the place of its nodes there.
  function relocate({ record, block, parent, anchor, context, written, place, props, iSibling, next = null }: Claim) {
    const { child: { live, setAnchor } } = record;
    const before = {
      parent: block.parent,
      next: block.next,
      context: block.ctx,
      written: svelte.writtenOf(block),
      props: live.current
    };
    const nodes = nodesOf(block);
    const mark = svelte.comment();
    marks.push(mark);
    nodes[0]?.before(mark);
    const restoreBounds = replaceBounds({
      from: block.parent,
      nodes: new Set(nodes),
      mark
    });
    for (const node of nodes) {
      anchor.before(node);
    }

    unlink(block);
    const isNextThere = next !== null && next.parent === parent && !isGone(next);
    linkBefore({
      effect: block,
      parent,
      next: isNextThere ? next : null
    });
    moveToBoundary({
      effect: block,
      boundary: parent.b
    });
    svelte.rewrite({
      effect: block,
      parent,
      written
    });
    setContext({
      record,
      block,
      context
    });
    setAnchor(anchor);
    const owned = moveToOwner({
      record,
      place,
      iSibling
    });
    openPath(block);
    live.repoint(props);
    // A version that could not mount may have waited for these very props
    const isRetried = unwell.isBehind(record.child) && !isUndoing;
    (isRetried ? saved : unsettled).push(block);
    return {
      mark,
      restoreBounds,
      before: {
        ...before,
        ...owned
      }
    };
  }

  function move(claim: Claim) {
    const { record, block, place } = claim;
    const { mark, restoreBounds, before } = relocate(claim);
    place?.owner.claimed.delete(record);
    done.push({
      record,
      undo() {
        const { parent } = before;
        const isParentGone = parent === null || isGone(parent);
        if (!isParentGone) {
          relocate({
            ...before,
            // It may have been saved too, and be another version by now
            record: record.child.record ?? record,
            block,
            parent,
            anchor: mark
          });
          restoreBounds();
        }
      }
    });
  }

  function moveClaimed() {
    for (const claim of claims.splice(0)) {
      // A boundary took down the content that was to have it
      if (isGone(claim.parent)) {
        claim.place?.owner.claimed.delete(claim.record);
        continue;
      }

      move(claim);
    }
  }

  function renderAgain(block: Effect) {
    const outer = replaced;
    replaced = isUndoing ? [] : childrenOf(block);
    try {
      svelte.updateEffect(block);
      moveClaimed();
    } finally {
      replaced = outer;
    }
  }

  // Runs what renders the props that changed: a moved component shows the new
  // version's snippets, and so claims what is in them, before the old go, and
  // what throws there is thrown before the new version is there to stay. The
  // old version of a component that was saved too must not see its new props.
  function runBlocks(effect: Effect) {
    const isSaved = unwell.isHost(effect) && svelte.isDirty(effect);
    if (isSaved) {
      saved.push(effect);
      return;
    }

    for (let child = effect.first; child !== null; child = child.next) {
      if (isPaused(child)) {
        continue;
      }

      const isDue = (child.f & (flags.BLOCK_EFFECT | flags.RENDER_EFFECT)) !== 0 && !unwell.isHost(child) && svelte.isDirty(child);
      if (isDue) {
        renderAgain(child);
      }

      runBlocks(child);
    }

    for (const root of rows.rootsIn(effect)) {
      runBlocks(root);
    }
  }

  function settleBlocks() {
    for (let block = unsettled.shift(); block !== undefined; block = unsettled.shift()) {
      runBlocks(block);
    }
  }

  // A saved component that fails keeps its old version, which gets its new props here
  function settleSaved() {
    for (let block = saved.shift(); block !== undefined; block = saved.shift()) {
      if (!isGone(block)) {
        svelte.updateEffect(block);
        runBlocks(block);
        settleBlocks();
      }
    }
  }

  function dropClaims({ claims: count }: Pick<MovesMark, "claims">) {
    for (const { record, place } of claims.splice(count)) {
      place?.owner.claimed.delete(record);
    }
  }

  return {
    /** Whether an effect is what a block showed that renders again now. */
    isReplaced: (effect: Effect) => replaced.includes(effect),
    /** The live components that moved. */
    get moved() {
      return done.map(({ record }) => record);
    },
    /** Where the moves are now, for `dropClaims` and `undo`. */
    mark() {
      const mark: MovesMark = {
        claims: claims.length,
        done: done.length
      };
      return mark;
    },
    /**
     * Whether a live component can go on where the new version renders one:
     * the same component, with props it can follow and with the contexts it
     * read. One that cannot is made again.
     */
    canMove({ record, current, props, context }: {
      readonly record: ComponentRecord;
      readonly current: object;
      readonly props: object;
      readonly context: ComponentContext | null;
    }) {
      const { child: { block, current: ownCurrent, live }, isLive } = record;
      const isPlaced = isLive && block !== undefined && !isGone(block) && !isPaused(block);
      const isMovable = isPlaced && !isUndoing && ownCurrent === current && live.canTake(props);
      return isMovable && readsSameContexts({
        record,
        context
      });
    },
    /** Notes that a live component goes where the new version renders it; it moves once that version is made. */
    claim(claim: Claim) {
      claims.push(claim);
    },
    /** Forgets the claims made since a mark: the version that made them is gone. */
    dropClaims,
    /** Moves what was claimed, and what the content of the moved components claims in turn. */
    settle() {
      moveClaimed();
      settleBlocks();
      settleSaved();
    },
    /** Moves everything since a mark back, and has the moved components show the old content again. */
    undo(mark: MovesMark) {
      dropClaims(mark);
      unsettled.length = 0;
      saved.length = 0;
      isUndoing = true;
      const left = leaving;
      leaving = [];
      for (const { undo } of done.splice(mark.done).reverse()) {
        undo();
      }

      settleBlocks();
      // Svelte comes to those on its own, once the version on screen is back
      saved.length = 0;
      // A block that changed for a reason of its own does not show the branch again
      for (const { effect, destroy } of left) {
        if (isPaused(effect)) {
          destroy();
        }
      }

      isUndoing = false;
    },
    /** What the slot's `leaving` does during the swap: the branch goes when the swap ends well. */
    leave(branch: LeavingBranch) {
      moveClaimed();
      return isUndoing ? undefined : () => {
        // A transition may end after the swap
        if (isEnded) {
          branch.destroy();
          return;
        }

        leaving.push(branch);
      };
    },
    /** The new version stays: the branches it replaced go. */
    finish() {
      for (const { destroy } of leaving.splice(0)) {
        destroy();
      }
    },
    /** The swap ended, either way. */
    end() {
      isEnded = true;
      for (const mark of marks.splice(0)) {
        mark.remove();
      }
    }
  };
}
