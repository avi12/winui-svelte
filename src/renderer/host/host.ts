import type { FragmentNode, NativeHost } from "#src/renderer/tree/tree.js";
import type { WinuiNative } from "#src/renderer/host/core/host-types.js";
import { applyPropertyNamedOn, createNative, eventMethod, placeHost, release } from "#src/renderer/host/core/lifecycle.js";
import { HOST_ATTRIBUTE, isPropertyElement, LINK_ATTRIBUTE } from "#src/renderer/host/core/registry.js";
import { holdUntilLinked } from "#src/renderer/host/core/link-hold.js";
import { removeUnwanted } from "#src/renderer/host/core/content.js";
import { holdFragment, holdRemoval, holdSyncs } from "#src/renderer/host/core/sync-hold.js";
import { sync, syncParent } from "#src/renderer/host/core/sync.js";
import { applyAttribute, elementAttributes } from "#src/renderer/host/core/apply-attribute.js";
import { firstControl, rootWatchers } from "#src/renderer/host/core/swap.js";
import type { UIElement } from "#src/winui.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { WORD_SEPARATOR } from "#src/renderer/tree/markup.js";
import { eventAdapters } from "#src/renderer/host/values/event-adapters.js";
import { call } from "#src/renderer/host/values/reflect.js";
import { createTreeRenderer } from "#src/renderer/tree/tree.js";

export { type ClassHandler } from "#src/renderer/host/core/host-types.js";
export { classNameOf, registerControls, setClassHandler } from "#src/renderer/host/core/registry.js";
export { releaseFragment, rootControl, swapControl, unwatchRoot, watchRoot } from "#src/renderer/host/core/swap.js";

function tellWatcher(fragment: FragmentNode<WinuiNative>) {
  rootWatchers.get(fragment)?.(firstControl(fragment));
}

const winuiHost: NativeHost<WinuiNative> = {
  create: createNative,
  setAttribute(element, name, value) {
    const isHostAttribute = name === HOST_ATTRIBUTE;
    const isLinkAttribute = name === LINK_ATTRIBUTE;
    if (isHostAttribute) {
      placeHost({
        element,
        control: value
      });
    } else if (isLinkAttribute) {
      holdUntilLinked(element);
    } else if (isPropertyElement(element)) {
      syncParent(element);
    } else {
      applyAttribute({
        element,
        name,
        value
      });
    }
  },
  removeAttribute(element, name) {
    const isHostAttribute = name === HOST_ATTRIBUTE;
    if (isHostAttribute) {
      placeHost({
        element,
        control: null
      });
    } else if (isPropertyElement(element)) {
      syncParent(element);
    } else if (elementAttributes.has(name)) {
      applyAttribute({
        element,
        name,
        value: null
      });
    }
  },
  childrenChanged: sync,
  fragmentChanged(fragment) {
    if (!holdFragment(fragment)) {
      tellWatcher(fragment);
    }
  },
  removed(node) {
    if (!holdRemoval(node)) {
      release(node);
    }
  },
  listen(element, type, handler) {
    const control = element.native.control;
    return control === null ? null : subscribe({
      control,
      type,
      handler
    });
  }
};

// What ends the subscription, or null for a handler that is not one.
function subscribe({ control, type, handler }: {
  control: UIElement;
  type: string;
  handler: NativeValue;
}) {
  const isPropertyNamedOn = type.startsWith(WORD_SEPARATOR);
  if (isPropertyNamedOn) {
    applyPropertyNamedOn({
      control,
      type,
      thunk: handler
    });
    return null;
  }

  const isHandler = typeof handler === "function";
  if (!isHandler) {
    return null;
  }

  const adapter = eventAdapters.get(type);
  if (adapter) {
    return adapter.subscribe({
      control,
      handler
    });
  }

  const unsubscribe = call(
    control, eventMethod({
      control,
      type
    }), handler
  );
  return typeof unsubscribe === "function" ? () => unsubscribe() : null;
}

/**
 * Holds the native syncs of the renderer (`sync-hold.ts`): the tree changes as
 * it does, and the controls are brought in line when the hold is released.
 *
 * @returns The release.
 */
export function holdNativeSyncs() {
  return holdSyncs({
    sync,
    removeUnwanted,
    changeFragment: tellWatcher,
    release
  });
}

/** The renderer WinUI controls are built through, which `mountControl` makes active. */
export const renderer = createTreeRenderer(winuiHost);
