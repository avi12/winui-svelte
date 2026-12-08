import type { ClassModel } from "#scripts/codegen/metadata/model.ts";
import { ItemsHost, itemsHosted, OverlayHost, overlayHosted } from "#scripts/codegen/tables.ts";
import { allBindables } from "#scripts/codegen/emit/level/members.ts";

// What a component that shows items by a snippet is made of, by host: the
// types of its props and of the component (items-props.ts), the call that
// connects the host, whether the app gets the list's handle, the props the
// host owns that the app can bind (the host reads and writes them through the
// component's `bound` bag), and the control's own snippet slots it owns besides
// (the component renders none of them; items-props.ts leaves them out of its
// props too).
const hosts = new Map<ItemsHost, {
  props: string;
  component: string;
  module: string;
  imports: string[];
  attach: string;
  hasHandle: boolean;
  bindables: string[];
  owned: string[];
}>([
  [
    ItemsHost.LIST,
    {
      props: "ListComponentProps",
      component: "ListComponent",
      module: "items-host.svelte.ts",
      imports: ["attachItems"],
      attach: "attachItems({ view: native, props: rest, selection: bound })",
      hasHandle: true,
      bindables: ["selectedKey", "selectedKeys"],
      owned: []
    }
  ],
  [
    ItemsHost.REPEATER,
    {
      props: "RepeaterComponentProps",
      component: "RepeaterComponent",
      module: "repeater-host.svelte.ts",
      imports: ["attachRepeaterItems", "RepeaterElement"],
      attach: "attachRepeaterItems({ owner: native, props: rest, kind: RepeaterElement.SLOT })",
      hasHandle: false,
      bindables: [],
      owned: []
    }
  ],
  [
    ItemsHost.ITEM_CONTAINER,
    {
      props: "SelectableRepeaterComponentProps",
      component: "SelectableRepeaterComponent",
      module: "items-view-host.svelte.ts",
      imports: ["attachItemsView"],
      attach: "attachItemsView({ view: native, props: rest, selection: bound })",
      hasHandle: false,
      bindables: ["selectedKey", "selectedKeys"],
      owned: []
    }
  ],
  [
    ItemsHost.TREE,
    {
      props: "TreeComponentProps",
      component: "TreeComponent",
      module: "tree-host.svelte.ts",
      imports: ["attachTree"],
      attach: "attachTree({ view: native, props: rest, bound })",
      hasHandle: false,
      bindables: ["selectedKey", "selectedKeys", "expandedKeys"],
      owned: ["rootNodes", "selectedNode", "selectedNodes"]
    }
  ]
]);

export function hostOf(name: string) {
  const kind = itemsHosted.get(name);
  return kind === undefined ? undefined : hosts.get(kind);
}

// What a component that opens over the window from state is made of, by
// host: the type of its props (overlay-props.ts) and the call that connects
// the host (overlay-host.svelte.ts).
const overlayHosts = new Map<OverlayHost, {
  props: string;
  attach: string;
}>([
  [
    OverlayHost.DIALOG,
    {
      props: "DialogOverlayComponentProps",
      attach: "attachDialog"
    }
  ],
  [
    OverlayHost.FLYOUT,
    {
      props: "FlyoutOverlayComponentProps",
      attach: "attachFlyout"
    }
  ]
]);

// What every overlay component binds besides its control's own bindables.
const OVERLAY_BINDABLE = "open";

export function overlayOf(name: string) {
  const kind = overlayHosted.get(name);
  return kind === undefined ? undefined : overlayHosts.get(kind);
}

// What the component binds, the one list the props, the bag, the declaration
// and the docs read: the control's bindables, what its items host owns
// (`selectedKey`), and `open` for an overlay.
export function componentBindableNames(level: ClassModel) {
  const name = level.type.name;
  const isOverlay = overlayOf(name) !== undefined;
  return [
    ...allBindables(level).map(bindable => bindable.key),
    ...hostOf(name)?.bindables ?? [],
    ...isOverlay ? [OVERLAY_BINDABLE] : []
  ];
}
