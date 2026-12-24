import { splitCommas } from "#src/css/parse/syntax/split.js";

// `@custom-media --wide (width > 600px);` and what `(--wide)` stands for in a
// query. The build writes the query out, so a window never sees the name.

const REFERENCE = /\(\s*(?<name>--[\w-]+)\s*\)/gu;
const WHOLE_REFERENCE = /^\(\s*(?<name>--[\w-]+)\s*\)$/u;
const DEFINITION = /^(?<name>--[\w-]+)\s+(?<query>[\s\S]+)$/u;
const TYPED = /^(?:(?<modifier>not|only)\s+)?(?<type>[a-z][a-z-]*)(?:\s+and\s+(?<condition>[\s\S]+))?$/iu;
const TRUE_TYPES: ReadonlySet<string> = new Set(["all", "screen", "true"]);
const SINGLE_GROUP = /^\([^()]*\)$/u;
// A window is no character grid, so one of these always holds and the other never does
const ALWAYS = "(grid: 0)";
const NEVER = "(grid)";

/** Reads the prelude of `@custom-media`: its name and the queries it stands for, or null. */
export function readCustomMedia(prelude: string) {
  const { name, query } = DEFINITION.exec(prelude.trim())?.groups ?? {};
  const isReadable = name !== undefined && query !== undefined;
  return isReadable ? {
    name,
    query: query.trim()
  } : null;
}

// One query as a condition, which may stand inside another: its media type becomes a term that says the same.
function conditionOf(query: string) {
  const { modifier, type, condition } = TYPED.exec(query)?.groups ?? {};
  const isTyped = type !== undefined;
  if (!isTyped) {
    return query;
  }

  const isHeld = TRUE_TYPES.has(type.toLowerCase());
  const terms = [isHeld ? ALWAYS : NEVER, ...condition === undefined ? [] : [`(${condition})`]];
  const joined = terms.join(" and ");
  const isNegated = modifier?.toLowerCase() === "not";
  return isNegated ? `not (${joined})` : joined;
}

function grouped(condition: string) {
  return SINGLE_GROUP.test(condition) ? condition : `(${condition})`;
}

function asCondition(query: string) {
  const conditions = splitCommas(query).map(conditionOf);
  const [first = ""] = conditions;
  return grouped(conditions.length === 1 ? first : conditions.map(grouped).join(" or "));
}

const DEEPEST_REFERENCE = 16;

/**
 * A media query list with each `(--name)` replaced by what its `@custom-media`
 * says; `problem` names one that is not declared, or that leads back to itself.
 */
export function resolveCustomMedia({ query, definitions }: {
  query: string;
  definitions: ReadonlyMap<string, string>;
}) {
  let resolved = query;
  for (let depth = 0; depth < DEEPEST_REFERENCE; depth++) {
    const names = [...resolved.matchAll(REFERENCE)].map(match => match.groups?.["name"] ?? "");
    const isResolved = names.length === 0;
    if (isResolved) {
      return {
        query: resolved,
        problem: ""
      };
    }

    const missing = names.find(name => !definitions.has(name));
    const isMissing = missing !== undefined;
    if (isMissing) {
      return {
        query,
        problem: `(${missing}) is declared by no @custom-media of this stylesheet or of one it imports`
      };
    }

    resolved = splitCommas(resolved).map(each => {
      const whole = WHOLE_REFERENCE.exec(each)?.groups?.["name"];
      const definition = whole === undefined ? undefined : definitions.get(whole);
      return definition ?? each.replaceAll(REFERENCE, (_, name: string) => asCondition(definitions.get(name) ?? NEVER));
    }).join(", ").replaceAll(/(?<=^|,\s*)(?:true|false)(?=\s*(?:,|$))/gu, word => (word === "true" ? "all" : "not all"));
  }

  return {
    query,
    problem: `@custom-media ${query} stands for itself`
  };
}
