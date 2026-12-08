import { type UsbDeviceInfo, windowsUsbBackend } from "./usb-backend.ts";
import {
  context,
  guarded,
  requireContext,
  setContext,
  type UsbContext,
  type UsbDeviceFilter,
  type UsbInstallOptions,
  type UsbRequestDeviceOptions
} from "#src/web-apis/bluetooth-usb/usb/context.js";
import { deviceOf } from "#src/web-apis/bluetooth-usb/usb/device.js";
import { USBConnectionEvent } from "#src/web-apis/bluetooth-usb/usb/transfers.js";
import { chooseOneMatching, createDeviceGrants, grantedDevices } from "#src/web-apis/hardware/device-grants.js";
import { DevicePresenceTarget } from "#src/web-apis/hardware/device-presence.js";
import { defineNavigatorProperty } from "#src/web-apis/install.js";

export type {
  UsbAlternateInfo,
  UsbBackend,
  UsbConfigurationInfo,
  UsbConnection,
  UsbDeviceInfo,
  UsbEndpointInfo,
  UsbInterfaceInfo,
  UsbSetup,
  UsbTransferResult
} from "#src/web-apis/bluetooth-usb/usb-backend.js";
export type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";
export { UsbDirection, UsbEndpointType, UsbFailure, UsbRecipient, UsbRequestType, UsbTransferStatus } from "#src/web-apis/bluetooth-usb/usb-backend.js";
export type {
  UsbDeviceFilter,
  UsbInstallOptions,
  UsbRequestDeviceOptions,
} from "#src/web-apis/bluetooth-usb/usb/context.js";
export {
  USBConnectionEvent,
  USBInTransferResult,
  USBOutTransferResult,
} from "#src/web-apis/bluetooth-usb/usb/transfers.js";
export { USBDevice } from "#src/web-apis/bluetooth-usb/usb/device.js";

declare global {
  // The WebUSB entry point, which the DOM library does not have.
  interface Navigator {
    readonly usb: USB;
  }
}

function validateFilter(filter: UsbDeviceFilter) {
  const isProductAlone = filter.productId !== undefined && filter.vendorId === undefined;
  const isSubclassAlone = filter.subclassCode !== undefined && filter.classCode === undefined;
  const isProtocolAlone = filter.protocolCode !== undefined && filter.subclassCode === undefined;
  const isInvalid = isProductAlone || isSubclassAlone || isProtocolAlone;
  if (isInvalid) {
    throw new TypeError("Failed to execute 'requestDevice' on 'USB': productId needs vendorId, subclassCode needs classCode, protocolCode needs subclassCode");
  }
}

function matchesFilter({ info, filter }: {
  info: UsbDeviceInfo;
  filter: UsbDeviceFilter;
}) {
  const isVendorKept = filter.vendorId === undefined || info.vendorId === filter.vendorId;
  const isProductKept = filter.productId === undefined || info.productId === filter.productId;
  const isClassKept = filter.classCode === undefined || info.deviceClass === filter.classCode;
  const isSubclassKept = filter.subclassCode === undefined || info.deviceSubclass === filter.subclassCode;
  const isProtocolKept = filter.protocolCode === undefined || info.deviceProtocol === filter.protocolCode;
  const isSerialKept = filter.serialNumber === undefined || info.serialNumber === filter.serialNumber;
  return isVendorKept && isProductKept && isClassKept && isSubclassKept && isProtocolKept && isSerialKept;
}

/** The `navigator.usb` object. */
export class USB extends DevicePresenceTarget<UsbDeviceInfo> {
  /** Made by `installUsb`. */
  constructor(known: UsbContext) {
    super({
      list: () => known.backend.list(),
      subscribe: onChange => known.backend.subscribe(onChange),
      onAdded(info) {
        const isAllowed = known.grants.has(info.id);
        if (!isAllowed) {
          return undefined;
        }

        return new USBConnectionEvent("connect", {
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
        return new USBConnectionEvent("disconnect", { device });
      }
    });
  }

  /**
   * The USB devices the user allowed earlier that are plugged in now.
   *
   * @returns The devices.
   */
  async getDevices() {
    const known = requireContext();
    const present = await guarded(() => known.backend.list());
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
   * Lists the devices that match, asks the chooser which one the user wants,
   * and allows it.
   *
   * @param options - The filters (an empty list matches every device) and the WinUI extras.
   * @returns The chosen device.
   * @throws {TypeError} When a filter is not valid.
   * @throws {DOMException} `NotFoundError` when nothing is chosen, `NotAllowedError` without a chooser.
   */
  async requestDevice(options: UsbRequestDeviceOptions) {
    const known = requireContext();
    const { filters } = options;
    const isMissing = !Array.isArray(filters);
    if (isMissing) {
      throw new TypeError("Failed to execute 'requestDevice' on 'USB': required member filters is undefined");
    }

    for (const filter of filters) {
      validateFilter(filter);
    }

    options.signal?.throwIfAborted();
    const present = await guarded(() => known.backend.list());
    const chosen = await chooseOneMatching({
      present,
      filters,
      matches: matchesFilter,
      chooser: options.chooser ?? known.chooser,
      grants: known.grants,
      emptyMessage: "No device selected.",
      ...options.signal === undefined ? {} : { signal: options.signal }
    });
    return deviceOf({
      known,
      info: chosen
    });
  }

  get [Symbol.toStringTag]() {
    return "USB";
  }
}

/**
 * Defines `navigator.usb` over `Windows.Devices.Usb`. Nothing is defined
 * until this is called; call it on the thread the app's code runs on. Only
 * devices with the WinUSB driver are reachable.
 *
 * @param options - The picker and test stand-ins.
 * @returns The function that closes the devices and takes the API away again.
 */
export function installUsb(options: UsbInstallOptions = {}) {
  const previousContext = context;
  const installed: UsbContext = {
    backend: options.backend ?? windowsUsbBackend(),
    chooser: options.chooser,
    grants: createDeviceGrants(),
    devices: new Map()
  };
  setContext(installed);
  const usb = new USB(installed);
  const uninstallNavigator = defineNavigatorProperty({
    name: "usb",
    value: usb
  });
  return () => {
    usb.stopWatching();
    for (const device of installed.devices.values()) {
      void device.close();
    }

    uninstallNavigator();
    setContext(previousContext);
  };
}
