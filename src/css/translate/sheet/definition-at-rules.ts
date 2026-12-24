import { parsePercent } from "#src/css/parse/math/values.js";
import type { Translator } from "./translator.ts";
import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import { RangeName } from "#src/css/parse/conditions/scroll-timeline.js";
import { replaceEnvironmentVariables } from "#src/css/parse/conditions/environment-variables.js";
import { settled } from "#src/css/translate/functions/variables/references.js";
import { matchesSyntax } from "#src/css/translate/functions/calls/value-syntax.js";
import type { Declaration, KeyframeStep } from "#src/css/translate/types.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { originalDeclaration, report, reportDeclarationProblem, reportError } from "./translator.ts";
import { NOTATIONS } from "#src/css/parse/syntax/notation.js";
import { ColorScheme } from "#src/css/translate/types.js";
import { readFontFace } from "#src/css/translate/text/font-face.js";

const RANGE_NAMES: ReadonlyMap<string, RangeName> = new Map(Object.values(RangeName).map(name => [name, name]));

// `from`, `to`, a percentage, or a named part of a view timeline and a percentage of it; a keyframe selector is a list of them.
function keyframePlace(selector: string) {
  const [first = "", second, ...rest] = selector.trim().toLowerCase().split(/\s+/u);
  const range = RANGE_NAMES.get(first);
  const isRanged = range !== undefined && second !== undefined && rest.length === 0;
  const isAlone = second === undefined;
  const named = isAlone ? new Map([["from", 0], ["to", 1]]).get(first) : undefined;
  const percent = isRanged || isAlone ? parsePercent(second ?? first) : null;
  const isPercentValid = percent !== null && percent >= 0 && percent <= 1;
  const offset = named ?? (isPercentValid ? percent : null);
  return offset === null ? null : {
    offset,
    ...isRanged && {
       range 
    }
  };
}

function keyframeSteps({ translator, blocks }: {
  translator: Translator;
  blocks: Block[];
}) {
  const steps: KeyframeStep[] = [];
  for (const block of blocks) {
    const places = block.kind === BlockKind.RULE ? block.selector.split(",").map(keyframePlace) : [];
    const isValid = block.kind === BlockKind.RULE && places.length > 0 && !places.includes(null);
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
    for (const place of places.filter(each => each !== null)) {
      steps.push({
        ...place,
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

const QUOTES = /^["']|["']$/gu;
const ANY_SYNTAX = "*";

function descriptorOf({ declarations, name }: {
  declarations: readonly Declaration[];
  name: string;
}) {
  return declarations.find(({ property }) => property === name);
}

// `@property --x { syntax: "<color>"; inherits: false; initial-value: red }`: the
// initial value is the custom property's value until a rule gives it another, and
// it is of the type the syntax asks. `inherits: false` is read with the markup.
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

  const initial = descriptorOf({
    declarations,
    name: "initial-value"
  });
  const syntax = descriptorOf({
    declarations,
    name: "syntax"
  })?.value.trim().replaceAll(QUOTES, "") ?? ANY_SYNTAX;
  const isInitialMissing = initial === undefined;
  if (isInitialMissing) {
    const isAllowed = syntax === ANY_SYNTAX;
    if (!isAllowed) {
      reportError({
        translator,
        message: `@property ${name} needs an initial-value of its syntax ${syntax} (only the syntax "*" has none)`,
        generatedAt: block.at
      });
    }

    return;
  }

  const value = settled(replaceEnvironmentVariables(initial.value));
  const isTyped = matchesSyntax({
    value,
    syntax
  });
  if (!isTyped) {
    reportDeclarationProblem({
      translator,
      at: translator.mapPosition(initial.at),
      message: `@property ${name}: the initial-value is a ${syntax}, found "${initial.value}"`
    });
    return;
  }

  translator.variables.unshift({
    name,
    value,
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
