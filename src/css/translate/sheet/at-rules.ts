import { type Surroundings, underContainer, underMedia } from "./conditional-at-rules.ts";
import { addFamily, addKeyframesOnce, addRegisteredProperty, checkCharset, refuse, type WrittenAtRule } from "./sheet-wide-at-rules.ts";
import { addSelectorRule, withParent } from "./style-rules.ts";
import { report, reportDeclarationProblem, reportError } from "./translator.ts";
import type { Translator } from "./translator.ts";
import { rebaseUrls } from "#src/css/conditions/imports/rebase-urls.js";
import { splitStyleProperties } from "#src/css/conditions/scope/style-properties.js";
import { parseSelectorList } from "#src/css/parse/selectors/selectors.js";
import type { ParsedSelector } from "#src/css/parse/selectors/selectors.js";
import { type AtRuleBlock, type Block, BlockKind, type RuleBlock } from "#src/css/parse/syntax/parser.js";
import { splitCommas } from "#src/css/parse/syntax/split.js";
import { declareLayer, withinLayer } from "#src/css/translate/engine/layers.js";
import { ColorScheme, SEVERITY_WARNING } from "#src/css/translate/types.js";
import { unsupportedAtRuleReason } from "#src/css/translate/unsupported/reasons.js";

const LAYER_NAME = /^-?[a-z_][\w-]*(?:\.-?[a-z_][\w-]*)*$/iu;

type AtRule<Extra = object> = Surroundings & Extra & {
  readonly translator: Translator;
};

type SheetAtRule = (input: WrittenAtRule) => void;

/** Adds the blocks nested in an at-rule. */
export function addBlocks({ translator, blocks, scheme, media }: AtRule<{ blocks: readonly Block[] }>) {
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
function addStartingStyle({ translator, block, scheme, media }: WrittenAtRule) {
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

// `@layer a, b.c;` orders layers; `@layer a { ... }` puts its rules in one, `@layer { ... }` in one of their own.
function addLayer({ translator, block, scheme, media }: WrittenAtRule) {
  const { children } = block;
  const names = splitCommas(block.prelude).filter(name => name !== "");
  const isStatement = children === null;
  const isCountRight = isStatement ? names.length > 0 : names.length <= 1;
  const isReadable = isCountRight && names.every(name => LAYER_NAME.test(name));
  if (!isReadable) {
    reportError({
      translator,
      message: "@layer takes the names of layers and a semicolon (@layer base, app.cards;), or one name at most and a block",
      generatedAt: block.at
    });
    return;
  }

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

// The rules of an at-rule that is about what surrounds it, unless its condition is refused.
function addConditional({ translator, block, scheme, media, under }: AtRule<{
  block: AtRuleBlock;
  under: typeof underMedia;
}>) {
  const { children } = block;
  const isBlockMissing = children === null;
  if (isBlockMissing) {
    reportError({
      translator,
      message: `@${block.name} ${block.prelude} needs a block of rules`,
      generatedAt: block.at
    });
    return;
  }

  const inner = under({
    translator,
    block,
    outer: {
      scheme,
      media
    }
  });
  const isRead = inner !== null;
  if (isRead) {
    addBlocks({
      translator,
      blocks: children,
      ...inner
    });
  }
}

// An `@import` whose stylesheet the build wrote in its place: `block.prelude` is its number.
function addImport({ translator, block, scheme, media }: WrittenAtRule) {
  const sheet = translator.imports[Number(block.prelude)];
  const { children } = block;
  const isMisplaced = children === null || sheet === undefined;
  if (isMisplaced) {
    reportError({
      translator,
      message: `@import ${block.prelude} must stand at the top of the stylesheet, outside every other rule`,
      generatedAt: block.at
    });
    return;
  }

  rebaseUrls({
    blocks: children,
    base: sheet.base
  });
  const { layer, media: query } = sheet.statement;
  function addSheet() {
    const outer = {
      translator,
      scheme,
      media
    };
    const isConditional = query !== "";
    if (isConditional) {
      addConditional({
        ...outer,
        under: underMedia,
        block: {
          ...block,
          name: "media",
          prelude: query
        }
      });
      return;
    }

    addBlocks({
      ...outer,
      blocks: children ?? []
    });
  }
  const isLayered = layer !== null;
  if (!isLayered) {
    addSheet();
    return;
  }

  withinLayer({
    order: translator.layers,
    name: layer,
    body: addSheet
  });
}

const AT_RULES: ReadonlyMap<string, SheetAtRule> = new Map<string, SheetAtRule>([
  ["property", addRegisteredProperty],
  ["keyframes", addKeyframesOnce],
  ["starting-style", addStartingStyle],
  ["layer", addLayer],
  ["import", addImport],
  ["charset", checkCharset],
  ["font-face", ({ media, ...input }) => (media === null ? addFamily({
    ...input,
    media
  }) : refuse({
    ...input,
    reason: "a font file is registered once, for the whole app: write it outside the condition"
  }))],
  ["media", input => addConditional({
    ...input,
    under: underMedia
  })],
  ["container", input => addConditional({
    ...input,
    under: underContainer
  })],
  // One that is left could not be read, and was reported so
  ["supports", () => undefined],
  // What these declare was read before the rules
  ["custom-media", () => undefined],
  ["font-feature-values", () => undefined]
]);

/** Adds an at-rule to the sheet being translated. */
function addAtRule({ translator, block, scheme, media }: WrittenAtRule) {
  const handler = AT_RULES.get(block.name);
  const isHandled = handler !== undefined;
  if (isHandled) {
    handler({
      translator,
      block,
      scheme,
      media
    });
    return;
  }

  const reason = unsupportedAtRuleReason(block.name);
  refuse({
    translator,
    block,
    reason: reason === "" ? "CSS has no at-rule of this name" : reason
  });
}

// The rule of one selector, with the custom properties the style queries read on the elements it styles.
function addStyledSelector({ translator, block, selector, scheme, media, values }: AtRule<{
  block: RuleBlock;
  selector: ParsedSelector;
  values: ReadonlyMap<string, string>;
}>) {
  addSelectorRule({
    translator,
    block,
    selector,
    scheme,
    media
  });
  const isRead = values.size > 0 && selector.pseudoElement === null;
  if (!isRead) {
    return;
  }

  const isConditional = selector.isRoot ? media !== null : selector.state !== null;
  if (isConditional) {
    reportError({
      translator,
      message: `${[...values.keys()].join(", ")} has no WinUI meaning here (a style query reads what :root has always and what a rule without a state gives an element: put the condition in the @container, beside style())`,
      generatedAt: block.at
    });
    return;
  }

  // Under a color scheme the resources of a rule are the theme dictionaries', and its other values a rule under the query
  const isScheme = scheme !== ColorScheme.DEFAULT;
  if (isScheme) {
    addSelectorRule({
      translator,
      block: {
        ...block,
        declarations: []
      },
      selector,
      scheme: ColorScheme.DEFAULT,
      media
    });
  }

  const rule = selector.isRoot ? undefined : translator.rules.at(-1);
  const isRule = rule !== undefined;
  if (isRule) {
    rule.customs = Object.fromEntries(values);
  }
}

/** Adds a style rule and what it nests. */
function addRuleBlock({ translator, block, scheme, media }: AtRule<{ block: RuleBlock }>) {
  const { values, declarations, unread } = splitStyleProperties({
    block,
    names: translator.scope.styles.names
  });
  for (const { property, value, at } of unread) {
    reportDeclarationProblem({
      translator,
      at: translator.mapPosition(at),
      message: `${property}: a style query compares what is written, and ${value} is read by WinUI alone: write the value out`
    });
  }

  for (const result of parseSelectorList(block.selector)) {
    if (result.isValid) {
      for (const warning of result.warnings) {
        report({
          translator,
          severity: SEVERITY_WARNING,
          message: `selector "${block.selector}": ${warning}`,
          position: translator.mapPosition(block.at)
        });
      }

      addStyledSelector({
        translator,
        block: {
          ...block,
          declarations
        },
        selector: result.selector,
        scheme,
        media,
        values
      });
    } else {
      reportError({
        translator,
        message: `selector "${block.selector}": ${result.reason}`,
        generatedAt: block.at
      });
    }
  }

  // In the order they are written, which the cascade counts
  for (const nestedAt of [...block.nested, ...block.nestedAtRules].toSorted((first, second) => first.start - second.start)) {
    const isRule = nestedAt.kind === BlockKind.RULE;
    if (isRule) {
      addRuleBlock({
        translator,
        block: withParent({
          child: nestedAt,
          parent: block.selector
        }),
        scheme,
        media
      });
      continue;
    }

    addAtRule({
      translator,
      block: {
        ...nestedAt,
        children: nestedAt.children?.map(child => (child.kind === BlockKind.RULE ? withParent({
          child,
          parent: block.selector
        }) : child)) ?? null
      },
      scheme,
      media
    });
  }
}
