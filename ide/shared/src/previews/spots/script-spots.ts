import type TypeScript from "typescript";
import { probeOf, scriptOffsetsOf, typeHasInput } from "winui-svelte-ide/editing/prop-types.ts";
import { isWinuiFile } from "winui-svelte-ide/editing/winui-project.ts";
import { families, SpotKind, systemFontFamily } from "./spot-types.ts";

const GLYPH_INPUT = "GlyphInput";
const FONT_FAMILY_INPUT = "FontFamilyInput";
const GLYPH_ENUM = "FluentGlyph";
const FONT_ENUM = "SystemFont";
const SCRIPT_FILE = /\.[cm]?[jt]s$/u;

interface Probe {
  tsApi: typeof TypeScript;
  checker: TypeScript.TypeChecker;
  probe: TypeScript.SourceFile;
  scriptLength: number;
}

/**
 * Whether a file is a script of its own (TypeScript or JavaScript) and not a Svelte component with scripts in it.
 */
export function isScriptFile(file: string) {
  return SCRIPT_FILE.test(file);
}

function hasInput({ found, node, inputType }: {
  found: Probe;
  node: TypeScript.Expression;
  inputType: string;
}) {
  const { tsApi, checker, probe } = found;
  const type = checker.getContextualType(node);
  return type !== undefined && typeHasInput({
    tsApi,
    checker,
    probe,
    type,
    inputType
  });
}

// The text of a string, or each static part of a template that has `${...}` in it, as it is written in the file
function segmentsOf({ found, node }: {
  found: Probe;
  node: TypeScript.Node;
}) {
  const { tsApi, probe } = found;
  const isString = tsApi.isStringLiteral(node) || tsApi.isNoSubstitutionTemplateLiteral(node);
  if (isString) {
    return [{
      start: node.getStart(probe) + 1,
      length: node.getEnd() - node.getStart(probe) - 2,
      text: node.text
    }];
  }

  if (!tsApi.isTemplateExpression(node)) {
    return [];
  }

  // Each part has its own delimiter on both sides (a backtick, `${` or `}`), one character before its text
  return [node.head, ...node.templateSpans.map(span => span.literal)].map(part => ({
    start: part.getStart(probe) + 1,
    length: (part.rawText ?? part.text).length,
    text: part.text
  })).filter(segment => segment.text.trim().length > 0);
}

// The spots one node is: a string or a template where a glyph or a font family is typed, or a member of the library's enums there
function spotsOfNode({ found, node }: {
  found: Probe;
  node: TypeScript.Node;
}) {
  const { tsApi, probe } = found;
  const segments = segmentsOf({
    found,
    node
  });
  const isText = tsApi.isExpression(node) && segments.length > 0;
  if (isText) {
    const isGlyph = hasInput({
      found,
      node,
      inputType: GLYPH_INPUT
    });
    if (isGlyph) {
      return segments.map(segment => ({
        kind: SpotKind.GLYPH,
        start: segment.start,
        end: segment.start + segment.length,
        text: segment.text
      }));
    }

    const isFont = hasInput({
      found,
      node,
      inputType: FONT_FAMILY_INPUT
    });
    return isFont ? segments.flatMap(segment => families({
      value: segment.text,
      start: segment.start
    })) : [];
  }

  const isMember = tsApi.isPropertyAccessExpression(node) && tsApi.isIdentifier(node.expression);
  if (!isMember) {
    return [];
  }

  const owner = node.expression.getText(probe);
  const { name } = node;
  const place = {
    start: name.getStart(probe),
    end: name.end
  };
  const isGlyphMember = owner === GLYPH_ENUM && hasInput({
    found,
    node,
    inputType: GLYPH_INPUT
  });
  if (isGlyphMember) {
    return [{
      kind: SpotKind.GLYPH,
      ...place,
      text: name.text
    }];
  }

  const family = systemFontFamily(name.text);
  const isFontMember = owner === FONT_ENUM && family !== undefined && hasInput({
    found,
    node,
    inputType: FONT_FAMILY_INPUT
  });
  return isFontMember ? [{
    kind: SpotKind.FONT,
    ...place,
    text: family
  }] : [];
}

function spotsBelow({ found, node }: {
  found: Probe;
  node: TypeScript.Node;
}) {
  const spots = [];
  const pending = [node];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const isBeyond = next.getStart(found.probe) >= found.scriptLength;
    if (!isBeyond) {
      const own = spotsOfNode({
        found,
        node: next
      });
      spots.push(...own);
      found.tsApi.forEachChild(next, child => {
        pending.push(child);
      });
    }
  }

  return spots;
}

/**
 * The glyphs and font families a script writes where the type it is given is GlyphInput or FontFamilyInput (a
 * declaration, a property of a typed object, an argument of a typed function): a string, or a `FluentGlyph` or
 * `SystemFont` member. A string of a plain `string` type is no spot. The scripts of a Svelte component or a file of
 * TypeScript or JavaScript.
 */
export async function scriptSpotsOf({ text, file }: {
  text: string;
  file: string;
}) {
  if (!await isWinuiFile(file)) {
    return [];
  }

  const isScript = isScriptFile(file);
  const found = probeOf({
    documentText: text,
    documentFile: file,
    isScript
  });
  if (found === undefined) {
    return [];
  }

  const offsets = scriptOffsetsOf(text);
  const spots = spotsBelow({
    found,
    node: found.probe
  });
  return spots.flatMap(spot => {
    const block = isScript ? undefined : offsets.find(each => spot.start >= each.probeStart && spot.start <= each.probeStart + each.length);
    const isOutside = !isScript && block === undefined;
    if (isOutside) {
      return [];
    }

    const start = block === undefined ? spot.start : block.documentStart + spot.start - block.probeStart;
    return [{
      ...spot,
      start,
      end: start + spot.end - spot.start
    }];
  }).toSorted((first, second) => first.start - second.start);
}
