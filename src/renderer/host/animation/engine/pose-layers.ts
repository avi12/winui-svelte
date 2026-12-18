import type { Pose, PoseValue , readKeyframe } from "#src/renderer/host/animation/keyframes.js";
import { isPose } from "./motion-types.ts";
import type { Layer, MotionControl, MotionState, Target } from "./motion-types.ts";
import { capitalized, controlOf, copyVector, fieldAccesses, numberOf, SIDES } from "./field-access.ts";
import { PoseField } from "#src/renderer/host/animation/keyframes.js";
import type { Side } from "./field-access.ts";
import { read } from "#src/renderer/host/values/reflect.js";

const DEFAULT_ORIGIN = 0.5;

function filterPose({ pose, isKept }: {
  pose: Pose;
  isKept: (field: string) => boolean;
}) {
  const kept = Object.fromEntries(Object.entries(pose).filter(([field]) => isKept(field)));
  return isPose(kept) ? kept : {};
}

// What the control holds now of these fields (those it has).
function poseOf({ control, fields }: {
  control: MotionControl;
  fields: ReadonlySet<string>;
}) {
  const entries = [...fields].flatMap(field => {
    const value = fieldAccesses.get(field)?.read(control);
    return value === undefined ? [] : [[field, value]];
  });
  const pose = Object.fromEntries(entries);
  return isPose(pose) ? pose : {};
}

function writePose({ target, pose, composed }: {
  target: Target;
  pose: Pose;
  composed: ReadonlyMap<string, () => void>;
}) {
  for (const [field, value] of Object.entries(pose)) {
    const isSet = value !== undefined && !composed.has(field);
    if (isSet) {
      fieldAccesses.get(field)?.write({
        target,
        value
      });
    }
  }
}

function touchedBy(layers: Layer[]) {
  const fields = new Set<string>();
  for (const layer of layers) {
    for (const field of layer.fields) {
      fields.add(field);
    }
  }

  return fields;
}

function isCentering(fields: ReadonlySet<string>) {
  return fields.has(PoseField.SCALE) || fields.has(PoseField.ROTATION);
}

// WinUI scales and rotates about the CenterPoint (the corner, by default),
// CSS about the transform origin (the middle, by default).
function centerOf({ control, origin }: {
  control: MotionControl;
  origin: PoseValue | undefined;
}) {
  const fraction = typeof origin === "object" ? origin : {
    x: DEFAULT_ORIGIN,
    y: DEFAULT_ORIGIN
  };
  return {
    x: control.actualSize.x * fraction.x,
    y: control.actualSize.y * fraction.y,
    z: 0
  };
}

/** Adds a layer to an element. */
export function addLayer({ state, layer }: {
  state: MotionState;
  layer: Layer;
}) {
  const control = controlOf(state);
  const isControlMade = control !== null;
  if (isControlMade) {
    const held = touchedBy(state.layers);
    Object.assign(
      state.base, poseOf({
        control,
        fields: new Set([...layer.fields].filter(field => !held.has(field) && !(field in state.base)))
      })
    );
    const isCenterFree = state.baseCenter === null && isCentering(layer.fields);
    if (isCenterFree) {
      state.baseCenter = copyVector(control.centerPoint);
    }
  }

  const iLater = state.layers.findIndex(other => other.order > layer.order);
  state.layers.splice(iLater < 0 ? state.layers.length : iLater, 0, layer);
}

// The control shows what the newest animation of each field says, and what
// it held before the first one for a field no animation names any more.
/** Writes the element's layers to its control. */
export function render(state: MotionState) {
  const control = controlOf(state);
  const isControlGone = control === null;
  if (isControlGone) {
    return;
  }

  const shown: Pose = { ...state.base };
  for (const layer of state.layers) {
    Object.assign(shown, layer.sample(shown));
  }

  writePose({
    target: {
      control,
      createDashes: state.createDashes,
      setBlur: state.setBlur
    },
    pose: shown,
    composed: state.composed
  });
  const touched = touchedBy(state.layers);
  state.base = filterPose({
    pose: state.base,
    isKept: field => touched.has(field)
  });

  if (isCentering(touched)) {
    control.centerPoint = centerOf({
      control,
      origin: shown.origin
    });
    return;
  }

  const { baseCenter } = state;
  const isCenterMoved = baseCenter !== null;
  if (isCenterMoved) {
    control.centerPoint = baseCenter;
    state.baseCenter = null;
  }
}

// Svelte cancels an animation just before it makes the next one: with none
// left, the control gets what it held only at the end of the frame, if no
// animation has come by then, so it never flashes its own values in between.
/** Removes a layer and restores what it touched. */
export function removeLayer({ state, layer, restoreLater }: {
  state: MotionState;
  layer: Layer;
  restoreLater: (state: MotionState) => void;
}) {
  const iLayer = state.layers.indexOf(layer);
  const isLayered = iLayer >= 0;
  if (!isLayered) {
    return;
  }

  state.layers.splice(iLayer, 1);

  const isEmptied = state.layers.length === 0;
  if (isEmptied) {
    restoreLater(state);
    return;
  }

  render(state);
}

// The CSS property of each side of a box, and the Thickness and side that hold it.
const BOX_STYLES = SIDES.flatMap(side => [
  [`margin${capitalized(side)}`, "margin", side],
  [`padding${capitalized(side)}`, "padding", side],
  [`border${capitalized(side)}Width`, "borderThickness", side]
] satisfies [string, string, Side][]);

// What the page reads of a control's box, in pixels, as the CSS property says it.
/** The box properties of a control as computed style. */
export function boxStyleOf(control: MotionControl) {
  return Object.fromEntries(BOX_STYLES.map(([name, property, side]) => [name, `${numberOf(read(read(control, property), side)) ?? 0}px`]));
}

// A reading with the blur taken out, and `filter` named unsupported when it had one.
/** A reading without its blur. */
export function withoutBlur(reading: ReturnType<typeof readKeyframe>) {
  const isBlurred = PoseField.BLUR in reading.pose;
  if (!isBlurred) {
    return reading;
  }

  return {
    pose: filterPose({
      pose: reading.pose,
      isKept: field => field !== PoseField.BLUR
    }),
    unsupported: [...reading.unsupported, "filter"]
  };
}
