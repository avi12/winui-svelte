import { readCustomMedia } from "./custom-media.ts";
import { collectStyleProperties, type StyleProperties } from "./style-properties.ts";
import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import type { SourcePosition } from "#src/css/translate/types.js";
import { readFontFeatureValues } from "#src/css/translate/text/font-feature-values.js";

/**
 * What a stylesheet declares for the whole of the app, wherever it stands in
 * the file: the names of `@custom-media`, of `@font-feature-values`, of the
 * properties style queries read, and of the cascade layers. A component reads
 * the scope of the stylesheets it imports as well as its own.
 */
export interface SheetScope {
  readonly customMedia: Map<string, string>;
  readonly styles: StyleProperties;
  readonly fontFeatures: Map<string, readonly number[]>;
  /** The layers in the order they are named, which later sheets keep. */
  readonly layers: string[];
}

const CONDITIONS: ReadonlySet<string> = new Set(["media", "container", "starting-style"]);

/** What reading the declarations found wrong, and where. */
interface ScopeProblem {
  readonly message: string;
  readonly at: SourcePosition;
}

/** A scope that starts from others: what the imported stylesheets declare. */
export function createSheetScope(outer: readonly SheetScope[] = []) {
  return {
    customMedia: new Map(outer.flatMap(({ customMedia }) => [...customMedia])),
    styles: {
      names: new Set(outer.flatMap(({ styles }) => [...styles.names])),
      defaults: new Map(outer.flatMap(({ styles }) => [...styles.defaults]))
    },
    fontFeatures: new Map(outer.flatMap(({ fontFeatures }) => [...fontFeatures])),
    layers: [...new Set(outer.flatMap(({ layers }) => layers))]
  } satisfies SheetScope;
}

function customMediaProblem({ scope, prelude }: {
  scope: SheetScope;
  prelude: string;
}) {
  const definition = readCustomMedia(prelude);
  const isUnreadable = definition === null;
  if (isUnreadable) {
    return "@custom-media takes a dashed name and a media query, such as @custom-media --wide (width >= 600px)";
  }

  scope.customMedia.set(definition.name, definition.query);
  return null;
}

// What one at-rule or rule adds to the scope; one under a condition gives no property a value for always.
function collectBlock({ scope, block, isConditional }: {
  scope: SheetScope;
  block: Block;
  isConditional: boolean;
}) {
  collectStyleProperties({
    properties: scope.styles,
    block,
    isConditional
  });
  const name = block.kind === BlockKind.AT_RULE ? block.name : "";
  const isCustomMedia = block.kind === BlockKind.AT_RULE && name === "custom-media";
  if (isCustomMedia) {
    const message = customMediaProblem({
      scope,
      prelude: block.prelude
    });
    return message === null ? [] : [{
      message,
      at: block.at
    } satisfies ScopeProblem];
  }

  const isFeatureValues = block.kind === BlockKind.AT_RULE && name === "font-feature-values";
  if (!isFeatureValues) {
    return [];
  }

  const { entries, problems } = readFontFeatureValues(block);
  for (const [key, numbers] of entries) {
    scope.fontFeatures.set(key, numbers);
  }

  return problems;
}

/**
 * Adds what the blocks of one file declare to a scope, blocks inside
 * others included.
 *
 * @returns What is wrong with the declarations.
 */
export function collectScope({ scope, blocks }: {
  scope: SheetScope;
  blocks: readonly Block[];
}) {
  const pending = blocks.map(block => ({
    block,
    isConditional: false
  }));
  const problems: ScopeProblem[] = [];
  for (const { block, isConditional } of pending) {
    problems.push(
      ...collectBlock({
        scope,
        block,
        isConditional
      })
    );
    const isRule = block.kind === BlockKind.RULE;
    const isCondition = isRule || CONDITIONS.has(block.name);
    const inside = isRule ? [...block.nested, ...block.nestedAtRules] : block.children ?? [];
    pending.push(
      ...inside.map(child => ({
      block: child,
      isConditional: isConditional || isCondition
    }))
    );
  }

  return problems;
}
