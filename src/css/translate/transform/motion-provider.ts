import type { Track } from "#src/css/translate/animation/animation-tracks.js";
import type { GroupInput, WriteContext } from "#src/css/translate/engine/property-kit.js";

// How the animations and the motion path module (transform/path) meet: a
// keyframe's `offset-distance` is a place on the element's path, which only that
// module, imported by a sheet that has a path, turns into a move and a turn.

/** What the motion path module does for an animation. */
export interface MotionPath {
  /** The write value of the path an element moves along, or null without one. */
  pathOf(input: GroupInput): string | null;
  /** The tracks of an animation with its distances as the moves and turns along the path, where the element is now. */
  tracksAlong(input: {
    context: WriteContext;
    path: string;
    tracks: readonly Track[];
    easing: string;
    durationMs: number;
  }): readonly Track[];
  /** Where the element is on its path when no animation moves it, as the components of a CompositeTransform. */
  restingAlong(input: {
    context: WriteContext;
    path: string;
  }): readonly (readonly [string, number])[];
  /** The point of the element that is on the path, as the `origin` write spells it. */
  anchorOf(path: string): string;
}

let provided: MotionPath | null = null;

/** Gives the animations the module that moves elements along a path. */
export function provideMotionPath(motionPath: MotionPath) {
  provided = motionPath;
}

/** The motion path module, or null where no sheet has a path. */
export function motionPathModule() {
  return provided;
}
