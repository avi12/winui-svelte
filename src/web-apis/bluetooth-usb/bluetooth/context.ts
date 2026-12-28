import {
  type BluetoothBackend,
  type BluetoothCandidate,
  BluetoothFailure,
  BluetoothFailureKind
} from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
import type { BluetoothDevice } from "#src/web-apis/bluetooth-usb/bluetooth/device.js";
import { canonicalUuid } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";
import { DomErrorName, installedOrThrow, notFound } from "#src/web-apis/events/dom-exception.js";
import { guardedByFailure } from "#src/web-apis/hardware/guarded.js";
import type { DeviceChooser, DeviceGrants } from "#src/web-apis/hardware/device-grants.js";

export const GATT_DISCONNECTED = "gattserverdisconnected";

export const VALUE_CHANGED = "characteristicvaluechanged";

export const ADVERTISEMENT_RECEIVED = "advertisementreceived";

/** A 16-bit or 32-bit number, a 4 or 8 digit hex string, or a full UUID. */
export type BluetoothServiceUuid = number | string;

/** One way to recognise a device in `requestDevice`: every part given must match. */
export interface BluetoothLeScanFilter {
  readonly services?: readonly BluetoothServiceUuid[];
  readonly name?: string;
  readonly namePrefix?: string;
  readonly manufacturerData?: readonly {
    readonly companyIdentifier: number;
    readonly dataPrefix?: BufferSource;
    readonly mask?: BufferSource;
  }[];
}

/**
 * The options of `requestDevice`, with the extras. A browser ignores the
 * extras; the standard behaviour is the same when none is given.
 */
export interface RequestDeviceOptions {
  readonly filters?: readonly BluetoothLeScanFilter[];
  readonly exclusionFilters?: readonly BluetoothLeScanFilter[];
  readonly optionalServices?: readonly BluetoothServiceUuid[];
  readonly acceptAllDevices?: boolean;

  /** WinUI-only: the picker for this call, instead of the one given at install. */
  readonly chooser?: DeviceChooser<BluetoothCandidate>;

  /** WinUI-only: how long to scan for devices before the chooser is asked; 5000 by default. */
  readonly scanMilliseconds?: number;

  /** WinUI-only: ends the scan and the chooser. */
  readonly signal?: AbortSignal;
}

/** What `installBluetooth` takes. */
export interface BluetoothInstallOptions {
  /** Stands in for Windows Bluetooth; the tests give one. */
  readonly backend?: BluetoothBackend;

  /**
   * The picker `requestDevice` asks. A browser shows a dialog here; without a
   * chooser (or one on the call) `requestDevice` rejects with `NotAllowedError`.
   */
  readonly chooser?: DeviceChooser<BluetoothCandidate>;
}

/**
 * What is remembered about a Bluetooth device the user chose.
 *
 */
export interface DeviceRecord {
  readonly id: string;
  readonly candidate: BluetoothCandidate;
  readonly allowedServices: Set<string>;
}

/**
 * The state of the installed Web Bluetooth.
 *
 */
export interface BluetoothContext {
  readonly backend: BluetoothBackend;
  readonly chooser: DeviceChooser<BluetoothCandidate> | undefined;
  readonly grants: DeviceGrants<DeviceRecord>;
  readonly devices: Map<string, BluetoothDevice>;
}

export let context: BluetoothContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: BluetoothContext | undefined) {
  context = value;
}

/**
 * The installed state; throws before the install.
 *
 */
export function requireContext() {
  return installedOrThrow({
    value: context,
    subject: "Bluetooth",
    installer: "installBluetooth"
  });
}

const failureNames: Record<BluetoothFailureKind, DomErrorName> = {
  [BluetoothFailureKind.UNREACHABLE]: DomErrorName.NETWORK,
  [BluetoothFailureKind.DENIED]: DomErrorName.NOT_ALLOWED,
  [BluetoothFailureKind.FAILED]: DomErrorName.NOT_SUPPORTED
};

/** Runs a backend call, turning its failure into a DOMException. */
export const guarded = guardedByFailure({
  failureClass: BluetoothFailure,
  nameOf: failure => failureNames[failure.kind]
});

/**
 * The handles of the entries matching a UUID.
 *
 */
export async function findHandles<T>({ input, kind, container, load }: {
  input: BluetoothServiceUuid | undefined;
  kind: string;
  container: string;
  load: (uuid: string | undefined) => Promise<readonly T[]>;
}) {
  const uuid = input === undefined ? undefined : canonicalUuid(input);
  const handles = await guarded(() => load(uuid));
  const isEmpty = uuid !== undefined && handles.length === 0;
  if (isEmpty) {
    throw notFound(`No ${kind} matching UUID ${uuid} found in ${container}.`);
  }

  return handles;
}

/**
 * One wrapper object per handle, made once.
 *
 */
export function cachedWrappers<Handle extends { readonly uuid: string }, Wrapper>({ handles, cache, create }: {
  handles: readonly Handle[];
  cache: Map<string, Wrapper>;
  create: (handle: Handle) => Wrapper;
}) {
  return handles.map(handle => {
    const known = cache.get(handle.uuid) ?? create(handle);
    cache.set(handle.uuid, known);
    return known;
  });
}
