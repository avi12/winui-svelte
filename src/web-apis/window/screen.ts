import type { Delivery } from "#src/devices/live/delivery.js";
import { listenToSource } from "#src/web-apis/events/source-events.js";
import { defineProperty } from "#src/web-apis/install.js";
import { PermissionName, PermissionStateName, registerPermission } from "#src/web-apis/system/permissions.js";
import { windowsScreenBackend } from "#src/web-apis/window/screen/backend.js";
import {
  orientationTypeOf,
  primaryOf,
  Screen,
  type ScreenBackend,
  ScreenDetailed,
  ScreenDetails,
  type ScreenGeometry,
  ScreenOrientation
} from "#src/web-apis/window/screen/classes.js";

export type { ScreenBackend } from "#src/web-apis/window/screen/classes.js";
export {
  OrientationType,
  Screen,
  ScreenDetailed,
  ScreenDetails,
  ScreenOrientation,
} from "#src/web-apis/window/screen/classes.js";
export { windowsScreenBackend } from "#src/web-apis/window/screen/backend.js";

declare global {
  /** The displays of the desktop; defined by `installScreen`. */
  function getScreenDetails(): Promise<ScreenDetails>;

  interface Screen {
    /** Whether the desktop spans more than one display. */
    readonly isExtended: boolean;
  }
}

/** What `installScreen` takes. */
export interface ScreenInstallOptions {
  /** Stands in for Windows; the tests give one. */
  readonly backend?: ScreenBackend;

  /** How a display change reaches the thread the app runs on; the default is the UI thread's dispatcher queue. */
  readonly deliver?: Delivery;
}

/**
 * Defines the `screen` global (width, height, `availWidth`, `colorDepth`,
 * `orientation`), `devicePixelRatio`, `getScreenDetails()` and the classes
 * with them, and answers the Permissions API's `window-management` (always
 * granted). Sizes are in CSS pixels: device pixels over the system scale.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes it away again.
 */
export function installScreen(options: ScreenInstallOptions = {}) {
  const backend = options.backend ?? windowsScreenBackend();
  function geometry() {
    return {
      scale: backend.scale(),
      areas: backend.source.list()
    } satisfies ScreenGeometry;
  }
  const orientation = new ScreenOrientation(orientationTypeOf(primaryOf(geometry().areas)));
  const screen = new Screen(geometry, orientation);
  const open = new Set<WeakRef<ScreenDetails>>();

  function detailsNow() {
    const { areas, scale } = geometry();
    return areas.map((area, index) => new ScreenDetailed({
      area,
      scale,
      index
    }));
  }

  async function getScreenDetails() {
    const monitors = await backend.monitors().catch(() => []);
    const details = new ScreenDetails({
      screens: detailsNow(),
      monitors,
      locator: backend
    });
    open.add(new WeakRef(details));
    return details;
  }

  const stop = listenToSource({
    subscriptions: backend.source.subscriptions,
    onChange() {
      orientation.update(orientationTypeOf(primaryOf(geometry().areas)));
      screen.dispatchEvent(new Event("change"));
      for (const reference of open) {
        const details = reference.deref();
        if (details) {
          details.update(detailsNow());
        } else {
          open.delete(reference);
        }
      }
    },
    ...options.deliver === undefined ? {} : { deliver: options.deliver }
  });
  const previousRatio = Object.getOwnPropertyDescriptor(globalThis, "devicePixelRatio");
  Object.defineProperty(globalThis, "devicePixelRatio", {
    get: () => backend.scale(),
    configurable: true,
    enumerable: true
  });
  const uninstalls = [
    defineProperty({
      name: "screen",
      value: screen
    }),
    defineProperty({
      name: "getScreenDetails",
      value: getScreenDetails
    }),
    defineProperty({
      name: "Screen",
      value: Screen
    }),
    defineProperty({
      name: "ScreenOrientation",
      value: ScreenOrientation
    }),
    defineProperty({
      name: "ScreenDetails",
      value: ScreenDetails
    }),
    defineProperty({
      name: "ScreenDetailed",
      value: ScreenDetailed
    }),
    registerPermission({
      name: PermissionName.WINDOW_MANAGEMENT,
      provider: {
        state: () => PermissionStateName.GRANTED
      }
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }

    const hasPreviousRatio = previousRatio !== undefined;
    if (hasPreviousRatio) {
      Object.defineProperty(globalThis, "devicePixelRatio", previousRatio);
    } else {
      Reflect.deleteProperty(globalThis, "devicePixelRatio");
    }

    stop();
  };
}
