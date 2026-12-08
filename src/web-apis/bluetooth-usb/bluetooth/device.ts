import {
  ADVERTISEMENT_RECEIVED,
  type BluetoothContext,
  type DeviceRecord,
  GATT_DISCONNECTED,
  VALUE_CHANGED
} from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import { BluetoothAdvertisingEvent } from "#src/web-apis/bluetooth-usb/bluetooth/events.js";
import { BluetoothRemoteGATTServer } from "#src/web-apis/bluetooth-usb/bluetooth/gatt-server.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { announcePermissionChange, PermissionName } from "#src/web-apis/system/permissions.js";

/** A Bluetooth LE device the user allowed this page to use. */
export class BluetoothDevice extends HandlerEventTarget {
  readonly id: string;
  readonly name: string | undefined;
  readonly gatt: BluetoothRemoteGATTServer;

  /** The address as `AA:BB:CC:DD:EE:FF`. WinUI-only. */
  readonly address: string;
  private readonly known: BluetoothContext;
  private readonly record: DeviceRecord;
  private watcher: AbortController | undefined;

  /** Made by `requestDevice` and `getDevices`. */
  constructor(known: BluetoothContext, record: DeviceRecord) {
    super();
    this.known = known;
    this.record = record;
    this.id = record.id;
    this.name = record.candidate.name === "" ? undefined : record.candidate.name;
    this.address = record.candidate.id;
    this.gatt = new BluetoothRemoteGATTServer({
      device: this,
      known,
      record
    });
  }

  get watchingAdvertisements() {
    return this.watcher !== undefined;
  }

  get ongattserverdisconnected() {
    return this.getHandler(GATT_DISCONNECTED);
  }

  set ongattserverdisconnected(handler: EventListener | null) {
    this.setHandler({
      type: GATT_DISCONNECTED,
      handler
    });
  }

  get onadvertisementreceived() {
    return this.getHandler(ADVERTISEMENT_RECEIVED);
  }

  set onadvertisementreceived(handler: EventListener | null) {
    this.setHandler({
      type: ADVERTISEMENT_RECEIVED,
      handler
    });
  }

  get oncharacteristicvaluechanged() {
    return this.getHandler(VALUE_CHANGED);
  }

  set oncharacteristicvaluechanged(handler: EventListener | null) {
    this.setHandler({
      type: VALUE_CHANGED,
      handler
    });
  }

  /**
   * Starts delivering the device's advertisements as `advertisementreceived`.
   *
   * @param options - A `signal` that stops it.
   */
  async watchAdvertisements(options: { signal?: AbortSignal } = {}) {
    const { signal } = options;
    signal?.throwIfAborted();
    this.watcher?.abort();
    const watcher = new AbortController();
    this.watcher = watcher;
    const stop = () => {
      watcher.abort();
      const isCurrent = this.watcher === watcher;
      if (isCurrent) {
        this.watcher = undefined;
      }
    };
    signal?.addEventListener("abort", stop, { once: true });
    this.known.backend.watch({
      candidate: this.record.candidate,
      onAdvertisement: advertisement => this.dispatchEvent(new BluetoothAdvertisingEvent(this, advertisement)),
      signal: watcher.signal
    });
  }

  /** Takes back the permission; the device is not listed by `getDevices` again until the user picks it again. */
  async forget() {
    this.watcher?.abort();
    this.watcher = undefined;
    this.gatt.disconnect();
    this.known.grants.forget(this.id);
    this.known.devices.delete(this.id);
    announcePermissionChange(PermissionName.BLUETOOTH);
  }

  get [Symbol.toStringTag]() {
    return "BluetoothDevice";
  }
}

/**
 * The one object that stands for a device.
 *
 */
export function deviceOf({ known, record }: {
  known: BluetoothContext;
  record: DeviceRecord;
}) {
  const existing = known.devices.get(record.id);
  const isKnown = existing !== undefined;
  if (isKnown) {
    return existing;
  }

  const created = new BluetoothDevice(known, record);
  known.devices.set(record.id, created);
  return created;
}
