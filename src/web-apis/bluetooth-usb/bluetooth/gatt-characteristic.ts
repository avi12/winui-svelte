import type {
  BluetoothCharacteristicFlags,
  BluetoothCharacteristicHandle,
  BluetoothDescriptorHandle
} from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
import {
  type BluetoothServiceUuid,
  cachedWrappers,
  findHandles,
  guarded,
  notFound,
  VALUE_CHANGED
} from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import { BluetoothValueChangedEvent } from "#src/web-apis/bluetooth-usb/bluetooth/events.js";
import type { BluetoothRemoteGATTService } from "#src/web-apis/bluetooth-usb/bluetooth/gatt-server.js";
import { canonicalUuid } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { bytesOfBufferSource, dataViewOf } from "#src/web-apis/files/buffer-source.js";

/** A descriptor of a GATT characteristic. */
export class BluetoothRemoteGATTDescriptor {
  readonly characteristic: BluetoothRemoteGATTCharacteristic;
  readonly uuid: string;
  private currentValue: DataView | null = null;
  private readonly handle: BluetoothDescriptorHandle;

  /** Made by `BluetoothRemoteGATTCharacteristic.getDescriptor`. */
  constructor(characteristic: BluetoothRemoteGATTCharacteristic, handle: BluetoothDescriptorHandle) {
    this.characteristic = characteristic;
    this.uuid = handle.uuid;
    this.handle = handle;
  }

  get value() {
    return this.currentValue;
  }

  /**
   * Reads the descriptor from the device.
   *
   * @returns The value.
   */
  async readValue() {
    this.characteristic.service.device.gatt.requireConnected();
    const bytes = await guarded(() => this.handle.read());
    this.currentValue = dataViewOf(bytes);
    return this.currentValue;
  }

  /**
   * Writes the descriptor on the device.
   *
   * @param value - The bytes to write.
   */
  async writeValue(value: BufferSource) {
    this.characteristic.service.device.gatt.requireConnected();
    await guarded(() => this.handle.write(bytesOfBufferSource(value)));
  }
}

/** A GATT characteristic: read, write and notify. */
export class BluetoothRemoteGATTCharacteristic extends HandlerEventTarget {
  readonly service: BluetoothRemoteGATTService;
  readonly uuid: string;
  readonly properties: Readonly<BluetoothCharacteristicFlags>;
  private currentValue: DataView | null = null;
  private readonly handle: BluetoothCharacteristicHandle;
  private readonly descriptors = new Map<string, BluetoothRemoteGATTDescriptor>();
  private stopNotifying: (() => Promise<void>) | undefined;

  /** Made by `BluetoothRemoteGATTService.getCharacteristic`. */
  constructor(service: BluetoothRemoteGATTService, handle: BluetoothCharacteristicHandle) {
    super();
    this.service = service;
    this.uuid = handle.uuid;
    this.properties = Object.freeze({ ...handle.flags });
    this.handle = handle;
  }

  get value() {
    return this.currentValue;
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
   * Reads the value from the device.
   *
   * @returns The value.
   * @throws {DOMException} `NotSupportedError` when it cannot be read, `NetworkError` when disconnected.
   */
  async readValue() {
    this.service.device.gatt.requireConnected();
    this.requireCapability(this.properties.read);
    const bytes = await guarded(() => this.handle.read());
    this.currentValue = dataViewOf(bytes);
    this.dispatchValueChanged();
    return this.currentValue;
  }

  /**
   * Writes the value, with a response when the characteristic does that,
   * without otherwise.
   *
   * @param value - The bytes to write.
   */
  async writeValue(value: BufferSource) {
    const canWrite = this.properties.write;
    this.requireCapability(canWrite || this.properties.writeWithoutResponse);
    await this.write({
      value,
      isWithoutResponse: !canWrite
    });
  }

  /**
   * Writes the value and waits for the device to acknowledge it.
   *
   * @param value - The bytes to write.
   */
  async writeValueWithResponse(value: BufferSource) {
    this.requireCapability(this.properties.write);
    await this.write({
      value,
      isWithoutResponse: false
    });
  }

  /**
   * Writes the value without waiting for an acknowledgement.
   *
   * @param value - The bytes to write.
   */
  async writeValueWithoutResponse(value: BufferSource) {
    this.requireCapability(this.properties.writeWithoutResponse);
    await this.write({
      value,
      isWithoutResponse: true
    });
  }

  /**
   * Asks the device to send value changes; they arrive as
   * `characteristicvaluechanged` events.
   *
   * @returns This characteristic.
   * @throws {DOMException} `NotSupportedError` when it neither notifies nor indicates.
   */
  async startNotifications() {
    this.service.device.gatt.requireConnected();
    this.requireCapability(this.properties.notify || this.properties.indicate);
    const isStarted = this.stopNotifying !== undefined;
    if (isStarted) {
      return this;
    }

    this.stopNotifying = await guarded(() => this.handle.startNotifications(bytes => {
      this.currentValue = dataViewOf(bytes);
      this.dispatchValueChanged();
    }));
    return this;
  }

  /**
   * Tells the device to stop sending value changes.
   *
   * @returns This characteristic.
   */
  async stopNotifications() {
    const stop = this.stopNotifying;
    const isStopped = stop === undefined;
    if (isStopped) {
      return this;
    }

    this.stopNotifying = undefined;
    await guarded(stop);
    return this;
  }

  /**
   * Finds one descriptor.
   *
   * @param descriptor - Its UUID, or its 16-bit number.
   * @returns The descriptor.
   * @throws {DOMException} `NotFoundError` when there is none.
   */
  async getDescriptor(descriptor: BluetoothServiceUuid) {
    const found = await this.getDescriptors(descriptor);
    const [first] = found;
    const isMissing = first === undefined;
    if (isMissing) {
      throw notFound(`No Descriptors matching UUID ${canonicalUuid(descriptor)} found in Characteristic.`);
    }

    return first;
  }

  /**
   * Finds descriptors.
   *
   * @param descriptor - A UUID to look for; every descriptor when omitted.
   * @returns The descriptors; `NotFoundError` when a UUID was given and none match.
   */
  async getDescriptors(descriptor?: BluetoothServiceUuid) {
    this.service.device.gatt.requireConnected();
    const handles = await findHandles({
      input: descriptor,
      kind: "Descriptors",
      container: "Characteristic",
      load: uuid => this.handle.descriptors(uuid)
    });
    return cachedWrappers({
      handles,
      cache: this.descriptors,
      create: handle => new BluetoothRemoteGATTDescriptor(this, handle)
    });
  }

  /** Forgets what was cached when the connection ends. */
  closeConnection() {
    this.stopNotifying = undefined;
    this.descriptors.clear();
  }

  private async write({ value, isWithoutResponse }: {
    value: BufferSource;
    isWithoutResponse: boolean;
  }) {
    this.service.device.gatt.requireConnected();
    await guarded(() => this.handle.write({
      value: bytesOfBufferSource(value),
      isWithoutResponse
    }));
  }

  private requireCapability(isSupported: boolean) {
    if (!isSupported) {
      throw domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: "GATT operation not permitted."
      });
    }
  }

  private dispatchValueChanged() {
    const { service } = this;
    for (const target of [this, service, service.device]) {
      target.dispatchEvent(new BluetoothValueChangedEvent(this));
    }
  }

  get [Symbol.toStringTag]() {
    return "BluetoothRemoteGATTCharacteristic";
  }
}
