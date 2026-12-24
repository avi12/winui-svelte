import type { AST } from "svelte/compiler";
import { valueParts } from "./attribute-facts.ts";
import { classNamesOf, namesIn, NO_NAMES } from "./class-names.ts";

const QUOTES: ReadonlySet<string> = new Set(["\"", "'"]);

/** A node of the markup a selector may match. */
export type ElementLike = AST.RegularElement | AST.Component | AST.SvelteComponent | AST.SvelteSelf;

/** A class only the running app knows: what gives it, and where a class attribute that joins to it goes. */
export interface ClassSource {
  readonly expression: string;
  readonly start: number;
  readonly end: number;
}

// The expression that gives an element its class, or the spreads that may.
function classSourceOf({ element, source }: {
  element: ElementLike;
  source: string;
}) {
  const written = element.attributes.find(attribute => attribute.type === "Attribute" && attribute.name === "class");
  const isExpression = written?.type === "Attribute" && source.charAt(written.end - 1) === "}";
  if (isExpression) {
    const text = source.slice(written.start, written.end);
    return {
      expression: text.slice(text.indexOf("{") + 1, -1),
      start: written.start,
      end: written.end
    } satisfies ClassSource;
  }

  const spreads = element.attributes.filter(({ type }) => type === "SpreadAttribute");
  const last = element.attributes.at(-1);
  const isSpread = written === undefined && spreads.length > 0 && last !== undefined;
  return isSpread ? {
    expression: `{ ${spreads.map(({ start, end }) => source.slice(start + 1, end - 1)).join(", ")} }.class`,
    start: last.end,
    end: last.end
  } satisfies ClassSource : null;
}

// The classes a `class` attribute gives, whatever way it is written.
function attributeClasses(attribute: AST.Attribute) {
  const parts = valueParts(attribute.value);
  const isWhole = parts.length === 1;
  const read = parts.map(part => {
    if (part.type === "Text") {
      return {
        ...NO_NAMES,
        always: namesIn(part.data)
      };
    }

    // An expression beside a text may be part of the same name (`class="row{index}"`)
    return isWhole ? classNamesOf(part.expression) : {
      ...NO_NAMES,
      hasOthers: true
    };
  });
  return {
    always: read.flatMap(({ always }) => always),
    sometimes: read.flatMap(({ sometimes }) => sometimes),
    hasOthers: read.some(({ hasOthers }) => hasOthers),
    hasValue: parts.length > 0
  };
}

/** What the markup says of an element's class, and where another class can join it. */
export function classFacts({ element, source }: {
  element: ElementLike;
  source: string;
}) {
  const classes: string[] = [];
  const conditionalClasses: string[] = [];
  let hasDynamicClass = false;
  let classEnd: number | null = null;
  for (const attribute of element.attributes) {
    const isSpread = attribute.type === "SpreadAttribute";
    const isDirective = attribute.type === "ClassDirective";
    const isClassAttribute = attribute.type === "Attribute" && attribute.name === "class";

    hasDynamicClass ||= isSpread;

    if (isDirective) {
      conditionalClasses.push(attribute.name);
    }

    if (!isClassAttribute) {
      continue;
    }

    const { always, sometimes, hasOthers, hasValue } = attributeClasses(attribute);
    classes.push(...always);
    conditionalClasses.push(...sometimes);
    hasDynamicClass ||= hasOthers;
    const isQuoted = QUOTES.has(source.charAt(attribute.end - 1));
    const canAppend = isQuoted && hasValue;
    classEnd = canAppend ? attribute.end - 1 : null;
  }

  return {
    classes,
    conditionalClasses,
    hasDynamicClass,
    classEnd,
    classSource: classSourceOf({
      element,
      source
    })
  };
}
