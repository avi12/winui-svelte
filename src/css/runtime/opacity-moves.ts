import { readMember } from "./native-members.ts";

const OPACITY_MEMBER = "opacity";
// A move ends a rounding error away from where it was told to
const ROUNDING = 0.001;

function opacityOf(control: object) {
  return Number(
           readMember({
    target: control,
    key: OPACITY_MEMBER
  })
         );
}

function isSameOpacity({ first, second }: {
  first: number;
  second: number;
}) {
  return Math.abs(first - second) < ROUNDING;
}

/**
 * Keeps a Style in charge of an opacity that WinUI's implicit transition
 * moves. As such a move ends, WinUI writes the opacity it ended at on the
 * element as a value of its own, which wins over every later Style: the element
 * would stay as it is for good. That value is cleared before the next change.
 *
 * @param clearOwn - Clears the opacity an element has of its own.
 */
export function createOpacityMoves(clearOwn: (control: object) => void) {
  const movers = new WeakSet<object>();
  const ends = new WeakMap<object, number>();

  /** Runs a change of what an element's opacity comes from. An opacity a prop set meanwhile is left alone. */
  function change({ control, run }: {
    control: object;
    run: () => void;
  }) {
    const isTracked = movers.has(control) || ends.has(control);
    if (!isTracked) {
      run();
      return;
    }

    const before = opacityOf(control);
    const isAtEnd = isSameOpacity({
      first: ends.get(control) ?? NaN,
      second: before
    });
    if (isAtEnd) {
      clearOwn(control);
    }

    run();
    const after = opacityOf(control);
    const isMoving = !isSameOpacity({
      first: before,
      second: after
    });
    if (isMoving || isAtEnd) {
      ends.set(control, after);
    } else {
      ends.delete(control);
    }
  }

  /** Says that an element's opacity moves by WinUI's transition from now on. */
  function start(control: object) {
    movers.add(control);
  }

  /** Says that it no longer does. A move that is under way still ends. */
  function stop(control: object) {
    movers.delete(control);
  }

  return {
    change,
    start,
    stop
  };
}
