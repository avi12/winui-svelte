import type { BluetoothAdvertisement } from "#src/devices/bluetooth/bluetooth.js";
import { ADVERTISEMENT_RECEIVED, VALUE_CHANGED } from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import type { BluetoothDevice } from "#src/web-apis/bluetooth-usb/bluetooth/device.js";
import type { BluetoothRemoteGATTCharacteristic } from "#src/web-apis/bluetooth-usb/bluetooth/gatt-characteristic.js";
import { dataViewOf } from "#src/web-apis/files/buffer-source.js";

/** An advertisement a watched device sent. */
export class BluetoothAdvertisingEvent extends Event {
  readonly device: BluetoothDevice;
  readonly uuids: readonly string[];
  readonly name: string | null;
  readonly appearance: number | null;
  readonly txPower: number | null;
  readonly rssi: number;
  readonly manufacturerData: ReadonlyMap<number, DataView>;
  readonly serviceData: ReadonlyMap<string, DataView>;

  /** Made by `BluetoothDevice.watchAdvertisements`. */
  constructor(device: BluetoothDevice, advertisement: BluetoothAdvertisement) {
    super(ADVERTISEMENT_RECEIVED);
    this.device = device;
    this.uuids = advertisement.serviceUuids;
    this.name = advertisement.localName === "" ? null : advertisement.localName;
    this.appearance = null;
    this.txPower = advertisement.transmitPower;
    this.rssi = advertisement.rssi;
    this.manufacturerData = new Map(
      advertisement.manufacturerData.map(section => [section.companyId, dataViewOf(section.data)])
    );
    this.serviceData = new Map();
  }
}

/**
 * A `characteristicvaluechanged` event, with the characteristic it came from
 * (which `target` is not once it reaches the service or device).
 */
export class BluetoothValueChangedEvent extends Event {
  readonly characteristic: BluetoothRemoteGATTCharacteristic;

  /** Made when a notification arrives. */
  constructor(characteristic: BluetoothRemoteGATTCharacteristic) {
    super(VALUE_CHANGED);
    this.characteristic = characteristic;
  }
}
