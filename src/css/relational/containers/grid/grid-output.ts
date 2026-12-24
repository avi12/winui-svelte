import type { Run } from "#src/css/relational/containers/container-run.js";
import { addLine } from "#src/css/relational/containers/container-run.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Placement } from "#src/css/translate/layout/grid/grid-lines.js";
import { GridProperty } from "#src/css/translate/layout/grid/grid-shorthand.js";

/** One axis of a grid as it is written: its tracks, and where each child is (null for the window's flow to say). */
export interface WrittenAxis {
  readonly sizes: readonly string[];
  readonly places: readonly Placement[];
}

function axisText({ start, span }: Placement) {
  const isFlowing = start === null;
  if (isFlowing) {
    return `span ${span}`;
  }

  return span === 1 ? String(start) : `${start} / span ${span}`;
}

/** Writes the tracks and the places as rules no name, area or negative number is left in. */
export function writeGrid({ run, container, children, rows, columns, isFlowing }: {
  run: Run;
  container: TemplateElement;
  children: readonly TemplateElement[];
  rows: WrittenAxis;
  columns: WrittenAxis;
  /** Whether the window places the children with no place, so the first cell has to be said. */
  isFlowing: boolean;
}) {
  for (const [property, { sizes }] of [[GridProperty.COLUMNS, columns], [GridProperty.ROWS, rows]] as const) {
    const hasTracks = sizes.length > 0;
    if (hasTracks) {
      addLine({
        run,
        element: container,
        line: `${property}: ${sizes.join(" ")}`
      });
    }
  }

  for (const [i, element] of children.entries()) {
    for (const [property, places] of [["grid-row", rows.places], ["grid-column", columns.places]] as const) {
      const place = places[i] ?? {
        start: null,
        span: 1
      };
      const isFirst = (place.start ?? 1) === 1 && place.span === 1;
      const isSaid = !isFirst || (isFlowing && place.start !== null);
      if (isSaid) {
        addLine({
          run,
          element,
          line: `${property}: ${axisText(place)}`
        });
      }
    }
  }
}
