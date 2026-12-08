import { addSelectorRule } from "./style-rules.ts";
import { withParent } from "./style-rules.ts";
import type { RuleBlock } from "#src/css/parse/syntax/parser.js";
import { parseSelectorList } from "#src/css/parse/selectors/selectors.js";
import type { Translator } from "./translator.ts";
import type { AtRuleBlock, Block } from "#src/css/parse/syntax/parser.js";
import { ColorScheme } from "#src/css/translate/types.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";

import { environmentQuery, reportError, SCHEME_QUERIES, schemeOf } from "./translator.ts";
import { splitCommas } from "#src/css/parse/syntax/split.js";
import { declareLayer, withinLayer } from "#src/css/translate/engine/layers.js";
import { parseContainerQuery, parseMediaQuery } from "#src/css/parse/conditions/media.js";
import { parseMediaList } from "#src/css/media/query.js";
import { addFontFace, addKeyframes, addProperty } from "./definition-at-rules.ts";

/** Adds the blocks nested in an at-rule. */
export function addBlocks({ translator, blocks, scheme, media }: {
  translator: Translator;
  blocks: Block[];
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  for (const block of blocks) {
    const isRuleBlock = block.kind === BlockKind.RULE;
    if (isRuleBlock) {
      addRuleBlock({
        translator,
        block,
        scheme,
        media
      });
      continue;
    }

    addAtRule({
      translator,
      block,
      scheme,
      media
    });
  }
}

// `@starting-style { ... }`: the rules style the element until its first layout. Its rules
// must not be in a media query: the state an entrance starts from does not change with the size.
function addStartingStyle({ translator, block, scheme, media }: {
  translator: Translator;
  block: AtRuleBlock;
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  const { children } = block;
  const isReadable = children !== null && block.prelude.trim() === "" && !translator.isStartingStyle;
  if (!isReadable) {
    reportError({
      translator,
      message: "@starting-style takes a block of rules (or declarations, inside a rule) and cannot nest",
      generatedAt: block.at
    });
    return;
  }

  translator.isStartingStyle = true;
  try {
    addBlocks({
      translator,
      blocks: children,
      scheme,
      media
    });
  } finally {
    translator.isStartingStyle = false;
  }
}

// `@layer a, b;` orders layers; `@layer a { ... }` puts its rules in one.
function addLayer({ translator, block, scheme, media }: {
  translator: Translator;
  block: AtRuleBlock;
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  const { children } = block;
  const names = splitCommas(block.prelude).filter(name => name !== "");
  const isStatement = children === null;
  if (isStatement) {
    for (const name of names) {
      declareLayer({
        order: translator.layers,
        name
      });
    }

    return;
  }

  withinLayer({
    order: translator.layers,
    name: names.join(""),
    body() {
      addBlocks({
        translator,
        blocks: children,
        scheme,
        media
      });
    }
  });
}

// The bounds an @media (min-width...) or an @container asks for; null for any other at-rule.
function sizeQueryOf(block: AtRuleBlock) {
  const queries = new Map([
    ["media", parseMediaQuery],
    ["container", parseContainerQuery]
  ]);
  return queries.get(block.name)?.(block.prelude) ?? null;
}

// An @media of environment terms (not a scheme the theme dictionaries follow): the one evaluator reads it at run time.
function environmentMedia({ translator, block }: {
  translator: Translator;
  block: AtRuleBlock;
}) {
  const isMedia = block.name === "media";
  const isScheme = SCHEME_QUERIES.some(([query]) => query.test(block.prelude));
  const isOther = !isMedia || isScheme;
  if (isOther) {
    return undefined;
  }

  const parsed = parseMediaList(block.prelude);
  const [unknownFeature] = parsed.unknown;
  const hasUnknownFeature = unknownFeature !== undefined;
  if (hasUnknownFeature) {
    reportError({
      translator,
      message: `@media (${unknownFeature}) is not a media feature this library can answer (see the table of media features in src/css/API.md)`,
      generatedAt: block.at
    });
    return null;
  }

  return environmentQuery(block.prelude);
}

// Adds the rules of an @media of environment terms; false where the at-rule is another kind.
function addEnvironmentBlock({ translator, block, scheme }: {
  translator: Translator;
  block: AtRuleBlock;
  scheme: ColorScheme;
}) {
  const environment = environmentMedia({
    translator,
    block
  });
  const isReported = environment === null;
  if (isReported) {
    return true;
  }

  const { children } = block;
  const isEnvironmentBlock = environment !== undefined && children !== null;
  if (!isEnvironmentBlock) {
    return false;
  }

  addBlocks({
    translator,
    blocks: children,
    scheme,
    media: environment
  });
  return true;
}

type SheetAtRule = (input: {
  translator: Translator;
  block: AtRuleBlock;
}) => void;

// The at-rules that record something for the whole sheet, wherever they are written.
const SHEET_AT_RULES: ReadonlyMap<string, SheetAtRule> = new Map([["property", addProperty]]);

// The ones that are only the sheet's own when not inside an @media or a color scheme.
const TOP_LEVEL_AT_RULES: ReadonlyMap<string, SheetAtRule> = new Map([
  ["font-face", addFontFace],
  ["keyframes", addKeyframes]
]);

function addSheetAtRule({ translator, block, isTopLevel }: {
  translator: Translator;
  block: AtRuleBlock;
  isTopLevel: boolean;
}) {
  const topLevel = isTopLevel ? TOP_LEVEL_AT_RULES.get(block.name) : undefined;
  const handler = SHEET_AT_RULES.get(block.name) ?? topLevel;
  const isHandled = handler !== undefined;
  if (isHandled) {
    handler({
      translator,
      block
    });
  }

  return isHandled;
}

/** Adds an at-rule to the sheet being translated. */
function addAtRule({ translator, block, scheme, media }: {
  translator: Translator;
  block: AtRuleBlock;
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  const isNestedMedia = scheme !== ColorScheme.DEFAULT || media !== null;
  const isSheetAtRule = addSheetAtRule({
    translator,
    block,
    isTopLevel: !isNestedMedia
  });
  if (isSheetAtRule) {
    return;
  }

  const isStarting = block.name === "starting-style";
  if (isStarting) {
    addStartingStyle({
      translator,
      block,
      scheme,
      media
    });
    return;
  }

  const isLayer = block.name === "layer";
  if (isLayer) {
    addLayer({
      translator,
      block,
      scheme,
      media
    });
    return;
  }

  const sizeQuery = isNestedMedia ? null : sizeQueryOf(block);
  const { children } = block;
  const isSizeBlock = sizeQuery !== null && children !== null;
  if (isSizeBlock) {
    addBlocks({
      translator,
      blocks: children,
      scheme,
      media: sizeQuery
    });
    return;
  }

  if (isNestedMedia) {
    reportError({
      translator,
      message: `@${block.name} inside @media has no WinUI meaning`,
      generatedAt: block.at
    });
    return;
  }

  const isEnvironmentHandled = addEnvironmentBlock({
    translator,
    block,
    scheme
  });
  if (isEnvironmentHandled) {
    return;
  }

  const inner = schemeOf({
    translator,
    block
  });
  const canNest = inner !== null && children !== null;
  if (canNest) {
    addBlocks({
      translator,
      blocks: children,
      scheme: inner,
      media: environmentQuery(block.prelude)
    });
  } else if (inner !== null) {
    reportError({
      translator,
      message: `@${block.name} has no WinUI meaning`,
      generatedAt: block.at
    });
  }
}


/** Adds a style rule and what it nests. */
function addRuleBlock({ translator, block, scheme, media }: {
  translator: Translator;
  block: RuleBlock;
  scheme: ColorScheme;
  media: MediaCondition | null;
}) {
  for (const result of parseSelectorList(block.selector)) {
    if (result.isValid) {
      addSelectorRule({
        translator,
        block,
        selector: result.selector,
        scheme,
        media
      });
    } else {
      reportError({
        translator,
        message: `selector "${block.selector}": ${result.reason}`,
        generatedAt: block.at
      });
    }
  }

  for (const child of block.nested) {
    addRuleBlock({
      translator,
      block: withParent({
        child,
        parent: block.selector
      }),
      scheme,
      media
    });
  }

  for (const nestedAt of block.nestedAtRules) {
    addAtRule({
      translator,
      block: {
        ...nestedAt,
        children: (nestedAt.children ?? []).map(child => (child.kind === BlockKind.RULE ? withParent({
          child,
          parent: block.selector
        }) : child))
      },
      scheme,
      media
    });
  }
}
