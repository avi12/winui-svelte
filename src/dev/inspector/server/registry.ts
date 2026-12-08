import { InspectKind } from "#src/dev/inspector/schema.js";
import type { InspectEntry, InspectRequest, InspectResponse } from "#src/dev/inspector/schema.js";
import { propsOf, sourceOf } from "#src/dev/inspector/values.js";
import { NodeType } from "#src/renderer/tree/tree.js";
import type { TreeRenderer } from "#src/renderer/tree/dom.js";
import type { ElementNode } from "#src/renderer/tree/tree.js";

/** What the platform says of an element's control. */
interface ControlFacts {
  readonly name: string;
  readonly controlType: string;
  readonly width: number;
  readonly height: number;
}

interface Inspection<Native> {
  readonly renderer: TreeRenderer<Native>;
  /** Null for an element with no control, a collapsed one, or one that is not visual. */
  describe(element: ElementNode<Native>): ControlFacts | null;
}

/**
 * Follows the elements a renderer makes from now on (held weakly), and answers
 * questions about the ones that are in a tree at the time of asking.
 */
export function createInspection<Native>({ renderer, describe }: Inspection<Native>) {
  const made = new Map<number, WeakRef<ElementNode<Native>>>();
  const ids = new WeakMap<ElementNode<Native>, number>();
  const collected = new FinalizationRegistry<number>(id => made.delete(id));
  const create = renderer.createElement.bind(renderer);
  let lastId = 0;
  renderer.createElement = tag => {
    const element = create(tag);
    lastId++;
    ids.set(element, lastId);
    made.set(lastId, new WeakRef(element));
    collected.register(element, lastId);
    return element;
  };

  function summaryOf(element: ElementNode<Native>) {
    const facts = describe(element);
    return {
      facts,
      summary: {
        id: ids.get(element) ?? 0,
        type: element.name,
        name: String(element.attributes.get("name") ?? ""),
        automationName: facts?.name ?? "",
        controlType: facts?.controlType ?? "",
        source: sourceOf(element)
      }
    };
  }

  function entryOf(element: ElementNode<Native>) {
    const children: InspectEntry[] = [];
    for (const child of element.children) {
      if (child.type === NodeType.ELEMENT) {
        children.push(entryOf(child));
      }
    }

    return {
      ...summaryOf(element).summary,
      children
    };
  }

  function tree() {
    const roots = [...made.values()].flatMap(reference => {
      const element = reference.deref();
      const isRoot = element?.parent?.type === NodeType.FRAGMENT;
      return element !== undefined && isRoot ? [entryOf(element)] : [];
    });
    return {
      kind: InspectKind.TREE,
      roots
    };
  }

  function attachedElement(id: number) {
    const element = made.get(id)?.deref();
    const isAttached = element !== undefined && element.parent !== null;
    return isAttached ? element : null;
  }

  function details(id: number) {
    const element = attachedElement(id);
    if (element === null) {
      return {
        kind: InspectKind.ERROR,
        message: `no element ${id} is in the tree`
      };
    }

    const { facts, summary } = summaryOf(element);
    return {
      kind: InspectKind.ELEMENT,
      element: {
        ...summary,
        props: propsOf(element.attributes),
        size: facts === null ? null : {
          width: facts.width,
          height: facts.height
        }
      }
    };
  }

  // A live edit: it shows at once and lasts until the component sets the prop again.
  // The element's `source` says where a tool writes the change into the markup.
  function change({ id, name, value }: {
    id: number;
    name: string;
    value: string | number | boolean;
  }) {
    attachedElement(id)?.setAttribute(name, value);
    return details(id);
  }

  return {
    answer(request: InspectRequest) {
      let response: InspectResponse;
      switch (request.kind) {
        case InspectKind.TREE:
          response = tree();
          break;
        case InspectKind.SET:
          response = change(request);
          break;
        case InspectKind.ELEMENT:
          response = details(request.id);
          break;
      }

      return response;
    }
  };
}
