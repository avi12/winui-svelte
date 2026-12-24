import { environmentQuery, reportError, SCHEME_QUERIES } from "./translator.ts";
import type { Translator } from "./translator.ts";
import { resolveCustomMedia } from "#src/css/conditions/scope/custom-media.js";
import { mediaProblem } from "#src/css/media/query-check.js";
import { combineBoth } from "#src/css/parse/conditions/media-compose.js";
import { parseMediaQuery } from "#src/css/parse/conditions/media-bounds.js";
import { parseContainerQuery } from "#src/css/parse/conditions/media-container.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import type { AtRuleBlock } from "#src/css/parse/syntax/parser.js";
import { ColorScheme } from "#src/css/translate/types.js";

/** What the rules being read are under: a color scheme of the theme dictionaries, and a condition. */
export interface Surroundings {
  readonly scheme: ColorScheme;
  readonly media: MediaCondition | null;
}

// A scheme stands for a theme dictionary only on its own: under or around another condition it is a query like any.
function schemeOf({ query, outer }: {
  query: string;
  outer: Surroundings;
}) {
  const isOutermost = outer.media === null;
  return isOutermost ? SCHEME_QUERIES.find(([pattern]) => pattern.test(query))?.[1] ?? ColorScheme.DEFAULT : ColorScheme.DEFAULT;
}

/** What the rules of an `@media` are under, or null for a query nothing answers, which is reported. */
export function underMedia({ translator, block, outer }: {
  translator: Translator;
  block: AtRuleBlock;
  outer: Surroundings;
}) {
  const { query, problem } = resolveCustomMedia({
    query: foldMath(block.prelude),
    definitions: translator.scope.customMedia
  });
  const found = problem === "" ? mediaProblem(query) : problem;
  const isRefused = found !== null;
  if (isRefused) {
    reportError({
      translator,
      message: `@media ${found}`,
      generatedAt: block.at
    });
    return null;
  }

  return {
    scheme: schemeOf({
      query,
      outer
    }),
    media: combineBoth({
      first: outer.media,
      second: parseMediaQuery(query) ?? environmentQuery(query)
    })
  } satisfies Surroundings;
}

/** What the rules of an `@container` are under, or null for a condition no container answers, which is reported. */
export function underContainer({ translator, block, outer }: {
  translator: Translator;
  block: AtRuleBlock;
  outer: Surroundings;
}) {
  const { condition, problem } = parseContainerQuery({
    prelude: block.prelude,
    defaults: translator.scope.styles.defaults
  });
  const isRefused = condition === null;
  if (isRefused) {
    reportError({
      translator,
      message: problem.startsWith("@") ? problem : `@container ${problem}`,
      generatedAt: block.at
    });
    return null;
  }

  return {
    scheme: ColorScheme.DEFAULT,
    media: combineBoth({
      first: outer.media,
      second: condition
    })
  } satisfies Surroundings;
}
