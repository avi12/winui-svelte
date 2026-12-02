import { unmount } from "svelte";
import type { Component } from "svelte";
import { auditTree } from "./audit-tree.ts";
import type { AuditHost } from "./audit-tree.ts";
import { levels } from "#src/components/generated/metadata.js";
import { mountOnTree } from "#src/renderer/tree/document.js";
import { createTreeRenderer, ElementNode, NodeType } from "#src/renderer/tree/tree.js";
import type { NativeHost, TreeNode } from "#src/renderer/tree/tree.js";

const DEFAULT_FONT_SIZE = 14;
const DEFAULT_FONT_WEIGHT = 400;
const NAME_PROPS = ["automationName", "label", "header", "content", "text", "placeholderText"];

const CONTROL_TYPES = new Map([
  ["SplitButton", "SplitButton"],
  ["HyperlinkButton", "Hyperlink"],
  ["CheckBox", "CheckBox"],
  ["RadioButton", "RadioButton"],
  ["Button", "Button"],
  ["TextBox", "Edit"],
  ["PasswordBox", "Edit"],
  ["AutoSuggestBox", "Edit"],
  ["ComboBox", "ComboBox"],
  ["Slider", "Slider"],
  ["NumberBox", "Spinner"],
  ["MenuFlyoutItem", "MenuItem"],
  ["TabViewItem", "TabItem"],
  ["ListViewItem", "ListItem"],
  ["TreeViewItem", "TreeItem"],
  ["TextBlock", "Text"]
]);

const noNativeHost: NativeHost<null> = {
  create: () => null,
  setAttribute() {},
  removeAttribute() {},
  removed() {},
  fragmentChanged() {},
  childrenChanged() {},
  listen: () => () => {}
};

const renderer = createTreeRenderer(noNativeHost);

const classByTag = new Map(Object.entries(levels).map(([className, level]) => [level.tag, className]));

type Node = ElementNode<null>;

function controlTypeOf(className: string) {
  let current: string | null = className;
  while (current !== null) {
    const type = CONTROL_TYPES.get(current);
    if (type !== undefined) {
      return type;
    }

    current = levels[current]?.parent ?? null;
  }

  return "Group";
}

function textOf(element: Node) {
  const pending: TreeNode<null>[] = [element];
  let text = "";
  while (pending.length > 0) {
    const node = pending.shift();
    if (node?.type === NodeType.TEXT) {
      text += node.value;
    }

    if (node?.type === NodeType.ELEMENT) {
      pending.unshift(...node.children);
    }
  }

  return text.trim();
}

// Svelte lowercases the attributes of a plain tag, so a prop is found by its lowercase name.
function attributeOf({ element, key }: {
  element: Node;
  key: string;
}) {
  const lowerKey = key.toLowerCase();
  for (const [name, value] of element.attributes) {
    if (name.toLowerCase() === lowerKey) {
      return value;
    }
  }

  return undefined;
}

function stringOf({ element, key }: {
  element: Node;
  key: string;
}) {
  const value = attributeOf({
    element,
    key
  });
  return typeof value === "string" ? value : "";
}

function nameOf(element: Node) {
  for (const key of NAME_PROPS) {
    const value = stringOf({
       element,
       key
    });
    if (value !== "") {
      return value;
    }
  }

  return textOf(element);
}

function sizeOf({ element, key }: {
  element: Node;
  key: string;
}) {
  const size = attributeOf({
    element,
    key
  });
  return Number(size ?? 1);
}

function describe(element: Node) {
  const className = classByTag.get(element.name) ?? "Element";
  const isEnabled = attributeOf({
    element,
    key: "isEnabled"
  }) !== false;
  const isTabStop = attributeOf({
    element,
    key: "isTabStop"
  }) !== false;
  return {
    className,
    controlType: controlTypeOf(className),
    name: nameOf(element),
    automationId: stringOf({
       element,
       key: "automationId"
    }),
    hasLabeledBy: attributeOf({
       element,
       key: "automationLabeledBy"
    }) !== undefined,
    accessKey: stringOf({
       element,
       key: "accessKey"
    }),
    isEnabled,
    isTabStop,
    isKeyboardFocusable: isEnabled && isTabStop,
    hasAccelerator: attributeOf({
       element,
       key: "keyboardAccelerators"
    }) !== undefined,
    width: sizeOf({
       element,
       key: "width"
    }),
    height: sizeOf({
       element,
       key: "height"
    }),
    foreground: null,
    background: null,
    fontSize: DEFAULT_FONT_SIZE,
    fontWeight: DEFAULT_FONT_WEIGHT
  };
}

const headlessHost: AuditHost<Node> = {
  childrenOf: element => element.children.filter(child => child instanceof ElementNode),
  describe
};

/**
 * Audits a component without a window: mounts it on an in-memory tree, reads
 * each control's props as the facts a screen reader would get, and runs the
 * rules that need no layout (unnamed button, unlabeled input, duplicate access
 * key, control the keyboard cannot reach, and a focusable element given a zero
 * width or height). Contrast needs resolved brushes and sizes need layout, so
 * `low-contrast-text` never fires here and a size counts only when set as a
 * prop; `auditAccessibility` on a laid-out window covers both.
 *
 * @param options - The component to mount, written with WinUI's tags, and its props.
 * @returns The findings, in tree order; empty when the component passes.
 */
export function auditComponent<Props extends object>({ component, props }: {
  component: Component<Props>;
  props: Props;
}) {
  const target = renderer.createFragment();
  const mounted = mountOnTree({
    component,
    props,
    renderer,
    target
  });
  const root = renderer.createElement("window-root");
  for (const child of target.children) {
    renderer.insert(root, child, null);
  }

  const findings = auditTree({
    root,
    host: headlessHost
  });
  void unmount(mounted);
  return findings;
}
