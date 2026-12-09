import { type UsbBackend, type UsbDeviceInfo, UsbFailure } from "#src/web-apis/bluetooth-usb/usb-backend.js";
import type { USBDevice } from "#src/web-apis/bluetooth-usb/usb/device.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import type { DeviceChooser, DeviceGrants } from "#src/web-apis/hardware/device-grants.js";

/** One way to recognise a device in `requestDevice`: every part given must match. */
export interface UsbDeviceFilter {
  readonly vendorId?: number;
  readonly productId?: number;
  readonly classCode?: number;
  readonly subclassCode?: number;
  readonly protocolCode?: number;
  readonly serialNumber?: string;
}

/** The options of `requestDevice`, with the extras a browser does not have. */
export interface UsbRequestDeviceOptions {
  readonly filters: readonly UsbDeviceFilter[];

  /** WinUI-only: the picker for this call, instead of the one given at install. */
  readonly chooser?: DeviceChooser<UsbDeviceInfo>;

  /** WinUI-only: ends the chooser. */
  readonly signal?: AbortSignal;
}

/** What `installUsb` takes. */
export interface UsbInstallOptions {
  /** Stands in for Windows USB; the tests give one. */
  readonly backend?: UsbBackend;

  /**
   * The picker `requestDevice` asks. A browser shows a dialog here; without a
   * chooser (or one on the call) `requestDevice` rejects with `NotAllowedError`.
   */
  readonly chooser?: DeviceChooser<UsbDeviceInfo>;
}

/**
 * The state of the installed WebUSB.
 *
 */
export interface UsbContext {
  readonly backend: UsbBackend;
  readonly chooser: DeviceChooser<UsbDeviceInfo> | undefined;
  readonly grants: DeviceGrants<UsbDeviceInfo>;
  readonly devices: Map<string, USBDevice>;
}

export let context: UsbContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: UsbContext | undefined) {
  context = value;
}

/**
 * The installed state; throws before the install.
 *
 */
export function requireContext() {
  if (!context) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "USB is not installed: call installUsb() first"
    });
  }

  return context;
}

function asDomException(thrown: unknown) {
  const isFailure = thrown instanceof UsbFailure;
  if (!isFailure) {
    return thrown;
  }

  return domException({
    name: thrown.isUnsupported ? DomErrorName.NOT_SUPPORTED : DomErrorName.NETWORK,
    message: thrown.message
  });
}

/**
 * Runs a backend call, turning its failure into a DOMException.
 *
 */
export async function guarded<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (thrown) {
    throw asDomException(thrown);
  }
}

/**
 * The InvalidStateError DOMException.
 *
 */
export function invalidState(message: string) {
  return domException({
    name: DomErrorName.INVALID_STATE,
    message
  });
}

/**
 * The NotFoundError DOMException.
 *
 */
export function notFound(message: string) {
  return domException({
    name: DomErrorName.NOT_FOUND,
    message
  });
}
