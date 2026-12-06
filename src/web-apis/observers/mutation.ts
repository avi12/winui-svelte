import { requireContext } from "./context.ts";
import { DomNode, NodeType } from "#src/renderer/tree/dom.js";
import type {
  CommentNode,
  ParentNode,
  TextNode,
  TreeNode,
  TreeRenderer
} from "#src/renderer/tree/dom.js";

/** The kinds of change a `MutationRecord` is about. */
export const MutationRecordType = {
  ATTRIBUTES: "attributes",
  CHARACTER_DATA: "characterData",
  CHILD_LIST: "childList"
} as const;
/** One of the values of `MutationRecordType`. */
export type MutationRecordType = (typeof MutationRecordType)[keyof typeof MutationRecordType];

/** The options of `MutationObserver.observe`. */
export interface MutationObserverInit {
  readonly childList?: boolean;
  readonly attributes?: boolean;
  readonly characterData?: boolean;
  readonly subtree?: boolean;
  readonly attributeOldValue?: boolean;
  readonly characterDataOldValue?: boolean;
  readonly attributeFilter?: readonly string[];
}

/** One change to the tree, as `MutationRecord`. */
export interface MutationRecord {
  readonly type: MutationRecordType;
  readonly target: object;
  readonly addedNodes: readonly object[];
  readonly removedNodes: readonly object[];
  readonly previousSibling: object | null;
  readonly nextSibling: object | null;
  readonly attributeName: string | null;
  readonly attributeNamespace: null;
  readonly oldValue: string | null;
}

interface MutationRegistration {
  readonly node: object;
  readonly init: MutationObserverInit;
}

function recordOf(changes: Partial<MutationRecord> & Pick<MutationRecord, "type" | "target">) {
  return {
    addedNodes: [],
    removedNodes: [],
    previousSibling: null,
    nextSibling: null,
    attributeName: null,
    attributeNamespace: null,
    oldValue: null,
    ...changes
  } satisfies MutationRecord;
}

function isTreeNode(value: object): value is DomNode<unknown> {
  return value instanceof DomNode;
}

function siblingsAround({ parent, anchor }: {
  parent: ParentNode<unknown>;
  anchor: TreeNode<unknown> | null;
}) {
  const children = parent.children;
  const iAnchor = anchor === null ? children.length : children.indexOf(anchor);
  return {
    previousSibling: children[iAnchor - 1] ?? null,
    nextSibling: anchor
  };
}

function announce(record: MutationRecord) {
  for (const observer of requireContext().mutationObservers) {
    observer.collect(record);
  }
}

function hookRenderer(renderer: TreeRenderer<unknown>) {
  const known = requireContext().hooked;
  const isHooked = known.has(renderer);
  if (isHooked) {
    return;
  }

  const original = {
    insert: renderer.insert,
    remove: renderer.remove,
    clear: renderer.clear,
    setAttribute: renderer.setAttribute,
    removeAttribute: renderer.removeAttribute,
    setText: renderer.setText
  };
  function detach(node: TreeNode<unknown>) {
    const { parent } = node;
    const isLoose = parent === null;
    if (isLoose) {
      return;
    }

    const iNode = parent.children.indexOf(node);
    announce(
      recordOf({
        type: MutationRecordType.CHILD_LIST,
        target: parent,
        removedNodes: [node],
        previousSibling: parent.children[iNode - 1] ?? null,
        nextSibling: parent.children[iNode + 1] ?? null
      })
    );
  }
  renderer.insert = (parent, node, anchor) => {
    const isFragment = node.type === NodeType.FRAGMENT;
    const added = isFragment ? [...node.children] : [node];
    if (!isFragment) {
      detach(node);
    }

    const around = siblingsAround({
      parent,
      anchor
    });
    original.insert(parent, node, anchor);
    announce(
      recordOf({
        type: MutationRecordType.CHILD_LIST,
        target: parent,
        addedNodes: added,
        ...around
      })
    );
  };
  renderer.remove = node => {
    detach(node);
    original.remove(node);
  };
  renderer.clear = parent => {
    const removedNodes = [...parent.children];
    original.clear(parent);
    const hasRemoved = removedNodes.length > 0;
    if (hasRemoved) {
      announce(
        recordOf({
          type: MutationRecordType.CHILD_LIST,
          target: parent,
          removedNodes
        })
      );
    }
  };
  renderer.setAttribute = (element, name, value) => {
    const oldValue = element.getAttribute(name);
    original.setAttribute(element, name, value);
    announce(
      recordOf({
        type: MutationRecordType.ATTRIBUTES,
        target: element,
        attributeName: name,
        oldValue
      })
    );
  };
  renderer.removeAttribute = (element, name) => {
    const oldValue = element.getAttribute(name);
    original.removeAttribute(element, name);
    announce(
      recordOf({
        type: MutationRecordType.ATTRIBUTES,
        target: element,
        attributeName: name,
        oldValue
      })
    );
  };
  renderer.setText = (node: TextNode<unknown> | CommentNode<unknown>, text) => {
    const oldValue = node.value;
    original.setText(node, text);
    announce(
      recordOf({
        type: MutationRecordType.CHARACTER_DATA,
        target: node,
        oldValue
      })
    );
  };
  known.set(renderer, () => Object.assign(renderer, original));
}

function isWithin({ node, ancestor }: {
  node: object;
  ancestor: object;
}) {
  let current: object | null = node;
  while (current !== null) {
    const isAncestor = current === ancestor;
    if (isAncestor) {
      return true;
    }

    current = isTreeNode(current) ? current.parent : null;
  }

  return false;
}

function listens({ init, record }: {
  init: MutationObserverInit;
  record: MutationRecord;
}) {
  const isAttribute = record.type === MutationRecordType.ATTRIBUTES;
  const filter = init.attributeFilter;
  const isFiltered = isAttribute && filter !== undefined && !filter.includes(record.attributeName ?? "");
  const hasAttributeInterest = init.attributeOldValue !== undefined || filter !== undefined;
  const isWanted = {
    [MutationRecordType.ATTRIBUTES]: init.attributes ?? hasAttributeInterest,
    [MutationRecordType.CHARACTER_DATA]: init.characterData ?? init.characterDataOldValue !== undefined,
    [MutationRecordType.CHILD_LIST]: init.childList ?? false
  }[record.type];
  return isWanted && !isFiltered;
}

/** Calls back with the changes made to the tree of elements and text under a node. */
export class MutationObserver {
  private readonly callback: (records: MutationRecord[], observer: MutationObserver) => void;
  private readonly registrations: MutationRegistration[] = [];
  private records: MutationRecord[] = [];
  private isScheduled = false;

  constructor(callback: (records: MutationRecord[], observer: MutationObserver) => void) {
    requireContext();
    this.callback = callback;
  }

  /** Starts watching the node for the kinds of change `init` names. */
  observe(target: object, init: MutationObserverInit) {
    if (!isTreeNode(target)) {
      throw new TypeError("the target is not a node of the tree");
    }

    const hasNamedKind = init.childList === true || init.attributes === true || init.characterData === true;
    const hasImpliedKind = init.attributeOldValue !== undefined || init.attributeFilter !== undefined ||
      init.characterDataOldValue !== undefined;
    const hasKind = hasNamedKind || hasImpliedKind;
    if (!hasKind) {
      throw new TypeError("observe() needs childList, attributes or characterData");
    }

    hookRenderer(target.renderer);
    const index = this.registrations.findIndex(registration => registration.node === target);
    const hasPrevious = index >= 0;
    if (hasPrevious) {
      this.registrations.splice(index, 1);
    }

    this.registrations.push({
      node: target,
      init
    });
    requireContext().mutationObservers.add(this);
  }

  /** Stops watching and drops the changes not yet delivered. */
  disconnect() {
    this.registrations.length = 0;
    this.records = [];
    requireContext().mutationObservers.delete(this);
  }

  /** Takes the changes not yet delivered. */
  takeRecords() {
    const taken = this.records;
    this.records = [];
    return taken;
  }

  /** Called by the tree for every change; keeps the ones this observer watches for. */
  collect(record: MutationRecord) {
    const matching = this.registrations.find(registration => {
      const isTarget = registration.node === record.target;
      const isBelow = registration.init.subtree === true && isWithin({
        node: record.target,
        ancestor: registration.node
      });
      return (isTarget || isBelow) && listens({
        init: registration.init,
        record
      });
    });
    const isIgnored = matching === undefined;
    if (isIgnored) {
      return;
    }

    const init = matching.init;
    const isAttribute = record.type === MutationRecordType.ATTRIBUTES;
    const shouldKeepOldValue = isAttribute ? init.attributeOldValue === true : init.characterDataOldValue === true;
    this.records.push(
      shouldKeepOldValue ? record : {
        ...record,
        oldValue: null
      }
    );
    this.scheduleDelivery();
  }

  private scheduleDelivery() {
    if (this.isScheduled) {
      return;
    }

    this.isScheduled = true;
    requireContext().schedule(() => {
      this.isScheduled = false;
      const records = this.takeRecords();
      const hasRecords = records.length > 0;
      if (hasRecords) {
        this.callback(records, this);
      }
    });
  }
}
