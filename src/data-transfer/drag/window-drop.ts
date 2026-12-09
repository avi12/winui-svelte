import type { DragFeedback, Position } from "./drag-event.ts";
import type { DropArgs } from "./drop-target.ts";
import {
  clientDipOf,
  FALLBACK_SCALE,
  HIT_SIZE,
  modifiersOf,
  parentOf,
  positionIn,
  type WindowControl,
  type WindowRoot,
  type WindowZone
} from "#src/data-transfer/drag/window-drop/geometry.js";
import { copyOf, readerOf, sourceOfReader } from "#src/data-transfer/ole/ole-data-object.js";
import {
  type OleDataCall,
  type OleDragCall,
  type OleDropHandler,
  type OleEffect,
  registerOleDropTarget
} from "#src/data-transfer/ole/ole-drop-target.js";
import { identityOf } from "#src/winrt/native-identity.js";
import { projectAs } from "#winui/lifetime";
import { AppWindow, type WindowId } from "#winui/microsoft/ui/windowing/AppWindow";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
import { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

export type { WindowControl, WindowZone } from "#src/data-transfer/drag/window-drop/geometry.js";

const NO_EFFECT = 0;

interface Entry {
  readonly control: WindowControl;
  readonly zone: WindowZone;
}

interface OpenDrag {
  reader: ReturnType<typeof readerOf>;
  allowedEffects: OleEffect;
  entry: Entry | null;
  effect: OleEffect;
}

class WindowDrop implements OleDropHandler {
  readonly entries = new Map<unknown, Entry>();
  private revoke: (() => void) | null = null;
  private drag: OpenDrag | null = null;
  private stopDestroying: (() => void) | null = null;
  private readonly hwnd: bigint;
  private readonly root: WindowRoot;
  private readonly windowId: WindowId;

  constructor({ windowId, root }: {
    windowId: WindowId;
    root: WindowRoot;
  }) {
    this.windowId = windowId;
    this.hwnd = windowId.value;
    this.root = root;
  }

  // Revoked with the window: a target still registered when it goes down is a leak.
  start() {
    this.revoke = registerOleDropTarget({
      hwnd: this.hwnd,
      handler: this
    });
    this.stopDestroying = AppWindow.getFromWindowId(this.windowId).onDestroying(() => this.stop());
  }

  stop() {
    this.revoke?.();
    this.revoke = null;
    this.stopDestroying?.();
    this.stopDestroying = null;
  }

  enter(call: OleDataCall) {
    this.drag = {
      reader: readerOf(call.data),
      allowedEffects: call.allowedEffects,
      entry: null,
      effect: NO_EFFECT
    };
    return this.route({
      call,
      isEntering: true
    });
  }

  over(call: OleDragCall) {
    return this.route({
      call,
      isEntering: false
    });
  }

  leave() {
    const { drag } = this;
    this.drag = null;

    if (drag?.entry) {
      drag.entry.zone.leave(
        this.argsOf({
          drag,
          call: null,
          destination: null
        })
      );
    }
  }

  drop(call: OleDataCall) {
    const { drag } = this;
    this.drag = null;
    const hasZone = drag?.entry != null;
    if (!hasZone) {
      return NO_EFFECT;
    }

    const frozen = {
      ...drag,
      reader: copyOf(readerOf(call.data))
    };
    const args = this.argsOf({
      drag: frozen,
      call
    });
    drag.entry?.zone.drop(args).catch(reportError);
    return drag.effect;
  }

  private route({ call, isEntering }: {
    call: OleDragCall;
    isEntering: boolean;
  }) {
    const { drag } = this;
    if (!drag) {
      return NO_EFFECT;
    }

    const found = this.zoneAt(call.point);
    const hasChanged = found !== drag.entry;
    const isLeavingZone = hasChanged && drag.entry !== null;
    if (isLeavingZone) {
      drag.entry?.zone.leave(
        this.argsOf({
          drag,
          call,
          destination: found?.control ?? null
        })
      );
    }

    drag.entry = found;

    if (!found) {
      drag.effect = NO_EFFECT;
      return NO_EFFECT;
    }

    const args = this.argsOf({
      drag,
      call
    });
    const isNew = isEntering || hasChanged;
    if (isNew) {
      found.zone.enter(args);
    } else {
      found.zone.over(args);
    }

    drag.effect = args.acceptedOperation;
    return drag.effect;
  }

  private zoneAt(point: Position) {
    const { content } = this.root;
    const hasNoContent = content === null;
    if (hasNoContent) {
      return null;
    }

    return this.entryAt(
      clientDipOf({
        hwnd: this.hwnd,
        point,
        scale: this.root.rasterizationScale ?? FALLBACK_SCALE
      })
    );
  }

  /** The zone under a point of the window's content, in device-independent pixels. */
  entryAt(local: Position) {
    const { content } = this.root;
    const hasNoContent = content === null;
    if (hasNoContent) {
      return null;
    }

    const subtree = projectAs(content, UIElement);
    // The generated dispatch cannot tell the point overload from the rectangle one (both take two
    // arguments), so a one-pixel rectangle stands for the point.
    const hits = VisualTreeHelper.findElementsInHostCoordinates({
      ...local,
      width: HIT_SIZE,
      height: HIT_SIZE
    }, subtree);
    for (const element of hits ?? []) {
      const found = this.nearestEntry(element);
      if (found) {
        return found;
      }
    }

    return null;
  }

  // The element itself, then its ancestors, until one is a zone.
  private nearestEntry(element: object) {
    for (let node: object | null = element; node !== null; node = parentOf(node)) {
      const entry = this.entries.get(identityOf(node));
      if (entry) {
        return entry;
      }
    }

    return null;
  }

  private argsOf({ drag, call, destination }: {
    drag: OpenDrag;
    call: OleDragCall | null;
    destination?: WindowControl | null;
  }) {
    const dragUIOverride: DragFeedback = {
      caption: "",
      isCaptionVisible: false,
      isGlyphVisible: true,
      isContentVisible: true
    };
    const { content } = this.root;
    const local = call === null ? {
      x: 0,
      y: 0
    } : clientDipOf({
      hwnd: this.hwnd,
      point: call.point,
      scale: this.root.rasterizationScale ?? FALLBACK_SCALE
    });
    const args: DropArgs = {
      acceptedOperation: NO_EFFECT,
      allowedOperations: drag.allowedEffects,
      source: sourceOfReader(drag.reader),
      modifiers: modifiersOf(call?.keys ?? 0),
      dragUIOverride,
      handled: false,
      ...destination !== undefined && {
         destination 
      },
      getPosition: relativeTo => positionIn({
        content,
        relativeTo,
        local
      }),
      getDeferral: () => ({
        complete: () => undefined
      })
    };
    return args;
  }
}

function reportError(error: unknown) {
  queueMicrotask(() => {
    throw error;
  });
}

const windows = new Map<bigint, WindowDrop>();

/**
 * The drop target under a point of a control's window.
 *
 * @param options - A control of the window, and the point in its content.
 * @returns The nearest control that takes drops there, or null.
 */
export function controlUnder({ control, local }: {
  control: WindowControl;
  local: Position;
}) {
  const hwnd = control.xamlRoot?.contentIslandEnvironment?.appWindowId.value;
  const state = hwnd === undefined ? undefined : windows.get(hwnd);
  return state?.entryAt(local)?.control ?? null;
}

function attach(entry: Entry) {
  const root = entry.control.xamlRoot;
  const environment = root?.contentIslandEnvironment;
  const isOutsideWindow = !root || !environment;
  if (isOutsideWindow) {
    return null;
  }

  const { appWindowId } = environment;
  const hwnd = appWindowId.value;
  const existing = windows.get(hwnd);
  const state = existing ?? new WindowDrop({
    windowId: appWindowId,
    root
  });
  if (!existing) {
    windows.set(hwnd, state);
    state.start();
  }

  const key = identityOf(entry.control);
  state.entries.set(key, entry);
  return () => {
    state.entries.delete(key);
    const isEmpty = state.entries.size === 0;
    if (isEmpty) {
      state.stop();
      windows.delete(hwnd);
    }
  };
}

/**
 * Makes a drop zone take the drags of other apps (Explorer, a browser) that
 * reach its window: the window gets an OLE drop target, routed to the nearest
 * zone under the cursor. A control not yet in a window joins when it loads.
 *
 * @param options - The control and what answers its drags.
 * @returns What removes the zone; the window stops taking drags with its last zone.
 */
export function joinWindow({ control, zone }: {
  control: WindowControl;
  zone: WindowZone;
}) {
  const entry = {
    control,
    zone
  };
  let leave = attach(entry);
  const isLoaded = leave !== null;
  const stopLoaded = isLoaded ? doNothing : listenForLoad();
  function doNothing() {
    return undefined;
  }

  function listenForLoad() {
    return control.onLoaded?.(() => {
      leave = attach(entry);
    }) ?? doNothing;
  }

  return () => {
    stopLoaded();
    leave?.();
  };
}
