import { windowsBluetoothBackend } from "./bluetooth-backend.ts";
import {
  type BluetoothContext,
  type BluetoothInstallOptions,
  context,
  guarded,
  type RequestDeviceOptions,
  requireContext,
  setContext
} from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import { notFound } from "#src/web-apis/events/dom-exception.js";
import { deviceOf } from "#src/web-apis/bluetooth-usb/bluetooth/device.js";
import { matchesFilter, validateRequest } from "#src/web-apis/bluetooth-usb/bluetooth/filters.js";
import { BluetoothUUID, canonicalUuid } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";
import { chooseDevices, createDeviceGrants } from "#src/web-apis/hardware/device-grants.js";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";
import {
  announcePermissionChange,
  PermissionName,
  PermissionStateName,
  registerPermission
} from "#src/web-apis/system/permissions.js";

export type {
  BluetoothBackend,
  BluetoothCandidate,
  BluetoothCharacteristicFlags,
  BluetoothCharacteristicHandle,
  BluetoothConnection,
  BluetoothDescriptorHandle,
  BluetoothServiceHandle
} from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
export type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";
export { BluetoothFailure, BluetoothFailureKind } from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
export type {
  BluetoothInstallOptions,
  BluetoothLeScanFilter,
  BluetoothServiceUuid,
  RequestDeviceOptions,
} from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
export { BluetoothAdvertisingEvent, BluetoothValueChangedEvent } from "#src/web-apis/bluetooth-usb/bluetooth/events.js";
export {
  BluetoothRemoteGATTCharacteristic,
  BluetoothRemoteGATTDescriptor,
} from "#src/web-apis/bluetooth-usb/bluetooth/gatt-characteristic.js";
export {
  BluetoothRemoteGATTServer,
  BluetoothRemoteGATTService,
} from "#src/web-apis/bluetooth-usb/bluetooth/gatt-server.js";
export { BluetoothDevice } from "#src/web-apis/bluetooth-usb/bluetooth/device.js";
export { BluetoothUUID } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";

const DEFAULT_SCAN_MILLISECONDS = 5000;

declare global {
  // The Web Bluetooth entry point, which the DOM library does not have.
  interface Navigator {
    readonly bluetooth: Bluetooth;
  }
}

function namedServices(options: RequestDeviceOptions) {
  const named = [
    ...(options.filters ?? []).flatMap(filter => filter.services ?? []),
    ...options.optionalServices ?? []
  ];
  return named.map(service => canonicalUuid(service));
}

/** The `navigator.bluetooth` object. */
export class Bluetooth {
  /**
   * Whether this machine has a Bluetooth LE adapter that is on.
   *
   * @returns True when it does.
   */
  async getAvailability() {
    return requireContext().backend.isAvailable();
  }

  /**
   * The devices the user allowed earlier in this run.
   *
   * @returns The devices.
   */
  async getDevices() {
    const known = requireContext();
    return known.grants.list().map(record => deviceOf({
      known,
      record
    }));
  }

  /**
   * Scans, asks the chooser which device the user wants, and allows it.
   *
   * @param options - The filters (or `acceptAllDevices`), the services to reach, and the WinUI extras.
   * @returns The chosen device.
   * @throws {TypeError} When the options are not valid.
   * @throws {DOMException} `NotFoundError` when no adapter is on or the user cancels.
   * @throws {DOMException} `NotAllowedError` when there is no chooser.
   */
  async requestDevice(options: RequestDeviceOptions = {}) {
    validateRequest(options);
    const known = requireContext();
    options.signal?.throwIfAborted();
    const isAvailable = await known.backend.isAvailable();
    if (!isAvailable) {
      throw notFound("Bluetooth adapter not available.");
    }

    const discovered = await guarded(() => known.backend.discover({
      scanMilliseconds: options.scanMilliseconds ?? DEFAULT_SCAN_MILLISECONDS,
      ...options.signal === undefined ? {} : { signal: options.signal }
    }));
    const isAny = options.acceptAllDevices === true;
    const candidates = discovered.filter(candidate => {
      const isIncluded = isAny || (options.filters ?? []).some(filter => matchesFilter({
        candidate,
        filter
      }));
      const isExcluded = (options.exclusionFilters ?? []).some(filter => matchesFilter({
        candidate,
        filter
      }));
      return isIncluded && !isExcluded;
    });
    const [chosen] = await chooseDevices({
      chooser: options.chooser ?? known.chooser,
      candidates,
      ...options.signal === undefined ? {} : { signal: options.signal }
    });
    const isCancelled = chosen === undefined;
    if (isCancelled) {
      throw notFound("User cancelled the requestDevice() chooser.");
    }

    const previous = known.grants.list().find(record => record.id === chosen.id);
    const record = previous ?? {
      id: chosen.id,
      candidate: chosen,
      allowedServices: new Set<string>()
    };
    for (const service of namedServices(options)) {
      record.allowedServices.add(service);
    }

    known.grants.grant(record);
    announcePermissionChange(PermissionName.BLUETOOTH);
    return deviceOf({
      known,
      record
    });
  }

  get [Symbol.toStringTag]() {
    return "Bluetooth";
  }
}

/**
 * Defines `navigator.bluetooth` and `BluetoothUUID` and answers the
 * Permissions API's `bluetooth` (granted once a device is allowed). Nothing
 * is defined until this is called; call it on the thread the app's code runs
 * on.
 *
 * @param options - The picker and test stand-ins.
 * @returns The function that disconnects the devices and takes the API away again.
 */
export function installBluetooth(options: BluetoothInstallOptions = {}) {
  const previousContext = context;
  const installed: BluetoothContext = {
    backend: options.backend ?? windowsBluetoothBackend(),
    chooser: options.chooser,
    grants: createDeviceGrants(),
    devices: new Map()
  };
  setContext(installed);
  const uninstallNavigator = defineNavigatorProperty({
    name: "bluetooth",
    value: new Bluetooth()
  });
  const uninstallUuid = defineProperty({
    name: "BluetoothUUID",
    value: BluetoothUUID
  });
  const unregister = registerPermission({
    name: PermissionName.BLUETOOTH,
    provider: {
      state: () => installed.grants.hasAny ? PermissionStateName.GRANTED : PermissionStateName.PROMPT
    }
  });
  return () => {
    for (const device of installed.devices.values()) {
      device.gatt.disconnect();
    }

    unregister();
    uninstallUuid();
    uninstallNavigator();
    setContext(previousContext);
  };
}
