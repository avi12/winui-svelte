import { indexedSelection } from "./keys/indexed-selection.ts";
import { KeySelection, SelectionKind } from "./keys/key-selection.ts";
import type { SelectionBound } from "./keys/key-selection.ts";
import { attachRepeaterItems, RepeaterElement } from "./repeater-host.svelte.ts";
import type { ItemRowsProps } from "./rows/item-rows.svelte.ts";
import { keyText } from "./rows/item-rows.svelte.ts";
import type { ItemsView } from "#src/components/generated/bindings.js";
import { ItemsViewSelectionMode } from "#src/components/generated/bindings.js";
import { untrack } from "svelte";

// What ItemsView adds to a repeater's items: the keys the app binds
// (`selectedKey`, `selectedKeys`) kept in step with the control's selection.

const selectionKinds = new Map<ItemsViewSelectionMode, SelectionKind>([
  [ItemsViewSelectionMode.None, SelectionKind.NONE],
  [ItemsViewSelectionMode.Single, SelectionKind.SINGLE],
  [ItemsViewSelectionMode.Multiple, SelectionKind.MULTIPLE],
  [ItemsViewSelectionMode.Extended, SelectionKind.MULTIPLE]
]);

function selectedItemsOf(view: ItemsView) {
  const selected = view.selectedItems;
  const isMissing = selected === null;
  if (isMissing) {
    throw new Error("the items view has no selected items");
  }

  return selected;
}

/** Connects an ItemsView to the props and the bound keys: call it from the component's control attachment. */
export function attachItemsView<Item>({ view, props, selection }: {
  view: ItemsView;
  props: ItemRowsProps<Item>;
  selection: SelectionBound;
}) {
  const items = attachRepeaterItems({
    owner: view,
    props,
    kind: RepeaterElement.ITEM_CONTAINER,
    onSynced: () => untrack(() => keys.apply())
  });
  function order() {
    return items.rows.order;
  }

  const keys = new KeySelection<string>({
    view: {
      get kind() {
        return selectionKinds.get(view.selectionMode) ?? SelectionKind.NONE;
      },
      selected: indexedSelection({
        control: {
          get size() {
            return selectedItemsOf(view).size;
          },
          keyAt: index => keyText(selectedItemsOf(view).getAt(index)),
          select: index => view.select(index),
          deselectAll: () => view.deselectAll()
        },
        order
      }),
      boxOf: key => key
    },
    codec: {
      box: key => key,
      unbox: key => key
    },
    bound: selection,
    order,
    isPaused: () => items.rows.isChanging
  });
  const unsubscribe = view.onSelectionChanged(() => keys.changed());
  $effect(() => keys.apply());
  return {
    dispose() {
      unsubscribe();
      items.dispose();
    }
  };
}
