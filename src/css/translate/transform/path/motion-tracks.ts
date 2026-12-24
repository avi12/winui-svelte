import { type OffsetGeometry, offsetPose, type OffsetStyle } from "./offset-placement.ts";
import type { RouteDistance } from "./route.ts";
import type { Track, TrackFrame } from "#src/css/translate/animation/animation-tracks.js";
import { easedProgress } from "#src/css/translate/animation/eased-progress.js";
import { LINEAR, parseEasing } from "#src/css/translate/animation/easing.js";
import { TrackKind } from "#src/css/translate/animation/tracks/track-kind.js";
import { OFFSET_DISTANCE } from "#src/css/translate/animation/tracks/track-values.js";
import { targetOfComponent } from "#src/css/translate/animation/tracks/transform-values.js";

// An animated `offset-distance` as what a Storyboard can run: the move and the
// turn along the path at moments close enough together to look like one motion,
// each a straight step from the one before. The timing function decides which
// distance each moment is at, so the steps themselves are even.

const FRAME_MILLISECONDS = 33;
const MOST_STEPS = 120;
const FEWEST_STEPS = 12;
const FULL_TURN = 360;
const HALF_TURN = 180;
const LINEAR_TEXT = "linear";

function distanceOf({ value, share = 0 }: TrackFrame) {
  return {
    pixels: Number(value),
    fraction: share
  } satisfies RouteDistance;
}

// The moments of an interval between two keyframes, the first left to the interval before.
function momentsBetween({ from, to, easing, durationMs }: {
  from: TrackFrame;
  to: TrackFrame;
  easing: string;
  durationMs: number;
}) {
  const span = to.offset - from.offset;
  const count = Math.min(MOST_STEPS, Math.max(FEWEST_STEPS, Math.ceil(span * durationMs / FRAME_MILLISECONDS)));
  const curve = parseEasing(from.easing ?? easing) ?? LINEAR;
  const start = distanceOf(from);
  const end = distanceOf(to);
  return Array.from({ length: count }, (_unused, i) => {
    const time = (i + 1) / count;
    const progress = easedProgress({
      easing: curve,
      progress: time
    });
    return {
      offset: from.offset + span * time,
      distance: {
        pixels: start.pixels + (end.pixels - start.pixels) * progress,
        fraction: start.fraction + (end.fraction - start.fraction) * progress
      } satisfies RouteDistance
    };
  });
}

// A keyframe left out at either end is the element's own distance.
function withEnds({ frames, own }: {
  frames: readonly TrackFrame[];
  own: RouteDistance;
}) {
  const [first] = frames;
  const last = frames.at(-1);
  function end(offset: number) {
    return {
      offset,
      value: own.pixels,
      share: own.fraction,
      easing: null
    } satisfies TrackFrame;
  }

  const isStartMissing = first === undefined || first.offset > 0;
  const isEndMissing = last === undefined || last.offset < 1;
  return [...isStartMissing ? [end(0)] : [], ...frames, ...isEndMissing ? [end(1)] : []];
}

// The turns one after another the short way round, so that a turn past 360 degrees does not spin back.
function unwound(degrees: readonly number[]) {
  const turns: number[] = [];
  for (const each of degrees) {
    const before = turns.at(-1) ?? each;
    const turn = ((each - before) % FULL_TURN + FULL_TURN + HALF_TURN) % FULL_TURN - HALF_TURN;
    turns.push(before + turn);
  }

  return turns;
}

function componentTrack({ name, offsets, values }: {
  name: string;
  offsets: readonly number[];
  values: readonly number[];
}) {
  return {
    target: targetOfComponent(name),
    kind: TrackKind.DOUBLE,
    brush: null,
    isTransform: true,
    frames: offsets.map((offset, i) => ({
      offset,
      value: values[i] ?? 0,
      easing: LINEAR_TEXT
    }))
  } satisfies Track;
}

/** The tracks with every `offset-distance` as moves and turns along the path. */
export function tracksAlong({ style, geometry, tracks, easing, durationMs }: {
  style: OffsetStyle;
  geometry: OffsetGeometry;
  tracks: readonly Track[];
  easing: string;
  durationMs: number;
}) {
  return tracks.flatMap(track => {
    const isDistance = track.target === OFFSET_DISTANCE;
    if (!isDistance) {
      return [track];
    }

    const frames = withEnds({
      frames: track.frames,
      own: style.distance
    });
    const [first] = frames;
    const moments = [
      ...first === undefined ? [] : [{
        offset: first.offset,
        distance: distanceOf(first)
      }],
      ...frames.slice(1).flatMap((to, i) => {
        const from = frames[i];
        return from === undefined ? [] : momentsBetween({
          from,
          to,
          easing,
          durationMs
        });
      })
    ];
    const poses = moments.map(({ distance }) => offsetPose({
      style,
      geometry,
      distance
    }));
    const offsets = moments.map(({ offset }) => offset);
    return [
      componentTrack({
        name: "TranslateX",
        offsets,
        values: poses.map(({ x }) => x)
      }),
      componentTrack({
        name: "TranslateY",
        offsets,
        values: poses.map(({ y }) => y)
      }),
      componentTrack({
        name: "Rotation",
        offsets,
        values: unwound(poses.map(({ degrees }) => degrees))
      })
    ];
  });
}
