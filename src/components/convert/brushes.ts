import { Application, Brush, PropertyValue, SolidColorBrush } from "#src/components/generated/bindings.js";
import type { BrushInput } from "./input-types.ts";
import { parseColor } from "#src/components/values/values.js";
import { call } from "#src/renderer/host/values/reflect.js";

function isBrush(value: object): value is Brush {
  return value instanceof Brush;
}

/**
 * A color makes a solid brush; any other string names a theme resource of the
 * application, which holds the brush.
 */
export function brushOf(input: BrushInput) {
  const isBrushValue = typeof input === "object";
  if (isBrushValue) {
    return input;
  }

  const color = parseColor(input);
  const isColor = color !== null;
  if (isColor) {
    return new SolidColorBrush(color);
  }

  const resources = Application.current.resources;
  const key = PropertyValue.createString(input);
  const isResource = resources.hasKey(key);
  if (!isResource) {
    throw new TypeError(`"${input}" is neither a color nor a resource the application holds`);
  }

  return brushResource({
    found: resources.lookup(key),
    name: input
  });
}

// What `projectAs` calls on the class, reached from the class itself: an
// import of projectAs would add a module to every app that sets a brush.
const PROJECT_BORROWED = "_fromNativeBorrowed";

// A dictionary hands a resource back as a bare WinRT object, whatever it is
// (a ThemeBrush key included): it is a brush when it answers as one.
function brushResource({ found, name }: {
  found: unknown;
  name: string;
}) {
  const isObject = typeof found === "object" && found !== null;
  if (!isObject) {
    throw new TypeError(`the resource "${name}" is not a brush`);
  }

  const isProjected = isBrush(found);
  if (isProjected) {
    return found;
  }

  try {
    const projected = call(Brush, PROJECT_BORROWED, found);
    const isBrushProjection = typeof projected === "object" && projected !== null && isBrush(projected);
    if (isBrushProjection) {
      return projected;
    }
  } catch (error) {
    throw new TypeError(`the resource "${name}" is not a brush`, { cause: error });
  }

  throw new TypeError(`the resource "${name}" is not a brush`);
}
