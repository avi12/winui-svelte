import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { VisualHost } from "#src/css/translate/paint/visual-effect-properties.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { parseClipPath, readClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { CORNER_SHAPE_MEMBERS, lowerCornerShape } from "./corner-shape-properties.ts";

// `clip-path` and `corner-shape`: the Composition clip of the element's visual
// (a CompositionGeometricClip: UIElement.Clip takes only a RectangleGeometry).
// A visual has one clip, so they are one group.

const CLIP_PATH = "clip-path";
const CLIP_TARGET = "clip-shape";

/** The members the clip group is lowered from. */
export const CLIP_MEMBERS = [CLIP_PATH, ...CORNER_SHAPE_MEMBERS];

function clipWrite(shape: ClipShape) {
  return {
    kind: OUTPUT_WRITE,
    target: CLIP_TARGET,
    value: JSON.stringify(shape)
  } satisfies Output;
}

function readPath(input: GroupInput) {
  const reader = input.readers.get(CLIP_PATH);
  const isUnset = reader === undefined;
  if (isUnset) {
    return null;
  }

  const result = parseClipPath(reader.declaration.value);
  if (!result.isValid) {
    reader.error(`${CLIP_PATH}: ${result.reason}`);
    return null;
  }

  return result.shape;
}

function lowerClip(input: GroupInput) {
  const path = readPath(input);
  const corners = lowerCornerShape(input);
  const cut = corners?.shape ?? null;
  const isContested = path !== null && cut !== null;
  if (isContested) {
    input.readers.get(CLIP_PATH)?.warn(`${CLIP_PATH}: an element has one clip, so its corner-shape is not drawn; put the clip on a parent`);
  }

  const shape = path ?? cut;
  return [
    ...corners?.setters ?? [],
    ...shape === null ? [] : [clipWrite(shape)]
  ];
}

/**
 * The property group of `clip-path` and `corner-shape`. Apart from the built-in
 * groups, so a window whose sheets have none carries none of it (and none of
 * Win2D). `host` is what clips: the window's is `winui-svelte/css/clip`'s; the
 * build needs none.
 */
export function clipGroups(host?: VisualHost) {
  return [{
    members: CLIP_MEMBERS,
    lower: lowerClip,
    writes: {
      [CLIP_TARGET]({ control, value }) {
        const isHostMissing = host === undefined;
        if (isHostMissing) {
          return null;
        }

        host.setClip({
          control,
          shape: readClipShape(value)
        });
        return () => host.setClip({
          control,
          shape: null
        });
      }
    }
  }] satisfies PropertyGroup[];
}
