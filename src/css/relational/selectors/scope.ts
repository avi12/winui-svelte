import type { Instance } from "./instance-edits.ts";
import { handedSnippets, isSelectable, type StandInFacts, standInFacts, standInName } from "./markup/stand-in.ts";
import { classEditsOf, instancesIn, isClassAttribute, parsed, partsOf, QUOTES, replaceOrAdd, styleEditsOf, valueSource } from "./instance-edits.ts";
import type { AST } from "svelte/compiler";
import { hasStyleTarget } from "#src/components/elements/style-targets.js";
import { applyEdits } from "#src/css/relational/relational.js";

// Where `</Name>` starts when the instance has one.
function closingTagStart({ source, instance }: {
  source: string;
  instance: Instance;
}) {
  const text = source.slice(instance.start, instance.end);
  const index = text.lastIndexOf(`</${instance.name}`);
  const isClosed = index > 0 && text.slice(index).trimEnd().endsWith(">");
  return isClosed ? instance.start + index : null;
}

// The attributes of an instance that name classes for an element the instance does not hold: a Style prop.
function styleProps(instance: Instance) {
  return instance.attributes.filter((attribute): attribute is AST.Attribute => (
    attribute.type === "Attribute" && hasStyleTarget(attribute.name)
  ));
}

// A Style prop's value takes the scope class, so the rules of the component's own `<style>` reach
// the class it names: quoted text gets it appended, an expression becomes `[expression, "svelte-x"]`
// (a Style object or class names, then the scope; the runtime reads the pair).
function styleScopeEdits({ source, instance, scope }: {
  source: string;
  instance: Instance;
  scope: string;
}) {
  const hasNoScope = scope === "";
  if (hasNoScope) {
    return [];
  }

  return styleProps(instance).flatMap(attribute => {
    const isFlag = attribute.value === true;
    if (isFlag) {
      return [];
    }

    const isQuoted = QUOTES.has(source.charAt(attribute.end - 1));
    if (isQuoted) {
      return [{
        start: attribute.end - 1,
        end: attribute.end - 1,
        text: ` ${scope}`
      }];
    }

    return [{
      start: attribute.start,
      end: attribute.end,
      text: `${attribute.name}={[${valueSource({
        source,
        value: attribute.value
      })}, ${JSON.stringify(scope)}]}`
    }];
  });
}

// The class attribute a stand-in gets: the instance's own classes and the classes its Style props name,
// so Svelte counts a rule for them as used. Static text stays text (Svelte reads it exactly);
// anything dynamic becomes a list (Svelte then keeps every class rule).
function standInClassEdits({ source, instance }: {
  source: string;
  instance: Instance;
}) {
  const named = styleProps(instance);
  const hasNone = named.length === 0;
  if (hasNone) {
    return [];
  }

  const written = instance.attributes.find(isClassAttribute);
  const values = [...written === undefined ? [] : [written], ...named].flatMap(attribute => (
    attribute.type === "Attribute" ? [attribute.value] : []
  ));
  const isStatic = values.every(value => value === true || partsOf(value).every(part => part.type === "Text"));
  const text = isStatic ? `class="${values.flatMap(partsOf).map(part => part.type === "Text" ? part.data : "").join(" ")}"` : `class={[${values.map(value => valueSource({
    source,
    value
  })).join(", ")}]}`;
  return [replaceOrAdd({
    instance,
    written,
    text
  })];
}

// A component instance written as an element that keeps only what selectors see.
function standIn({ source, instance, facts }: {
  source: string;
  instance: Instance;
  facts: StandInFacts;
}) {
  const element = standInName({
    name: instance.name,
    facts
  });
  const nameStart = instance.start + 1;
  const nameEnd = nameStart + instance.name.length;
  const closing = closingTagStart({
    source,
    instance
  });
  const dropped = instance.attributes.filter(attribute => (
    !isClassAttribute(attribute) && attribute.type !== "SpreadAttribute" && attribute.type !== "ClassDirective" && !isSelectable({
      attribute,
      facts
    })
  )).map(attribute => ({
    start: attribute.start,
    end: attribute.end,
    text: ""
  }));
  const rendered = handedSnippets({
    attributes: instance.attributes,
    facts
  });
  const isSelfClosing = closing === null && rendered !== "";
  return [{
    start: nameStart,
    end: nameEnd,
    text: element
  }, ...closing === null ? [] : [{
    start: closing,
    end: closing + 2 + instance.name.length,
    text: `${rendered}</${element}`
  }], ...isSelfClosing ? [{
    start: source.lastIndexOf("/", instance.end),
    end: instance.end,
    text: `>${rendered}</${element}>`
  }] : [], ...standInClassEdits({
    source,
    instance
  }), ...dropped];
}

/**
 * The component with its scope class added to every component instance it
 * writes (`<TextBlock class="title">` becomes `class="title svelte-x"`, an
 * expression becomes `[expr, "svelte-x"]`), so a rule in its `<style>` reaches
 * its own instances and only them. Svelte adds the class to the elements.
 * `scopeOf` maps the style text to the class (none: no scope class, only the directives lowered).
 */
export function withScopedInstances({ source, scopeOf = () => "" }: {
  source: string;
  scopeOf?: (css: string) => string;
}) {
  const root = parsed(source);
  const isUnreadable = root === null;
  if (isUnreadable) {
    return source;
  }

  const scope = root.css === null ? "" : scopeOf(root.css.content.styles);
  return applyEdits({
    source,
    edits: instancesIn(root).flatMap(instance => [...classEditsOf({
      source,
      instance,
      scope
    }), ...styleScopeEdits({
      source,
      instance,
      scope
    }), ...styleEditsOf({
      source,
      instance
    })])
  });
}

/**
 * The component with each instance written as an element: the WinUI element a
 * component of the package writes when the style names it (`check-box`), else
 * `<winui-instance>`. It keeps its `class`, its spreads and the attributes the
 * style names: Svelte then matches and scopes the rules against instances too,
 * and its output is the sheet the translator reads.
 */
export function withInstancesAsElements(source: string) {
  const root = parsed(source);
  const isUnreadable = root === null;
  if (isUnreadable) {
    return source;
  }

  const facts = standInFacts(root);
  return applyEdits({
    source,
    edits: instancesIn(root).flatMap(instance => standIn({
      source,
      instance,
      facts
    }))
  });
}
