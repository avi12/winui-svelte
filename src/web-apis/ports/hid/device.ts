import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { bytesOfBufferSource, dataViewOf } from "#src/web-apis/files/buffer-source.js";
import type { HidConnection, HidDeviceInfo } from "#src/web-apis/ports/hid-backend.js";
import { guarded, type HidContext } from "#src/web-apis/ports/hid/context.js";

const TOP_LEVEL_COLLECTION_TYPE = 1;

/** An input report from an open device. */
export class HIDInputReportEvent extends Event {
  readonly device: HIDDevice;
  readonly reportId: number;
  readonly data: DataView;

  /** Made when the device sends a report. */
  constructor(type: string, init: {
    device: HIDDevice;
    reportId: number;
    data: DataView;
  }) {
    super(type);
    this.device = init.device;
    this.reportId = init.reportId;
    this.data = init.data;
  }
}

/** `connect` and `disconnect` events: the device that came or went. */
export class HIDConnectionEvent extends Event {
  readonly device: HIDDevice;

  /** Made when a device the page may use arrives or leaves. */
  constructor(type: string, init: { device: HIDDevice }) {
    super(type);
    this.device = init.device;
  }
}

/** One HID device the user allowed this page to use. */
export class HIDDevice extends HandlerEventTarget {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;

  /** The top-level collection; Windows does not expose the report layout through WinRT. */
  readonly collections: readonly {
    readonly usagePage: number;
    readonly usage: number;
    readonly type: number;
    readonly children: readonly object[];
    readonly inputReports: readonly object[];
    readonly outputReports: readonly object[];
    readonly featureReports: readonly object[];
  }[];

  /** The Windows device interface path. WinUI-only. */
  readonly interfacePath: string;
  private connection: HidConnection | undefined;
  private stopReports: (() => void) | undefined;
  private readonly known: HidContext;

  /** Made by `getDevices` and `requestDevice`. */
  constructor(known: HidContext, info: HidDeviceInfo) {
    super();
    this.known = known;
    this.interfacePath = info.id;
    this.vendorId = info.vendorId;
    this.productId = info.productId;
    this.productName = info.productName ?? "";
    this.collections = [{
      usagePage: info.usagePage,
      usage: info.usage,
      type: TOP_LEVEL_COLLECTION_TYPE,
      children: [],
      inputReports: [],
      outputReports: [],
      featureReports: []
    }];
  }

  get opened() {
    return this.connection !== undefined;
  }

  get oninputreport() {
    return this.getHandler("inputreport");
  }

  set oninputreport(handler: EventListener | null) {
    this.setHandler({
      type: "inputreport",
      handler
    });
  }

  /**
   * Opens the device; `inputreport` events follow.
   *
   * @throws {DOMException} `NotAllowedError` when it cannot be opened.
   */
  async open() {
    const isOpen = this.connection !== undefined;
    if (isOpen) {
      return;
    }

    const connection = await guarded({
      work: () => this.known.backend.open(this.interfacePath),
      name: DomErrorName.NOT_ALLOWED
    });
    this.connection = connection;
    this.stopReports = connection.onInputReport(report => this.dispatchEvent(
      new HIDInputReportEvent("inputreport", {
        device: this,
        reportId: report.reportId,
        data: dataViewOf(report.data)
      })
    ));
  }

  /** Closes the device. */
  async close() {
    this.stopReports?.();
    this.stopReports = undefined;
    this.connection?.close();
    this.connection = undefined;
  }

  /** Takes back the permission. */
  async forget() {
    await this.close();
    this.known.grants.forget(this.interfacePath);
    this.known.devices.delete(this.interfacePath);
  }

  /**
   * Sends an output report.
   *
   * @param reportId - The report's id, 0 when the device uses none.
   * @param data - The report's bytes, without the id.
   */
  async sendReport(reportId: number, data: BufferSource) {
    const connection = this.requireOpen();
    await guarded({
      work: () => connection.sendReport({
        reportId,
        data: bytesOfBufferSource(data)
      }),
      name: DomErrorName.NOT_ALLOWED
    });
  }

  /**
   * Sends a feature report.
   *
   * @param reportId - The report's id, 0 when the device uses none.
   * @param data - The report's bytes, without the id.
   */
  async sendFeatureReport(reportId: number, data: BufferSource) {
    const connection = this.requireOpen();
    await guarded({
      work: () => connection.sendFeatureReport({
        reportId,
        data: bytesOfBufferSource(data)
      }),
      name: DomErrorName.NOT_ALLOWED
    });
  }

  /**
   * Asks for a feature report.
   *
   * @param reportId - The report's id, 0 when the device uses none.
   * @returns The report's bytes, without the id.
   */
  async receiveFeatureReport(reportId: number) {
    const connection = this.requireOpen();
    const bytes = await guarded({
      work: () => connection.receiveFeatureReport(reportId),
      name: DomErrorName.NOT_ALLOWED
    });
    return dataViewOf(bytes);
  }

  /** Called when the device leaves: the open state ends. */
  markGone() {
    this.stopReports?.();
    this.stopReports = undefined;
    this.connection = undefined;
  }

  private requireOpen() {
    const { connection } = this;
    const isClosed = connection === undefined;
    if (isClosed) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "The device is closed."
      });
    }

    return connection;
  }

  get [Symbol.toStringTag]() {
    return "HIDDevice";
  }
}

/**
 * The one object that stands for a device.
 *
 */
export function deviceOf({ known, info }: {
  known: HidContext;
  info: HidDeviceInfo;
}) {
  const existing = known.devices.get(info.id);
  const isKnown = existing !== undefined;
  if (isKnown) {
    return existing;
  }

  const created = new HIDDevice(known, info);
  known.devices.set(info.id, created);
  return created;
}
