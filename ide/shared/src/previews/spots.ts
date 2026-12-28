import { isColorAttribute, isColorProperty } from "winui-svelte-ide/completions/color-table.ts";
import { cssDeclarationsOf, DeclarationSource } from "winui-svelte-ide/css/css-scan.ts";
import { isFontFamilyAttribute } from "winui-svelte-ide/completions/font-table.ts";
import { isGlyphAttribute } from "winui-svelte-ide/completions/glyph-table.ts";
import {
  scanAttributes,
  scanExpressionAttributes,
  scanShorthandAttributes,
  stringBindings
} from "winui-svelte-ide/editing/markup-scan.ts";
import type { AttributeValue } from "winui-svelte-ide/editing/markup-nodes.ts";
import { isTypedProp } from "winui-svelte-ide/convert/typed-prop.ts";
import { families, SpotKind, systemFontFamily, trimmedSpot } from "./spots/spot-types.ts";
import type { Spot } from "./spots/spot-types.ts";
import { isScriptFile, scriptSpotsOf } from "./spots/script-spots.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { enumMembersOf, identifiersOf } from "./expressions/expression-names.ts";
import { literalsOf } from "./expressions/string-literals.ts";
import { MemberEnum } from "winui-svelte-ide/completions/member-context.ts";
import { isOffsetIn } from "winui-svelte-ide/editing/offset-range.ts";

export { SpotKind } from "./spots/spot-types.ts";
export type { Spot } from "./spots/spot-types.ts";

const STYLE = "style";
const STYLE_DIRECTIVE = "style:";
const FONT_FAMILY = "font-family";
const GLYPH_INPUT = "GlyphInput";
const FONT_FAMILY_INPUT = "FontFamilyInput";

function propertySpots({ property, value, start }: {
  property: string;
  value: string;
  start: number;
}) {
  const isFontFamily = property === FONT_FAMILY;
  if (isFontFamily) {
    return families({
      value,
      start
    });
  }

  if (!isColorProperty(property)) {
    return [];
  }

  return [trimmedSpot({
    kind: SpotKind.COLOR,
    text: value.replace(/!important\s*$/u, ""),
    start
  })];
}

function styleSpots({ value, start }: {
  value: string;
  start: number;
}) {
  let cursor = start;
  return value.split(";").flatMap(declaration => {
    const declarationStart = cursor;
    cursor += declaration.length + 1;
    const colon = declaration.indexOf(":");
    const hasNoColon = colon === -1;
    if (hasNoColon) {
      return [];
    }

    return propertySpots({
      property: declaration.slice(0, colon).trim().toLowerCase(),
      value: declaration.slice(colon + 1),
      start: declarationStart + colon + 1
    });
  });
}

async function kindOfProp({ tag, attribute, text, file }: {
  tag: string;
  attribute: string;
  text: string;
  file: string;
}) {
  const context = {
    tag,
    attribute,
    documentText: text,
    documentFile: file
  };
  const [isGlyph, isFont] = await Promise.all([
    isTypedProp({
      ...context,
      isOwn: isGlyphAttribute({
        tag,
        attribute
      }),
      inputType: GLYPH_INPUT
    }),
    isTypedProp({
      ...context,
      isOwn: isFontFamilyAttribute({
        tag,
        attribute
      }),
      inputType: FONT_FAMILY_INPUT
    })
  ]);
  if (isGlyph) {
    return SpotKind.GLYPH;
  }

  if (isFont) {
    return SpotKind.FONT;
  }

  return isColorAttribute(attribute) ? SpotKind.COLOR : undefined;
}

function spotsOfKind({ kind, value, start }: {
  kind: SpotKind;
  value: string;
  start: number;
}) {
  const isFont = kind === SpotKind.FONT;
  if (isFont) {
    return families({
      value,
      start
    });
  }

  return [trimmedSpot({
    kind,
    text: value,
    start
  })];
}

async function spotsOfValue({ found, text, file }: {
  found: AttributeValue;
  text: string;
  file: string;
}) {
  const { tag, attribute, value, valueStart } = found;
  const isStyle = attribute === STYLE;
  if (isStyle) {
    return styleSpots({
      value,
      start: valueStart
    });
  }

  if (attribute.startsWith(STYLE_DIRECTIVE)) {
    return propertySpots({
      property: attribute.slice(STYLE_DIRECTIVE.length),
      value,
      start: valueStart
    });
  }

  const kind = await kindOfProp({
    tag,
    attribute,
    text,
    file
  });
  return kind === undefined ? [] : spotsOfKind({
    kind,
    value,
    start: valueStart
  });
}

// `FluentGlyph.Save` and `FluentGlyph["Save"]`, as a spot on the name
function memberSpots({ value, valueStart }: {
  value: string;
  valueStart: number;
}) {
  return enumMembersOf({
    expression: value,
    enumName: MemberEnum.FLUENT_GLYPH,
    isIndexed: true
  }).map(member => ({
    kind: SpotKind.GLYPH,
    start: valueStart + member.start,
    end: valueStart + member.end,
    text: member.name
  }));
}

// `SystemFont.SegoeUI`, as a spot on the name, which stands for the family `"Segoe UI"`
function fontMemberSpots({ value, valueStart }: {
  value: string;
  valueStart: number;
}) {
  return enumMembersOf({
    expression: value,
    enumName: MemberEnum.SYSTEM_FONT,
    isIndexed: false
  }).flatMap(member => {
    const family = systemFontFamily(member.name);
    return family === undefined ? [] : [{
      kind: SpotKind.FONT,
      start: valueStart + member.start,
      end: valueStart + member.end,
      text: family
    }];
  });
}

// The names of the library's own enums an expression writes: glyphs and system fonts
function memberSpotsOf({ kind, value, valueStart }: {
  kind: SpotKind;
  value: string;
  valueStart: number;
}) {
  const position = {
    value,
    valueStart
  };
  if (kind === SpotKind.GLYPH) {
    return memberSpots(position);
  }

  return kind === SpotKind.FONT ? fontMemberSpots(position) : [];
}

// Each name of the expression the file binds to a string, as a spot of the prop's kind on the name
function referenceSpots({ kind, value, valueStart, bindings }: {
  kind: SpotKind;
  value: string;
  valueStart: number;
  bindings: Map<string, string>;
}) {
  return identifiersOf(value).flatMap(reference => {
    const bound = bindings.get(reference.name);
    return bound === undefined ? [] : [{
      kind,
      start: valueStart + reference.start,
      end: valueStart + reference.end,
      text: bound,
      isReference: true
    } satisfies Spot];
  });
}

async function spotsOfExpression({ found, text, file }: {
  found: AttributeValue;
  text: string;
  file: string;
}) {
  const { tag, attribute, value, valueStart } = found;
  const isStyle = attribute === STYLE;
  if (isStyle) {
    return [];
  }

  const isDirective = attribute.startsWith(STYLE_DIRECTIVE);
  const kind = isDirective ? undefined : await kindOfProp({
    tag,
    attribute,
    text,
    file
  });
  const strings = literalsOf({
    expression: value,
    base: valueStart
  }).flatMap(literal => {
    const { start } = literal;
    const content = literal.text;
    if (isDirective) {
      return propertySpots({
        property: attribute.slice(STYLE_DIRECTIVE.length),
        value: content,
        start
      });
    }

    return kind === undefined ? [] : spotsOfKind({
      kind,
      value: content,
      start
    });
  });
  if (kind === undefined) {
    return strings;
  }

  const members = memberSpotsOf({
    kind,
    value,
    valueStart
  });
  const references = referenceSpots({
    kind,
    value,
    valueStart,
    bindings: stringBindings(text)
  });
  // A member's name may be a string too (`FluentGlyph["Save"]`): one spot each place
  const byStart = new Map([...strings, ...references, ...members].map(spot => [spot.start, spot]));
  return [...byStart.values()].sort((first, second) => first.start - second.start);
}

/**
 * The glyphs, colors and font families written as values in a Svelte file of a project that depends on winui-svelte:
 * a prop typed GlyphInput or FontFamilyInput (wrapper components too), a color prop, a `style:` directive and the
 * declarations of a `style` attribute.
 */
export async function spotsOf({ text, file }: {
  text: string;
  file: string;
}) {
  if (!await isWinuiFile(file)) {
    return [];
  }

  const inScripts = await scriptSpotsOf({
    text,
    file
  });
  if (isScriptFile(file)) {
    return inScripts;
  }

  const found = scanAttributes(text);
  const [perValue, perExpression] = await Promise.all([
    Promise.all(
      found.map(value => spotsOfValue({
        found: value,
        text,
        file
      }))
    ),
    Promise.all(
      [...scanExpressionAttributes(text), ...scanShorthandAttributes(text)].map(value => spotsOfExpression({
        found: value,
        text,
        file
      }))
    )
  ]);
  return [...perValue.flat(), ...perExpression.flat(), ...inScripts].toSorted((first, second) => first.start - second.start);
}

/**
 * The spot the offset is inside (or at the edge of), if any.
 */
export function spotAt({ spots, offset }: {
  spots: Spot[];
  offset: number;
}) {
  return spots.find(spot => isOffsetIn({
    start: spot.start,
    end: spot.end,
    offset
  }));
}

/**
 * The glyphs, colors and font families written as values in the rules of the file's `<style>` blocks. Apart from
 * `spotsOf`, because an editor that has its own CSS support may not want the colors twice.
 */
export function styleBlockSpots(text: string) {
  return cssDeclarationsOf({
    text,
    attributeProperties: new Map()
  }).filter(declaration => declaration.source === DeclarationSource.RULE).flatMap(declaration => propertySpots({
    property: declaration.property.toLowerCase(),
    value: text.slice(declaration.valueStart, declaration.valueEnd),
    start: declaration.valueStart
  }));
}
