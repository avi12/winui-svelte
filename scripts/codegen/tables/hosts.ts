// How a control shows the app's items by a snippet (src/components/hand-written/
// items): the component takes `items`, `key` and `item` in place of the control's
// children and items source, and a host connects them to the control. LIST
// is a ListViewBase, which reports its containers; REPEATER keeps its items
// in an ItemsRepeater (itself, or one in its template) whose elements are
// a ContentControl the row goes in (the template's root, or the element
// itself); ITEM_CONTAINER is that with an ItemContainer as root. TREE is a
// TreeView, whose items form a tree: the component also takes `children` (the
// items under an item) and `expandedKeys`, and the control's nodes are made
// from the items as they are opened.
export const ItemsHost = {
  LIST: "list",
  REPEATER: "repeater",
  ITEM_CONTAINER: "itemContainer",
  TREE: "tree"
} as const;

export type ItemsHost = typeof ItemsHost[keyof typeof ItemsHost];

export const itemsHosted = new Map<string, ItemsHost>([
  ["ListView", ItemsHost.LIST],
  ["GridView", ItemsHost.LIST],
  ["ItemsRepeater", ItemsHost.REPEATER],
  ["BreadcrumbBar", ItemsHost.REPEATER],
  ["ItemsView", ItemsHost.ITEM_CONTAINER],
  ["TreeView", ItemsHost.TREE]
]);

// How a control that opens over the window is opened from state
// (src/components/hand-written/overlay): the component takes `open` (bindable,
// kept in step with the control's Opened and Closed events), `target` (the
// element it opens next to; by default the one it is written in) and, for a
// dialog, `onresult`. DIALOG shows through ShowAsync, one at a time, in the
// window of its element; FLYOUT through ShowAt that element. Both close
// through Hide.
export const OverlayHost = {
  DIALOG: "dialog",
  FLYOUT: "flyout"
} as const;

export type OverlayHost = typeof OverlayHost[keyof typeof OverlayHost];

export const overlayHosted = new Map<string, OverlayHost>([
  ["ContentDialog", OverlayHost.DIALOG],
  ["Flyout", OverlayHost.FLYOUT],
  ["MenuFlyout", OverlayHost.FLYOUT],
  ["MenuBarItemFlyout", OverlayHost.FLYOUT],
  ["CommandBarFlyout", OverlayHost.FLYOUT],
  ["TextCommandBarFlyout", OverlayHost.FLYOUT],
  ["DatePickerFlyout", OverlayHost.FLYOUT],
  ["TimePickerFlyout", OverlayHost.FLYOUT],
  ["PickerFlyout", OverlayHost.FLYOUT],
  ["ListPickerFlyout", OverlayHost.FLYOUT]
]);
