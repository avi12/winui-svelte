import type { BluetoothConnection, BluetoothServiceHandle } from "#src/web-apis/bluetooth-usb/bluetooth-backend.js";
import {
  type BluetoothContext,
  type BluetoothServiceUuid,
  cachedWrappers,
  type DeviceRecord,
  findHandles,
  GATT_DISCONNECTED,
  guarded,
  notFound,
  VALUE_CHANGED
} from "#src/web-apis/bluetooth-usb/bluetooth/context.js";
import type { BluetoothDevice } from "#src/web-apis/bluetooth-usb/bluetooth/device.js";
import { BluetoothRemoteGATTCharacteristic } from "#src/web-apis/bluetooth-usb/bluetooth/gatt-characteristic.js";
import { canonicalUuid } from "#src/web-apis/bluetooth-usb/bluetooth/uuids.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";

/** A GATT service on a connected device. */
export class BluetoothRemoteGATTService extends HandlerEventTarget {
  readonly device: BluetoothDevice;
  readonly uuid: string;
  private readonly handle: BluetoothServiceHandle;
  private readonly characteristics = new Map<string, BluetoothRemoteGATTCharacteristic>();

  /** Made by `BluetoothRemoteGATTServer.getPrimaryService`. */
  constructor(device: BluetoothDevice, handle: BluetoothServiceHandle) {
    super();
    this.device = device;
    this.uuid = handle.uuid;
    this.handle = handle;
  }

  /** Always true: Windows lists only primary services. */
  get isPrimary() {
    return true;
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
   * Finds one characteristic.
   *
   * @param characteristic - Its UUID, or its 16-bit number.
   * @returns The characteristic.
   * @throws {DOMException} `NotFoundError` when there is none.
   */
  async getCharacteristic(characteristic: BluetoothServiceUuid) {
    const [first] = await this.getCharacteristics(characteristic);
    const isMissing = first === undefined;
    if (isMissing) {
      throw notFound(`No Characteristics matching UUID ${canonicalUuid(characteristic)} found in Service.`);
    }

    return first;
  }

  /**
   * Finds characteristics.
   *
   * @param characteristic - A UUID to look for; every characteristic when omitted.
   * @returns The characteristics; `NotFoundError` when a UUID was given and none match.
   */
  async getCharacteristics(characteristic?: BluetoothServiceUuid) {
    this.device.gatt.requireConnected();
    const handles = await findHandles({
      input: characteristic,
      kind: "Characteristics",
      container: "Service",
      load: uuid => this.handle.characteristics(uuid)
    });
    return cachedWrappers({
      handles,
      cache: this.characteristics,
      create: handle => new BluetoothRemoteGATTCharacteristic(this, handle)
    });
  }

  /** Forgets what was cached when the connection ends. */
  closeConnection() {
    for (const characteristic of this.characteristics.values()) {
      characteristic.closeConnection();
    }

    this.characteristics.clear();
  }

  get [Symbol.toStringTag]() {
    return "BluetoothRemoteGATTService";
  }
}

/** The GATT connection of a device. */
export class BluetoothRemoteGATTServer {
  readonly device: BluetoothDevice;
  private connection: BluetoothConnection | undefined;
  private pending: Promise<BluetoothRemoteGATTServer> | undefined;
  private stopListening: (() => void) | undefined;
  private readonly services = new Map<string, BluetoothRemoteGATTService>();
  private readonly known: BluetoothContext;
  private readonly record: DeviceRecord;

  /** Made with the device. */
  constructor({ device, known, record }: {
    device: BluetoothDevice;
    known: BluetoothContext;
    record: DeviceRecord;
  }) {
    this.device = device;
    this.known = known;
    this.record = record;
  }

  get connected() {
    return this.connection !== undefined;
  }

  /**
   * Connects to the device.
   *
   * @returns This server, once connected.
   * @throws {DOMException} `NetworkError` when the device cannot be reached.
   */
  connect() {
    const { pending } = this;
    const isPending = pending !== undefined;
    if (isPending) {
      return pending;
    }

    const attempt = this.open().finally(() => {
      this.pending = undefined;
    });
    this.pending = attempt;
    return attempt;
  }

  /** Ends the connection; `gattserverdisconnected` fires if it was open. */
  disconnect() {
    const { connection } = this;
    const isClosed = connection === undefined;
    if (isClosed) {
      return;
    }

    connection.close();
    this.drop();
  }

  /**
   * Finds one service.
   *
   * @param service - Its UUID, or its 16-bit number; it must be one the request named.
   * @returns The service.
   * @throws {DOMException} `SecurityError` when the request did not name it, `NotFoundError` when the device has none.
   */
  async getPrimaryService(service: BluetoothServiceUuid) {
    const [first] = await this.getPrimaryServices(service);
    const isMissing = first === undefined;
    if (isMissing) {
      throw notFound(`No Services matching UUID ${canonicalUuid(service)} found in Device.`);
    }

    return first;
  }

  /**
   * Finds services.
   *
   * @param service - A UUID to look for; every service the request named when omitted.
   * @returns The services; `NotFoundError` when none match.
   */
  async getPrimaryServices(service?: BluetoothServiceUuid) {
    const connection = this.requireConnected();
    const uuid = service === undefined ? undefined : canonicalUuid(service);
    const isForbidden = uuid !== undefined && !this.record.allowedServices.has(uuid);
    if (isForbidden) {
      throw domException({
        name: DomErrorName.SECURITY,
        message: `Origin is not allowed to access the service ${uuid}. Tip: add the service UUID to 'optionalServices' in requestDevice().`
      });
    }

    const handles = await guarded(() => connection.services(uuid));
    const allowed = handles.filter(handle => this.record.allowedServices.has(handle.uuid));
    const isEmpty = allowed.length === 0;
    if (isEmpty) {
      throw notFound(uuid === undefined ? "No Services found in device." : `No Services matching UUID ${uuid} found in Device.`);
    }

    return allowed.map(handle => {
      const cached = this.services.get(handle.uuid) ?? new BluetoothRemoteGATTService(this.device, handle);
      this.services.set(handle.uuid, cached);
      return cached;
    });
  }

  /**
   * Throws unless connected; used by the objects below this one.
   *
   * @returns The open connection.
   * @throws {DOMException} `NetworkError` when disconnected.
   */
  requireConnected() {
    const { connection } = this;
    const isDisconnected = connection === undefined;
    if (isDisconnected) {
      throw domException({
        name: DomErrorName.NETWORK,
        message: "GATT Server is disconnected. Cannot perform GATT operations. (Re)connect first with `device.gatt.connect`."
      });
    }

    return connection;
  }

  private async open() {
    const isOpen = this.connection !== undefined;
    if (isOpen) {
      return this;
    }

    const connection = await guarded(() => this.known.backend.connect(this.record.candidate));
    this.connection = connection;
    this.stopListening = connection.onDisconnected(() => this.drop());
    return this;
  }

  private drop() {
    this.stopListening?.();
    this.stopListening = undefined;
    this.connection = undefined;
    for (const service of this.services.values()) {
      service.closeConnection();
    }

    this.services.clear();
    this.device.dispatchEvent(new Event(GATT_DISCONNECTED, { bubbles: true }));
  }
}
