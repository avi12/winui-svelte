import { IDENTITY, matrixStruct } from "./matrix.ts";
import { placedMatrix, placementText, SolidTarget, translationText, visualText } from "./solid-placement.ts";
import type { VisualPlacement } from "./solid-placement.ts";
import { resolvedLength } from "./solid-steps.ts";
import type { TranslateStep } from "./solid-steps.ts";
import type { WriteContext, WriteHandler } from "#src/css/translate/engine/property-kit.js";
import { AXIS_SEPARATOR, type ElementSize, followSize } from "#src/css/translate/transform/transform-origin.js";

/** What a window does for a hidden back face: the seam of its write handler, so it runs under `node --test`. */
export interface SolidHost {
  /** Places the control's visual and hides its back; returns what puts it back. */
  placeVisual(input: {
    control: object;
    placement: VisualPlacement;
  }): () => void;
}

const RESTING = {
  x: 0,
  y: 0,
  z: 0
};
const RESTING_AXIS = {
  x: 0,
  y: 0,
  z: 1
};

function placeMatrix({ native, control, value }: WriteContext) {
  const placement = placementText.read(value);
  const isUnknown = placement === null;
  if (isUnknown) {
    return null;
  }

  const unfollow = followSize({
    context: {
      native,
      control
    },
    place(size) {
      native.assign(control, {
        transformMatrix: matrixStruct(
          placedMatrix({
            placement,
            size
          })
        )
      });
    }
  });
  return () => {
    unfollow();
    native.assign(control, { transformMatrix: matrixStruct(IDENTITY) });
  };
}

function translationOf({ step, size }: {
  step: TranslateStep;
  size: ElementSize;
}) {
  return {
    x: resolvedLength({
      length: step.x,
      whole: size.width
    }),
    y: resolvedLength({
      length: step.y,
      whole: size.height
    }),
    z: step.z
  };
}

// A translation in percent of the element's size. A change of the rules is
// animated by the element's transition; one of its size, which changes no value
// in CSS, is not.
function placeTranslation({ native, control, value }: WriteContext) {
  const step = translationText.read(value);
  const isUnknown = step === null;
  if (isUnknown) {
    return null;
  }

  let isPlaced = false;
  const unfollow = followSize({
    context: {
      native,
      control
    },
    place(size) {
      const translation = translationOf({
        step,
        size
      });
      const isResize = isPlaced;
      isPlaced = true;

      if (!isResize) {
        native.assign(control, { translation });
        return;
      }

      const translationTransition = native.read({
        control,
        property: "translationTransition"
      }) ?? null;
      native.assign(control, { translationTransition: null });
      native.assign(control, { translation });
      native.assign(control, { translationTransition });
    }
  });
  return () => {
    unfollow();
    native.assign(control, { translation: RESTING });
  };
}

// The axis each control turns about now: a turn that runs back to 0 keeps the one it went out by.
const axes = new WeakMap<object, string>();

function turnAbout({ native, control, value }: WriteContext) {
  const [x = 0, y = 0, depth = 1] = value.split(AXIS_SEPARATOR).map(Number);
  axes.set(control, value);
  native.assign(control, {
    rotationAxis: {
      x,
      y,
      z: depth
    }
  });
  return () => {
    axes.delete(control);
    setTimeout(() => {
      const angle = Number(
        native.read({
          control,
          property: "rotation"
        }) ?? 0
      );
      const isTurnedFlat = !axes.has(control) && angle !== 0;
      if (isTurnedFlat) {
        native.assign(control, { rotationAxis: RESTING_AXIS });
      }
    });
  };
}

/** The handlers of this module's writes; only the hidden back face needs a window's `host`. */
export function solidWrites(host: SolidHost | undefined) {
  return {
    [SolidTarget.MATRIX]: placeMatrix,
    [SolidTarget.TRANSLATION]: placeTranslation,
    [SolidTarget.AXIS]: turnAbout,
    [SolidTarget.VISUAL]({ control, value }) {
      const placement = visualText.read(value);
      const isPlaceable = host !== undefined && placement !== null;
      return isPlaceable ? host.placeVisual({
        control,
        placement
      }) : null;
    }
  } satisfies Record<string, WriteHandler>;
}
