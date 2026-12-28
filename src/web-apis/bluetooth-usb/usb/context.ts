import { type UsbBackend, type UsbDeviceInfo, UsbFailure } from "#src/web-apis/bluetooth-usb/usb-backend.js";
import type { USBDevice } from "#src/web-apis/bluetooth-usb/usb/device.js";
import { DomErrorName, installedOrThrow } from "#src/web-apis/events/dom-exception.js";
import { guardedByFailure } from "#src/web-apis/hardware/guarded.js";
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
  return installedOrThrow({
    value: context,
    subject: "USB",
    installer: "installUsb"
  });
}

/** Runs a backend call, turning its failure into a DOMException. */
export const guarded = guardedByFailure({
  failureClass: UsbFailure,
  nameOf: failure => failure.isUnsupported ? DomErrorName.NOT_SUPPORTED : DomErrorName.NETWORK
});
