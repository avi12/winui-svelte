import { lowerContainers } from "./containers/containers.ts";
import { elementValueEdits } from "./functions/element-values.ts";
import { checkInherit } from "./functions/inherit-check.ts";
import { giveInheritedProperties } from "./functions/inherited-properties.ts";
import { removeDeclaration } from "./declaration-ranges.ts";
import { workOutValues } from "./functions/lowered-values.ts";
import { giveMarkers } from "./has/conditions.ts";
import { applyMoves } from "./containers/reorder.ts";
import type { Move } from "./containers/reorder.ts";
import type { Context } from "./selectors/context.ts";
import { styleEdits } from "./style-edits.ts";
import type { Edit } from "./style-edits.ts";
import { textValueEdits } from "./text/relative-text.ts";
import { liftScrolling } from "#src/css/translate/scroll/scroller/scroll-lift.js";
import { templateElements } from "./selectors/template-elements.ts";
import type { TemplateElement } from "./selectors/template-elements.ts";
import type { EachFacts } from "./selectors/markup/each-facts.ts";
import { CssSyntaxError, parseCss } from "#src/css/parse/syntax/parser.js";
import { type Diagnostic, SEVERITY_ERROR } from "#src/css/translate/types.js";
import type { AST } from "svelte/compiler";
import { templateAst } from "#src/css/parse/syntax/template-ast.js";

// The generated classes join the element's class attribute, or make one.
function classEdit({ element, names }: {
  element: TemplateElement;
  names: readonly string[];
}) {
  const text = names.join(" ");
  const { classEnd, classSource, nameEnd } = element;
  const hasText = classEnd !== null;
  if (hasText) {
    return {
      start: classEnd,
      end: classEnd,
      text: ` ${text}`
    } satisfies Edit;
  }

  const isExpression = classSource !== null;
  return isExpression ? {
    start: classSource.start,
    end: classSource.end,
    text: `${classSource.start === classSource.end ? " " : ""}class={[${classSource.expression}, ${JSON.stringify(text)}]}`
  } satisfies Edit : {
    start: nameEnd,
    end: nameEnd,
    text: ` class="${text}"`
  } satisfies Edit;
}

// A place among an {#each}'s items is a class with its expression, and the index the expression reads gets a name.
function computedEdits({ computed }: Context) {
  const indexes = new Set<EachFacts>();
  const directives = [...computed].flatMap(([element, names]) => {
    const { each } = element.level;
    if (each !== null) {
      indexes.add(each);
    }

    return [...names].map(name => ({
      start: element.nameEnd,
      end: element.nameEnd,
      text: ` class:${name}={${element.computedClasses.get(name) ?? ""}}`
    } satisfies Edit));
  });
  return [...directives, ...[...indexes].flatMap(({ index, indexAt }) => (indexAt === null ? [] : [{
    start: indexAt,
    end: indexAt,
    text: `, ${index}`
  } satisfies Edit]))];
}

// An edit inside the range another one replaces is part of that one.
function isInside({ edit, other }: {
  edit: Edit;
  other: Edit;
}) {
  const isEmpty = edit.start === edit.end;
  const isInsideEmpty = other.start < edit.start && edit.end < other.end;
  const isInsideRange = other.start <= edit.start && edit.end <= other.end;
  const isWithin = isEmpty ? isInsideEmpty : isInsideRange;
  return other !== edit && isWithin && other.end - other.start > edit.end - edit.start;
}

/**
 * The source with each edit applied (an edit inside another one's range is
 * part of that one), then the moves.
 */
export function applyEdits({ source, edits, moves = [] }: {
  source: string;
  edits: readonly Edit[];
  moves?: readonly Move[];
}) {
  const applied = edits.filter(edit => !edits.some(other => isInside({
    edit,
    other
  })));
  let text = source;
  // From the end back; at one place the text that is replaced goes before what is put in front of it
  for (const edit of applied.toSorted((first, second) => second.start - first.start || second.end - first.end)) {
    text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  }

  function shift(offset: number) {
    let shifted = offset;
    for (const edit of applied) {
      const isBefore = edit.end <= offset;
      shifted += isBefore ? edit.text.length - (edit.end - edit.start) : 0;
    }

    return shifted;
  }
  return applyMoves({
    text,
    moves,
    shift
  });
}

function parseTemplate(source: string) {
  try {
    return templateAst(source);
  } catch {
    return null;
  }
}

function styleOf(root: AST.Root | null) {
  const content = root?.css?.content;
  const isMissing = root === null || content === undefined;
  return isMissing ? null : {
    root,
    start: content.start,
    end: content.end
  };
}

function cssBlocks(css: string) {
  try {
    return parseCss(css);
  } catch (error) {
    const isSyntaxError = error instanceof CssSyntaxError;
    if (isSyntaxError) {
      return null;
    }

    throw error;
  }
}

/**
 * Rewrites a component so a Style can express what a selector says about an
 * element's surroundings. A Style applies to one element by its type and classes;
 * the markup is known at build time, so each descendant, child or sibling
 * selector, position (`:nth-child()`), attribute, id and list (`:is()`) is
 * matched against the template and its subject elements are given a generated
 * class (`wsc-1`), which the selector then names. What it asks of another
 * element's state (`.list:hover .item`) becomes a class the window turns on.
 * The returned source is what Svelte and the sheet translation should both
 * compile.
 *
 * A selector that depends on what neither the markup nor the window fixes
 * (siblings in an `{#each}` or beside a component) comes back as a diagnostic
 * with the line, and stays as written.
 */
export function resolveRelationalSelectors({ source, file }: {
  source: string;
  file: string;
}) {
  const diagnostics: Diagnostic[] = [];
  const unchanged = {
    source,
    diagnostics
  };
  const style = styleOf(parseTemplate(source));
  const hasNoStyle = style === null;
  if (hasNoStyle) {
    return unchanged;
  }

  const css = source.slice(style.start, style.end);
  const blocks = cssBlocks(css);
  const isUnreadable = blocks === null;
  if (isUnreadable) {
    return unchanged;
  }

  const context: Context = {
    source,
    file,
    cssStart: style.start,
    css,
    elements: templateElements({
      root: style.root,
      source
    }),
    names: new Map(),
    resolved: new Map(),
    given: new Map(),
    marked: new Map(),
    computed: new Map(),
    prelude: [],
    diagnostics: []
  };
  const spent = workOutValues(blocks);
  checkInherit({
    context,
    blocks
  });
  giveInheritedProperties({
    context,
    blocks
  });
  const valueEdits = elementValueEdits({
    context,
    blocks
  });
  const textEdits = textValueEdits({
    context,
    blocks
  });
  const scrollEdits = liftScrolling({
    context,
    blocks
  });
  const lowering = lowerContainers({
    context,
    blocks
  });
  const edits = [
    ...spent.map(declaration => removeDeclaration({
      context,
      declaration
    })),
    ...valueEdits,
    ...textEdits,
    ...scrollEdits,
    ...lowering.edits,
    ...styleEdits({
      context,
      blocks
    })
  ];
  const hasErrors = context.diagnostics.some(({ severity }) => severity === SEVERITY_ERROR);
  if (hasErrors) {
    return {
      source,
      diagnostics: context.diagnostics
    };
  }

  giveMarkers(context);
  const markupEdits = [...context.given].map(([element, names]) => classEdit({
    element,
    names
  }));
  const preludeEdits = context.prelude.length === 0 ? [] : [{
    start: style.start,
    end: style.start,
    // On the line of the tag, so that the author's rules keep their places
    text: ` ${context.prelude.join(" ")} `
  } satisfies Edit];
  return {
    source: applyEdits({
      source,
      edits: [...edits, ...markupEdits, ...computedEdits(context), ...preludeEdits],
      moves: lowering.moves
    }),
    diagnostics: context.diagnostics
  };
}
