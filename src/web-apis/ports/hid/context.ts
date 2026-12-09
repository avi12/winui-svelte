import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { guardedBy } from "#src/web-apis/ports/guarded.js";
import type { DeviceChooser, DeviceGrants } from "#src/web-apis/hardware/device-grants.js";
import { type HidBackend, type HidDeviceInfo, HidFailure } from "#src/web-apis/ports/hid-backend.js";
import type { HIDDevice } from "#src/web-apis/ports/hid/device.js";

/** One way to recognise a device in `requestDevice`: every part given must match. */
export interface HidDeviceFilter {
  readonly vendorId?: number;
  readonly productId?: number;
  readonly usagePage?: number;
  readonly usage?: number;
}

/** The options of `requestDevice`, with the extras a browser does not have. */
export interface HidRequestDeviceOptions {
  readonly filters: readonly HidDeviceFilter[];
  readonly exclusionFilters?: readonly HidDeviceFilter[];

  /** WinUI-only: the picker for this call, instead of the one given at install. */
  readonly chooser?: DeviceChooser<HidDeviceInfo>;

  /** WinUI-only: ends the chooser. */
  readonly signal?: AbortSignal;
}

/** What `installHid` takes. */
export interface HidInstallOptions {
  /** Stands in for Windows HID; the tests give one. */
  readonly backend?: HidBackend;

  /**
   * The picker `requestDevice` asks. A browser shows a dialog here; without a
   * chooser (or one on the call) `requestDevice` rejects with `NotAllowedError`.
   */
  readonly chooser?: DeviceChooser<HidDeviceInfo>;
}

/**
 * The state of the installed WebHID.
 *
 */
export interface HidContext {
  readonly backend: HidBackend;
  readonly chooser: DeviceChooser<HidDeviceInfo> | undefined;
  readonly grants: DeviceGrants<HidDeviceInfo>;
  readonly devices: Map<string, HIDDevice>;
}

export let context: HidContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: HidContext | undefined) {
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
      message: "HID is not installed: call installHid() first"
    });
  }

  return context;
}

/** Runs a backend call, turning its failure into a DOMException. */
export const guarded = guardedBy(HidFailure);
