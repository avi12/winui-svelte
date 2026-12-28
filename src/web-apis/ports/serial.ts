import { type SerialPortInfo, windowsSerialBackend } from "./serial-backend.ts";
import { matchesFields } from "#src/web-apis/hardware/device-filter.js";
import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { chooseOneMatching, createDeviceGrants } from "#src/web-apis/hardware/device-grants.js";
import { DevicePresenceTarget } from "#src/web-apis/hardware/device-presence.js";
import { defineNavigatorProperty } from "#src/web-apis/install.js";
import {
  context,
  guarded,
  requireContext,
  type SerialContext,
  type SerialInstallOptions,
  type SerialPortFilter,
  type SerialRequestPortOptions,
  setContext
} from "#src/web-apis/ports/serial/context.js";
import { portOf, SerialConnectionEvent } from "#src/web-apis/ports/serial/port.js";

export type {
  SerialBackend,
  SerialConnection,
  SerialOutputSignals,
  SerialPortInfo,
  SerialSettings
} from "#src/web-apis/ports/serial-backend.js";
export type { DeviceChooser } from "#src/web-apis/hardware/device-grants.js";
export { SerialFailure, SerialFlowControlName, SerialLineError, SerialParityName } from "#src/web-apis/ports/serial-backend.js";
export type {
  SerialInstallOptions,
  SerialOptions,
  SerialPortFilter,
  SerialRequestPortOptions,
} from "#src/web-apis/ports/serial/context.js";
export { SerialConnectionEvent, SerialPort } from "#src/web-apis/ports/serial/port.js";

declare global {
  // The Web Serial entry point, which the DOM library does not have.
  interface Navigator {
    readonly serial: Serial;
  }
}

const SERIAL_FILTER_FIELDS = [
  ["usbVendorId", "usbVendorId"],
  ["usbProductId", "usbProductId"]
] as const;

function matchesFilter({ info, filter }: {
  info: SerialPortInfo;
  filter: SerialPortFilter;
}) {
  return matchesFields({
    info,
    filter,
    fields: SERIAL_FILTER_FIELDS
  });
}

/** The `navigator.serial` object. */
export class Serial extends DevicePresenceTarget<SerialPortInfo> {
  /** Made by `installSerial`. */
  constructor(known: SerialContext) {
    super({
      list: () => known.backend.list(),
      subscribe: onChange => known.backend.subscribe(onChange),
      onAdded(info) {
        const isAllowed = known.grants.has(info.id);
        if (!isAllowed) {
          return undefined;
        }

        const port = portOf({
          known,
          info
        });
        port.markBack();
        port.dispatchEvent(new SerialConnectionEvent("connect", { port }));
        return new SerialConnectionEvent("connect", { port });
      },
      onRemoved(info) {
        const port = known.ports.get(info.id);
        const isUnknown = port === undefined;
        if (isUnknown) {
          return undefined;
        }

        port.markGone();
        port.dispatchEvent(new SerialConnectionEvent("disconnect", { port }));
        return new SerialConnectionEvent("disconnect", { port });
      }
    });
  }

  /**
   * The ports the user allowed earlier that are plugged in now.
   *
   * @returns The ports.
   */
  async getPorts() {
    const known = requireContext();
    const present = await guarded({
      work: () => known.backend.list(),
      name: DomErrorName.NETWORK
    });
    return present
      .filter(info => known.grants.has(info.id))
      .map(info => portOf({
        known,
        info
      }));
  }

  /**
   * Lists the ports that match, asks the chooser which one the user wants,
   * and allows it.
   *
   * @param options - The filters (none matches every port) and the WinUI extras.
   * @returns The chosen port.
   * @throws {TypeError} When a filter has a product id without a vendor id.
   * @throws {DOMException} `NotFoundError` when nothing is chosen, `NotAllowedError` without a chooser.
   */
  async requestPort(options: SerialRequestPortOptions = {}) {
    const known = requireContext();
    const filters = options.filters ?? [];
    const isInvalid = filters.some(filter => filter.usbProductId !== undefined && filter.usbVendorId === undefined);
    if (isInvalid) {
      throw new TypeError("Failed to execute 'requestPort' on 'Serial': usbProductId needs usbVendorId");
    }

    options.signal?.throwIfAborted();
    const present = await guarded({
      work: () => known.backend.list(),
      name: DomErrorName.NETWORK
    });
    const chosen = await chooseOneMatching({
      present,
      filters,
      matches: matchesFilter,
      chooser: options.chooser ?? known.chooser,
      grants: known.grants,
      emptyMessage: "No port selected by the user.",
      ...options.signal === undefined ? {} : { signal: options.signal }
    });
    return portOf({
      known,
      info: chosen
    });
  }

  get [Symbol.toStringTag]() {
    return "Serial";
  }
}

/**
 * Defines `navigator.serial` over `Windows.Devices.SerialCommunication`.
 * Nothing is defined until this is called; call it on the thread the app's
 * code runs on.
 *
 * @param options - The picker and test stand-ins.
 * @returns The function that closes the ports and takes the API away again.
 */
export function installSerial(options: SerialInstallOptions = {}) {
  const previousContext = context;
  const installed: SerialContext = {
    backend: options.backend ?? windowsSerialBackend(),
    chooser: options.chooser,
    grants: createDeviceGrants(),
    ports: new Map()
  };
  setContext(installed);
  const serial = new Serial(installed);
  const uninstallNavigator = defineNavigatorProperty({
    name: "serial",
    value: serial
  });
  return () => {
    serial.stopWatching();
    for (const port of installed.ports.values()) {
      port.dispose();
    }

    uninstallNavigator();
    setContext(previousContext);
  };
}
