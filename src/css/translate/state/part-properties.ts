import { brushProperty } from "#src/css/translate/engine/property-kit.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { Declaration } from "#src/css/translate/types.js";
import { StyledPart } from "#src/css/translate/unsupported/selector-reasons.js";

// `::placeholder` and `::selection`: a WinUI control draws both itself and
// takes their brush as a property, so the build turns each declaration of such
// a rule into one of the control's own.

// No author can write a property of these names
const PLACEHOLDER_COLOR = "::placeholder color";
const SELECTION_COLOR = "::selection background-color";

/** The properties a rule about a part of a control becomes. */
export const PART_MEMBERS: readonly string[] = [PLACEHOLDER_COLOR, SELECTION_COLOR];

const TAKEN: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
  [StyledPart.PLACEHOLDER, new Map([["color", PLACEHOLDER_COLOR]])],
  [StyledPart.SELECTION, new Map([["background-color", SELECTION_COLOR], ["background", SELECTION_COLOR]])]
]);
const REASONS: ReadonlyMap<string, string> = new Map([
  [StyledPart.PLACEHOLDER, "has no WinUI meaning in ::placeholder (a control takes only its color; the font is the control's own)"],
  [StyledPart.SELECTION, "has no WinUI meaning in ::selection (a control takes only its background-color, and picks a text color that reads on it)"]
]);

/** The declarations of a `::placeholder` or `::selection` rule as the control's own properties, and the ones it cannot take. */
export function partDeclarations({ part, declarations }: {
  part: string;
  declarations: readonly Declaration[];
}) {
  const taken = TAKEN.get(part) ?? new Map<string, string>();
  return {
    declarations: declarations.flatMap(declaration => {
      const property = taken.get(declaration.property);
      return property === undefined ? [] : [{
        ...declaration,
        property
      }];
    }),
    refused: declarations.filter(({ property }) => !taken.has(property)),
    message: REASONS.get(part) ?? ""
  };
}

/** The brushes of a control's placeholder text and of its selected text. */
export function partGroups() {
  return [
    brushProperty({
      member: PLACEHOLDER_COLOR,
      property: "PlaceholderForeground"
    }),
    brushProperty({
      member: SELECTION_COLOR,
      property: "SelectionHighlightColor"
    })
  ] satisfies PropertyGroup[];
}
