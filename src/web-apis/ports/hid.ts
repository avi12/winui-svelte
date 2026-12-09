import { type HidDeviceInfo, windowsHidBackend } from "./hid-backend.ts";
import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { chooseAndGrant, createDeviceGrants, grantedDevices } from "#src/web-apis/hardware/device-grants.js";
import { DevicePresenceTarget } from "#src/web-apis/hardware/device-presence.js";
import { defineNavigatorProperty } from "#src/web-apis/install.js";
import {
  context,
  guarded,
  type HidContext,
  type HidDeviceFilter,
  type HidInstallOptions,
  type HidRequestDeviceOptions,
  requireContext,
  setContext
} from "#src/web-apis/ports/hid/context.js";
import { deviceOf, HIDConnectionEvent } from "#src/web-apis/ports/hid/device.js";

export type { HidBackend, HidConnection, HidDeviceInfo, HidReport } from "#src/web-apis/ports/hid-backend.js";
export type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";
export { HidFailure } from "#src/web-apis/ports/hid-backend.js";
export type { HidDeviceFilter, HidInstallOptions, HidRequestDeviceOptions } from "#src/web-apis/ports/hid/context.js";
export { HIDConnectionEvent, HIDDevice, HIDInputReportEvent } from "#src/web-apis/ports/hid/device.js";

declare global {
  // The WebHID entry point, which the DOM library does not have.
  interface Navigator {
    readonly hid: HID;
  }
}

function validateFilter(filter: HidDeviceFilter) {
  const isUsageAlone = filter.usage !== undefined && filter.usagePage === undefined;
  if (isUsageAlone) {
    throw new TypeError("Failed to execute 'requestDevice' on 'HID': usage needs usagePage");
  }
}

function matchesFilter({ info, filter }: {
  info: HidDeviceInfo;
  filter: HidDeviceFilter;
}) {
  const isVendorKept = filter.vendorId === undefined || info.vendorId === filter.vendorId;
  const isProductKept = filter.productId === undefined || info.productId === filter.productId;
  const isPageKept = filter.usagePage === undefined || info.usagePage === filter.usagePage;
  const isUsageKept = filter.usage === undefined || info.usage === filter.usage;
  return isVendorKept && isProductKept && isPageKept && isUsageKept;
}

/** The `navigator.hid` object. */
export class HID extends DevicePresenceTarget<HidDeviceInfo> {
  /** Made by `installHid`. */
  constructor(known: HidContext) {
    super({
      list: () => known.backend.list(),
      subscribe: onChange => known.backend.subscribe(onChange),
      onAdded(info) {
        const isAllowed = known.grants.has(info.id);
        if (!isAllowed) {
          return undefined;
        }

        return new HIDConnectionEvent("connect", {
          device: deviceOf({
            known,
            info
          })
        });
      },
      onRemoved(info) {
        const device = known.devices.get(info.id);
        const isUnknown = device === undefined;
        if (isUnknown) {
          return undefined;
        }

        device.markGone();
        return new HIDConnectionEvent("disconnect", { device });
      }
    });
  }

  /**
   * The HID devices the user allowed earlier that are plugged in now.
   *
   * @returns The devices.
   */
  async getDevices() {
    const known = requireContext();
    const present = await guarded({
      work: () => known.backend.list(),
      name: DomErrorName.NOT_ALLOWED
    });
    return grantedDevices({
      present,
      grants: known.grants,
      toDevice: info => deviceOf({
        known,
        info
      })
    });
  }

  /**
   * Lists the devices that match, asks the chooser which the user wants, and
   * allows them.
   *
   * @param options - The filters (an empty list matches every device), the exclusions and the WinUI extras.
   * @returns The chosen devices.
   * @throws {TypeError} When a filter is not valid.
   * @throws {DOMException} `NotFoundError` when nothing is chosen, `NotAllowedError` without a chooser.
   */
  async requestDevice(options: HidRequestDeviceOptions) {
    const known = requireContext();
    const { filters, exclusionFilters = [] } = options;
    const isMissing = !Array.isArray(filters);
    if (isMissing) {
      throw new TypeError("Failed to execute 'requestDevice' on 'HID': required member filters is undefined");
    }

    for (const filter of [...filters, ...exclusionFilters]) {
      validateFilter(filter);
    }

    options.signal?.throwIfAborted();
    const present = await guarded({
      work: () => known.backend.list(),
      name: DomErrorName.NOT_ALLOWED
    });
    const candidates = present.filter(info => {
      const isIncluded = filters.length === 0 || filters.some(filter => matchesFilter({
        info,
        filter
      }));
      const isExcluded = exclusionFilters.some(filter => matchesFilter({
        info,
        filter
      }));
      return isIncluded && !isExcluded;
    });
    const chosen = await chooseAndGrant({
      chooser: options.chooser ?? known.chooser,
      candidates,
      grants: known.grants,
      emptyMessage: "No device selected.",
      maximum: Number.POSITIVE_INFINITY,
      ...options.signal === undefined ? {} : { signal: options.signal }
    });
    return chosen.map(info => deviceOf({
      known,
      info
    }));
  }

  get [Symbol.toStringTag]() {
    return "HID";
  }
}

/**
 * Defines `navigator.hid` over `Windows.Devices.HumanInterfaceDevice`.
 * Nothing is defined until this is called; call it on the thread the app's
 * code runs on.
 *
 * @param options - The picker and test stand-ins.
 * @returns The function that closes the devices and takes the API away again.
 */
export function installHid(options: HidInstallOptions = {}) {
  const previousContext = context;
  const installed: HidContext = {
    backend: options.backend ?? windowsHidBackend(),
    chooser: options.chooser,
    grants: createDeviceGrants(),
    devices: new Map()
  };
  setContext(installed);
  const hid = new HID(installed);
  const uninstallNavigator = defineNavigatorProperty({
    name: "hid",
    value: hid
  });
  return () => {
    hid.stopWatching();
    for (const device of installed.devices.values()) {
      void device.close();
    }

    uninstallNavigator();
    setContext(previousContext);
  };
}
