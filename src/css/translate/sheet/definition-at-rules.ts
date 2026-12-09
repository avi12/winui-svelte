import { parsePercent } from "#src/css/parse/math/values.js";
import type { Translator } from "./translator.ts";
import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import type { KeyframeStep } from "#src/css/translate/types.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { originalDeclaration, report, reportDeclarationProblem, reportError } from "./translator.ts";
import { NOTATIONS } from "#src/css/parse/syntax/notation.js";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { ColorScheme } from "#src/css/translate/types.js";
import { readFontFace } from "#src/css/translate/text/font-face.js";

// `from`, `to` or a percentage; a keyframe selector is a list of them.
function keyframeOffset(selector: string) {
  const lower = selector.trim().toLowerCase();
  const named = new Map([["from", 0], ["to", 1]]).get(lower);
  const percent = parsePercent(lower);
  const isPercentValid = percent !== null && percent >= 0 && percent <= 1;
  return named ?? (isPercentValid ? percent : null);
}

function keyframeSteps({ translator, blocks }: {
  translator: Translator;
  blocks: Block[];
}) {
  const steps: KeyframeStep[] = [];
  for (const block of blocks) {
    const offsets = block.kind === BlockKind.RULE ? block.selector.split(",").map(keyframeOffset) : [];
    const isValid = block.kind === BlockKind.RULE && offsets.length > 0 && !offsets.includes(null);
    if (!isValid) {
      reportError({
        translator,
        message: `@keyframes holds from, to and percentage keyframes only: ${NOTATIONS.keyframeSelector.advice}`,
        generatedAt: block.at
      });
      continue;
    }

    const declarations = block.declarations.map(declaration => originalDeclaration({
      translator,
      declaration
    }));
    for (const offset of offsets.filter(each => each !== null)) {
      steps.push({
        offset,
        declarations
      });
    }
  }

  return steps.toSorted((first, second) => first.offset - second.offset);
}

/** Adds a keyframes rule. */
export function addKeyframes({ translator, block }: {
  translator: Translator;
  block: AtRuleBlock;
}) {
  const name = block.prelude.trim();
  const isNamed = name !== "" && !name.includes(" ");
  if (!isNamed) {
    reportError({
      translator,
      message: "@keyframes takes one name",
      generatedAt: block.at
    });
    return;
  }

  translator.keyframes.push({
    name,
    steps: keyframeSteps({
      translator,
      blocks: block.children ?? []
    })
  });
}

const PROPERTY_MEMBERS = new Set(["syntax", "inherits", "initial-value"]);

// `@property --x { syntax: "<color>"; inherits: false; initial-value: red }`: the
// initial value is the custom property's value until a rule gives it another. The
// syntax and inheritance have no WinUI meaning: a resource has no type check, and
// a resource is looked up through the tree.
/** Adds a registered custom property. */
export function addProperty({ translator, block }: {
  translator: Translator;
  block: AtRuleBlock;
}) {
  const name = block.prelude.trim();
  const bodies = (block.children ?? []).filter(child => child.kind === BlockKind.RULE);
  const declarations = bodies.flatMap(body => body.declarations);
  for (const declaration of declarations) {
    const isKnown = PROPERTY_MEMBERS.has(declaration.property);
    if (!isKnown) {
      reportDeclarationProblem({
        translator,
        at: translator.mapPosition(declaration.at),
        message: `@property ${name}: ${declaration.property} is not a descriptor (syntax, inherits, initial-value)`
      });
    }
  }

  const initial = declarations.find(declaration => declaration.property === "initial-value");
  const isInitialMissing = initial === undefined;
  if (isInitialMissing) {
    reportError({
      translator,
      message: `@property ${name} needs an initial-value (WinUI resources have no unset state)`,
      generatedAt: block.at
    });
    return;
  }

  translator.variables.unshift({
    name,
    value: resolveModernColors({ value: initial.value }),
    scheme: ColorScheme.DEFAULT,
    at: translator.mapPosition(initial.at)
  });
}

/** Adds a font face. */
export function addFontFace({ translator, block }: {
  translator: Translator;
  block: AtRuleBlock;
}) {
  const bodies = (block.children ?? []).filter(child => child.kind === BlockKind.RULE);
  const reading = readFontFace({
    declarations: bodies.flatMap(body => body.declarations),
    at: block.at
  });
  for (const problem of reading.problems) {
    report({
      translator,
      severity: problem.severity,
      message: problem.message,
      position: translator.mapPosition(problem.at)
    });
  }

  const { face } = reading;
  const isUsable = face !== null;
  if (isUsable) {
    translator.fontFaces.push(face);
  }
}
