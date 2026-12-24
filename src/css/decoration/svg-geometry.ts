// The SVG geometry properties of the CSS part (`d`, `cx`, `r`, `fill-rule` and
// the like), apart from the entry (index.ts) so a window's bundle carries them
// only when a sheet uses one: the module a compiled sheet imports when it does.

import { svgGeometryGroups as groupsWith } from "#src/css/translate/shape/svg/svg-geometry-properties.js";
import type { PathHost } from "#src/css/translate/shape/svg/svg-geometry-properties.js";
import { pathGeometryOf } from "#src/components/convert/path-data.js";
import { isRecord, read, write } from "#src/renderer/host/values/reflect.js";
import { projectAs } from "#winui/lifetime";
import { FillRule } from "#winui/microsoft/ui/xaml/media/FillRule";
import { GeometryGroup } from "#winui/microsoft/ui/xaml/media/GeometryGroup";
import { PathGeometry } from "#winui/microsoft/ui/xaml/media/PathGeometry";
import { Path } from "#winui/microsoft/ui/xaml/shapes/Path";

const DATA = "data";

// The two geometries that have a fill rule, or null for one that has no use of it (a rectangle, an ellipse, a line).
function filledGeometry(geometry: object) {
  try {
    return projectAs(geometry, PathGeometry);
  } catch {
    // Not a PathGeometry: a group is the other one
  }

  try {
    return projectAs(geometry, GeometryGroup);
  } catch {
    return null;
  }
}

const nativePathHost = {
  setData({ control, data }) {
    const previous = read(control, DATA);
    write(control, DATA, data === "" ? null : pathGeometryOf(data));
    return () => write(control, DATA, previous ?? null);
  },
  keepFillRule({ control, isNonzero }) {
    const path = projectAs(control, Path);
    function apply() {
      const { data } = path;
      const geometry = isRecord(data) ? filledGeometry(data) : null;
      if (geometry !== null) {
        geometry.fillRule = isNonzero ? FillRule.Nonzero : FillRule.EvenOdd;
      }
    }
    apply();
    const token = path.registerPropertyChangedCallback(Path.dataProperty, apply);
    return () => path.unregisterPropertyChangedCallback(Path.dataProperty, token);
  }
} satisfies PathHost;

/** The groups of the SVG geometry properties, building a path's geometry from its commands. */
export function svgGeometryGroups() {
  return groupsWith(nativePathHost);
}
