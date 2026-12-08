import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { guardedBy } from "#src/web-apis/ports/guarded.js";
import type { DeviceChooser, DeviceGrants } from "#src/web-apis/hardware/device-grants.js";
import {
  type SerialBackend,
  SerialFailure,
  type SerialFlowControlName,
  type SerialParityName,
  type SerialPortInfo
} from "#src/web-apis/ports/serial-backend.js";
import type { SerialPort } from "#src/web-apis/ports/serial/port.js";

/** The options of `SerialPort.open`. */
export interface SerialOptions {
  readonly baudRate: number;
  readonly dataBits?: number;
  readonly stopBits?: number;
  readonly parity?: SerialParityName;
  readonly bufferSize?: number;
  readonly flowControl?: SerialFlowControlName;
}

/** One way to recognise a port in `requestPort`: every part given must match. */
export interface SerialPortFilter {
  readonly usbVendorId?: number;
  readonly usbProductId?: number;
}

/** The options of `requestPort`, with the extras a browser does not have. */
export interface SerialRequestPortOptions {
  readonly filters?: readonly SerialPortFilter[];

  /** WinUI-only: the picker for this call, instead of the one given at install. */
  readonly chooser?: DeviceChooser<SerialPortInfo>;

  /** WinUI-only: ends the chooser. */
  readonly signal?: AbortSignal;
}

/** What `installSerial` takes. */
export interface SerialInstallOptions {
  /** Stands in for Windows serial ports; the tests give one. */
  readonly backend?: SerialBackend;

  /**
   * The picker `requestPort` asks. A browser shows a dialog here; without a
   * chooser (or one on the call) `requestPort` rejects with `NotAllowedError`.
   */
  readonly chooser?: DeviceChooser<SerialPortInfo>;
}

/**
 * The state of the installed Web Serial.
 *
 */
export interface SerialContext {
  readonly backend: SerialBackend;
  readonly chooser: DeviceChooser<SerialPortInfo> | undefined;
  readonly grants: DeviceGrants<SerialPortInfo>;
  readonly ports: Map<string, SerialPort>;
}

export let context: SerialContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: SerialContext | undefined) {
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
      message: "Serial is not installed: call installSerial() first"
    });
  }

  return context;
}

/** Runs a backend call, turning its failure into a DOMException. */
export const guarded = guardedBy(SerialFailure);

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
