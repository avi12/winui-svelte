import { attributeFacts } from "./markup/attribute-facts.ts";
import type { AttributeFact } from "./markup/attribute-facts.ts";
import { classFacts } from "./markup/class-facts.ts";
import type { ClassSource, ElementLike } from "./markup/class-facts.ts";
import { eachFacts } from "./markup/each-facts.ts";
import type { EachFacts } from "./markup/each-facts.ts";
import { packageComponentsOf, packageTagOf } from "./markup/package-components.ts";
import type { PackageComponents } from "./markup/package-components.ts";
import { createSnippetSites } from "./markup/snippet-sites.ts";
import type { AST } from "svelte/compiler";

/**
 * A component's markup as the selectors of its `<style>` see it: the elements
 * it writes itself, each with the facts a relational selector asks about. What
 * is not known at build time (a component's own root, an `{#if}`, an `{#each}`,
 * a snippet render) is a level that is not `isStatic`: an element in it, or next
 * to something in it, has no fixed position among its siblings.
 */
export interface TemplateElement {
  name: string;
  /** The WinUI element it writes (`check-box` for a `<CheckBox>` of the package); null for a component of the app's. */
  tag: string | null;
  /** Whether it is a component instance: matched by selectors, but never lowered as a container or a child of one. */
  isInstance: boolean;
  /** The classes the markup writes, in `class="..."`. */
  classes: readonly string[];
  /** The classes `class:name={...}` directives add when their condition holds. */
  conditionalClasses: readonly string[];
  /** Whether the class is also set by an expression or a spread: what it has cannot be told. */
  hasDynamicClass: boolean;
  /** The attributes the markup writes. */
  attributes: readonly AttributeFact[];
  /** Whether a spread may add attributes. */
  hasSpread: boolean;
  /** Whether text is written directly inside it. */
  hasText: boolean;
  /** The class attribute that is an expression, or the spreads that may hold the class when there is no attribute. */
  classSource: ClassSource | null;
  /** Where the opening tag's name ends in the source: a class goes here when there is no class attribute. */
  nameEnd: number;
  /** Where a class can be appended inside a static `class="..."`, or null when there is none to append to. */
  classEnd: number | null;
  parent: TemplateElement | null;
  level: Level;
  /** Where the element starts and ends in the source. */
  start: number;
  end: number;
  /** The nodes written directly inside it. */
  childLevel: Level;
  /** The classes the build turns on by an expression (the place among an `{#each}`'s items), each with it. */
  computedClasses: Map<string, string>;
}

/** The nodes written next to each other in one place. */
export interface Level {
  /** Whether they are all the nodes of an element, with nothing before or after them. */
  isWhole: boolean;
  /** Whether they are written once for each item of an `{#each}`. */
  isRepeated: boolean;
  /** The `{#each}` whose items they are, directly; null for any other place. */
  each: EachFacts | null;
  /** The level the block they are in stands in, and its place there; null outside a block. */
  outer: {
    readonly level: Level;
    readonly place: number;
  } | null;
  /** Whether a component of the app's, a snippet render or other markup this file does not write is among them. */
  hasUnseen: boolean;
  /** Whether a block among them holds such markup. */
  hasNestedUnseen: boolean;
  items: (TemplateElement | null)[];
  /** Whether the items are all there is: no block or component among them, and a known parent. */
  isStatic: boolean;
  /** Whether the elements and component instances among them are in a fixed order: what a sibling combinator needs. */
  isOrdered: boolean;
  /** Whether an `{#if}`, `{#each}`, `{#key}` or `{#await}` is among them: the number of elements depends on data. */
  hasBlock: boolean;
  /** Whether a component, a snippet render or other markup that is not an element is among them. */
  hasOpaque: boolean;
  /** Whether a block among them holds such markup. */
  hasNestedOpaque: boolean;
}

type TemplateNode = AST.Fragment["nodes"][number];

interface Walk {
  source: string;
  components: PackageComponents;
  elements: TemplateElement[];
  snippets: ReturnType<typeof createSnippetSites<TemplateElement>>;
}

// A component instance is an element to a selector, as the stand-in the build gives Svelte's matcher.
const ELEMENT_TYPES: ReadonlySet<string> = new Set(["RegularElement", "Component", "SvelteComponent", "SvelteSelf"]);
// What is written among elements and is none itself.
const MARKUP_TYPES: ReadonlySet<string> = new Set(["Text", "Comment", "ConstTag"]);

function emptyLevel(facts: Partial<Level> = {}) {
  return {
    items: [],
    isStatic: false,
    isOrdered: false,
    hasBlock: false,
    hasOpaque: false,
    hasNestedOpaque: false,
    isWhole: false,
    isRepeated: false,
    each: null,
    outer: null,
    hasUnseen: false,
    hasNestedUnseen: false,
    ...facts
  } satisfies Level;
}

function addElement({ walk, node, parent, level }: {
  walk: Walk;
  node: ElementLike;
  parent: TemplateElement | null;
  level: Level;
}) {
  const childLevel = emptyLevel({
    isStatic: true,
    isOrdered: true,
    isWhole: true
  });
  const isInstance = node.type !== "RegularElement";
  const name = node.name.toLowerCase();
  const element: TemplateElement = {
    name,
    tag: isInstance ? packageTagOf({
      name,
      components: walk.components
    }) : name,
    isInstance,
    ...classFacts({
      element: node,
      source: walk.source
    }),
    ...attributeFacts(node.attributes),
    hasText: node.fragment.nodes.some(child => child.type === "ExpressionTag" || child.type === "HtmlTag" || (child.type === "Text" && child.data.trim() !== "")),
    nameEnd: node.start + 1 + node.name.length,
    parent,
    level,
    start: node.start,
    end: node.end,
    childLevel,
    computedClasses: new Map()
  };
  level.items.push(element);
  walk.elements.push(element);

  if (element.isInstance) {
    level.isStatic = false;
    level.hasOpaque = true;
    level.hasUnseen ||= element.tag === null;
    walk.snippets.handed({
      attributes: node.attributes,
      holder: element
    });
  }

  addNodes({
    walk,
    nodes: node.fragment.nodes,
    parent: element,
    level: childLevel
  });
}

// The fragments of a block, each a level of its own: what is in them depends on the data.
function blockFragments(node: TemplateNode) {
  switch (node.type) {
    case "IfBlock":
      return [node.consequent, node.alternate ?? null];
    case "EachBlock":
      return [node.body, node.fallback ?? null];
    case "KeyBlock":
      return [node.fragment];
    case "AwaitBlock":
      return [node.pending, node.then, node.catch];
    case "SvelteBoundary":
      return [node.fragment];
    default:
      return null;
  }
}

function isElementLike(node: TemplateNode): node is ElementLike {
  return ELEMENT_TYPES.has(node.type);
}

// The snippets' own elements, each where the component puts it.
function addSnippets(walk: Walk) {
  for (let snippet = walk.snippets.next(); snippet !== null; snippet = walk.snippets.next()) {
    addNodes({
      walk,
      nodes: snippet.node.body.nodes,
      parent: snippet.holder,
      level: emptyLevel({ isRepeated: true })
    });
  }
}

// A snippet and the tag that renders one, kept to be placed once every element is known.
function noteSnippet({ walk, node, parent }: {
  walk: Walk;
  node: TemplateNode;
  parent: TemplateElement | null;
}) {
  const isSnippet = node.type === "SnippetBlock";
  if (isSnippet) {
    walk.snippets.add({
      node,
      writtenIn: parent?.isInstance === true ? parent : null
    });
  }

  const isRender = node.type === "RenderTag";
  if (isRender) {
    walk.snippets.rendered({
      node,
      holder: parent
    });
  }
}

// What a node that is no element does to the order of its siblings.
function noteUnordered({ level, node, isBlock }: {
  level: Level;
  node: TemplateNode;
  isBlock: boolean;
}) {
  const isText = node.type === "ExpressionTag";
  if (!isText) {
    level.items.push(null);
  }

  level.isStatic = false;
  level.isOrdered = false;
  level.hasBlock ||= isBlock;
  level.hasOpaque ||= !isBlock;
  level.hasUnseen ||= !isBlock && !isText && node.type !== "SnippetBlock";
}

function addNodes({ walk, nodes, parent, level }: {
  walk: Walk;
  nodes: readonly TemplateNode[];
  parent: TemplateElement | null;
  level: Level;
}) {
  for (const node of nodes) {
    if (isElementLike(node)) {
      addElement({
        walk,
        node,
        parent,
        level
      });
      continue;
    }

    noteSnippet({
      walk,
      node,
      parent
    });
    const fragments = blockFragments(node);
    const isMarkup = MARKUP_TYPES.has(node.type);
    if (isMarkup) {
      continue;
    }

    noteUnordered({
      level,
      node,
      isBlock: fragments !== null
    });
    addFragments({
      walk,
      node,
      fragments: fragments ?? [],
      parent,
      level
    });
  }
}

// What a block may put among its siblings, each fragment a level of its own.
function addFragments({ walk, node, fragments, parent, level }: {
  walk: Walk;
  node: TemplateNode;
  fragments: NonNullable<ReturnType<typeof blockFragments>>;
  parent: TemplateElement | null;
  level: Level;
}) {
  for (const [iFragment, fragment] of fragments.entries()) {
    // The second fragment of an {#each} is what stands there when it has no item
    const isItem = node.type === "EachBlock" && iFragment === 0;
    const inner = emptyLevel({
      isRepeated: level.isRepeated || isItem,
      each: isItem ? eachFacts({
        node,
        source: walk.source
      }) : null,
      outer: {
        level,
        place: level.items.length - 1
      }
    });
    addNodes({
      walk,
      nodes: fragment?.nodes ?? [],
      parent,
      level: inner
    });
    level.hasNestedOpaque ||= inner.hasOpaque || inner.hasNestedOpaque;
    level.hasNestedUnseen ||= inner.hasUnseen || inner.hasNestedUnseen;
  }
}

/** Every element a component's markup writes, in document order. */
export function templateElements({ root, source }: {
  root: AST.Root;
  source: string;
}) {
  const walk: Walk = {
    source,
    components: packageComponentsOf(root),
    elements: [],
    snippets: createSnippetSites()
  };
  addNodes({
    walk,
    nodes: root.fragment.nodes,
    parent: null,
    level: emptyLevel()
  });
  addSnippets(walk);
  return walk.elements.toSorted((first, second) => first.start - second.start);
}
