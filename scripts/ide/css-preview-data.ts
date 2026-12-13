import type { IdeData } from "./ide-data.ts";
import { resourceData } from "./resource-data.ts";
import { EasingCurveKind, easingKeywords, parseEasing } from "#src/css/translate/animation/easing.js";
import { CURSOR_SHAPES, cursorsWinuiLacks } from "#src/css/translate/state/cursor-properties.js";
import { unsupportedReasonEntries } from "#src/css/translate/shorthand/unsupported-properties.js";

// The tables the CSS previews of both editors draw: the named easings, the
// shadow depths WinUI uses and the properties that have no WinUI meaning.

// A ThemeShadow draws from how far the element is lifted: 16 for a card and 32
// for a flyout (surface-properties.ts), 4 for a raised control and 128 for a dialog.
const SHADOW_DEPTHS = [
  {
    depth: 4,
    use: "a raised control"
  },
  {
    depth: 16,
    use: "a card"
  },
  {
    depth: 32,
    use: "a flyout"
  },
  {
    depth: 128,
    use: "a dialog"
  }
];

/** The easing keywords as the editors draw them: a bezier's control points or a steps function. */
export function easingData() {
  return easingKeywords().flatMap<IdeData["easings"][number]>(name => {
    const easing = parseEasing(name);
    const isUnknown = easing === null;
    if (isUnknown) {
      return [];
    }

    const isSteps = easing.kind === EasingCurveKind.STEPS;
    if (isSteps) {
      return [{
        name,
        kind: easing.kind,
        count: easing.count,
        jump: easing.jump
      }];
    }

    return [{
      name,
      kind: easing.kind,
      points: [easing.x1, easing.y1, easing.x2, easing.y2]
    }];
  });
}

/** The shadow depths with what each is for, shallow to deep. */
export function shadowDepthData() {
  return SHADOW_DEPTHS;
}

/** The `cursor` keywords with the WinUI cursor shape each shows, in keyword order: the previews draw the shape. */
export function cursorData() {
  return [...CURSOR_SHAPES].map(([name, shape]) => ({
    name,
    shape
  })).toSorted((left, right) => left.name.localeCompare(right.name));
}

/** The `cursor` keywords WinUI cannot show, each with the standard keyword it spells, in keyword order. */
export function lackingCursorData() {
  return [...cursorsWinuiLacks()].map(([name, spells]) => ({
    name,
    spells
  })).toSorted((left, right) => left.name.localeCompare(right.name));
}

/** The properties without a WinUI meaning and the reason, in name order. */
export function unsupportedPropertyData() {
  return unsupportedReasonEntries().map(([name, reason]) => ({
    name,
    reason
  }));
}

// The Backdrop values and the resource whose color the material shows on a
// window: the acrylics are translucent, so they show the base the light and
// dark grounds have.
const MATERIALS = [
  {
    name: "mica",
    resource: "SolidBackgroundFillColorBase",
    isTranslucent: false
  },
  {
    name: "micaAlt",
    resource: "SolidBackgroundFillColorBaseAlt",
    isTranslucent: false
  },
  {
    name: "acrylic",
    resource: "SolidBackgroundFillColorBase",
    isTranslucent: true
  },
  {
    name: "acrylicBase",
    resource: "SolidBackgroundFillColorBase",
    isTranslucent: true
  },
  {
    name: "acrylicThin",
    resource: "SolidBackgroundFillColorBase",
    isTranslucent: true
  }
];

/** The window materials with the light and dark color each shows, from the resources. */
export function materialData() {
  const resources = resourceData();
  return MATERIALS.map(({ name, resource, isTranslucent }) => {
    const found = resources.find(candidate => candidate.name === resource);
    const light = found?.light;
    const dark = found?.dark;
    const hasNoColors = light === undefined || dark === undefined;
    if (hasNoColors) {
      throw new Error(`the resource ${resource} of the material ${name} has no light and dark color`);
    }

    return {
      name,
      light,
      dark,
      isTranslucent
    };
  });
}
