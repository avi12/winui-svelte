import type { USBDevice } from "#src/web-apis/bluetooth-usb/usb/device.js";

/** The outcome of a control or data transfer that read. */
export class USBInTransferResult {
  readonly status: string;
  readonly data: DataView | undefined;

  /** Made by the transfer methods. */
  constructor(status: string, data?: DataView) {
    this.status = status;
    this.data = data;
  }
}

/** The outcome of a control or data transfer that wrote. */
export class USBOutTransferResult {
  readonly status: string;
  readonly bytesWritten: number;

  /** Made by the transfer methods. */
  constructor(status: string, bytesWritten: number) {
    this.status = status;
    this.bytesWritten = bytesWritten;
  }
}

/** `connect` and `disconnect` events: the device that came or went. */
export class USBConnectionEvent extends Event {
  readonly device: USBDevice;

  /** Made when a device the page may use arrives or leaves. */
  constructor(type: string, init: { device: USBDevice }) {
    super(type);
    this.device = init.device;
  }
}
