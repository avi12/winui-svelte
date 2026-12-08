import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { ConnectionHandlerTarget } from "#src/web-apis/events/event-handlers.js";
import { bytesOfBufferSource } from "#src/web-apis/files/buffer-source.js";
import {
  type SerialConnection,
  SerialFlowControlName,
  type SerialOutputSignals,
  SerialParityName,
  type SerialPortInfo,
  type SerialSettings
} from "#src/web-apis/ports/serial-backend.js";
import { guarded, invalidState, type SerialContext, type SerialOptions } from "#src/web-apis/ports/serial/context.js";

const DEFAULT_DATA_BITS = 8;

const DEFAULT_STOP_BITS = 1;

const DEFAULT_BUFFER_SIZE = 255;

const MAXIMUM_BUFFER_SIZE = 16_777_216;

const SEVEN_DATA_BITS = 7;

const DATA_BITS = [SEVEN_DATA_BITS, DEFAULT_DATA_BITS];

const STOP_BITS = [DEFAULT_STOP_BITS, 2];

function settingsOf(options: SerialOptions) {
  const {
    baudRate,
    dataBits = DEFAULT_DATA_BITS,
    stopBits = DEFAULT_STOP_BITS,
    bufferSize = DEFAULT_BUFFER_SIZE
  } = options;
  const isBaudRateValid = Number.isInteger(baudRate) && baudRate > 0;
  if (!isBaudRateValid) {
    throw new TypeError("Failed to execute 'open' on 'SerialPort': a positive baudRate is required");
  }

  const isFramingValid = DATA_BITS.includes(dataBits) && STOP_BITS.includes(stopBits);
  if (!isFramingValid) {
    throw new TypeError("Failed to execute 'open' on 'SerialPort': dataBits must be 7 or 8 and stopBits 1 or 2");
  }

  const isBufferValid = Number.isInteger(bufferSize) && bufferSize > 0 && bufferSize < MAXIMUM_BUFFER_SIZE;
  if (!isBufferValid) {
    throw new TypeError("Failed to execute 'open' on 'SerialPort': bufferSize must be between 1 and 16777215");
  }

  return {
    baudRate,
    dataBits,
    stopBits,
    parity: options.parity ?? SerialParityName.NONE,
    bufferSize,
    flowControl: options.flowControl ?? SerialFlowControlName.NONE
  } satisfies SerialSettings;
}

/** `connect` and `disconnect` events: the port that came or went. */
export class SerialConnectionEvent extends Event {
  readonly port: SerialPort;

  /** Made when a port the page may use arrives or leaves. */
  constructor(type: string, init: { port: SerialPort }) {
    super(type, { bubbles: true });
    this.port = init.port;
  }
}

/** One serial port the user allowed this page to use. */
export class SerialPort extends ConnectionHandlerTarget {
  /** The port's name, such as `COM3`. WinUI-only. */
  readonly portName: string;

  /** The Windows device interface path. WinUI-only. */
  readonly interfacePath: string;
  private readonly info: SerialPortInfo;
  private connection: SerialConnection | undefined;
  private currentReadable: ReadableStream<Uint8Array> | null = null;
  private currentWritable: WritableStream<BufferSource> | null = null;
  private stopErrors: (() => void) | undefined;
  private isPresent = true;
  private pendingRead: Promise<Uint8Array | null> | undefined;
  private readonly known: SerialContext;

  /** Made by `getPorts` and `requestPort`. */
  constructor(known: SerialContext, info: SerialPortInfo) {
    super();
    this.known = known;
    this.info = info;
    this.portName = info.portName;
    this.interfacePath = info.id;
  }

  /** Whether the port is plugged in. */
  get connected() {
    return this.isPresent;
  }

  get readable() {
    return this.currentReadable;
  }

  get writable() {
    return this.currentWritable;
  }

  /**
   * What identifies the port when it is a USB one.
   *
   * @returns The vendor and product ids, when there are any.
   */
  getInfo() {
    return {
      ...this.info.usbVendorId === undefined ? {} : { usbVendorId: this.info.usbVendorId },
      ...this.info.usbProductId === undefined ? {} : { usbProductId: this.info.usbProductId }
    };
  }

  /**
   * Opens the port; `readable` and `writable` are streams of bytes after.
   *
   * @param options - The line settings; `baudRate` is required.
   * @throws {TypeError} When a setting is not valid.
   * @throws {DOMException} `InvalidStateError` when already open, `NetworkError` when it cannot be opened.
   */
  async open(options: SerialOptions) {
    const settings = settingsOf(options);
    const isOpen = this.connection !== undefined;
    if (isOpen) {
      throw invalidState("The port is already open.");
    }

    const connection = await guarded({
      work: () => this.known.backend.open({
        id: this.interfacePath,
        settings
      }),
      name: DomErrorName.NETWORK
    });
    this.connection = connection;
    this.currentWritable = this.createWritable(connection);
    this.currentReadable = this.createReadable({
      connection,
      bufferSize: settings.bufferSize
    });
  }

  /**
   * Closes the port after cancelling its readable and closing its writable.
   *
   * @throws {TypeError} When either stream is locked, as a stream cannot be cancelled then.
   * @throws {DOMException} `InvalidStateError` when the port is not open.
   */
  async close() {
    const connection = this.requireOpen();
    const { currentReadable: readable, currentWritable: writable } = this;
    const isLocked = readable?.locked === true || writable?.locked === true;
    if (isLocked) {
      throw new TypeError("Cannot close the port while its streams are locked: release the reader and the writer first");
    }

    this.connection = undefined;
    this.currentReadable = null;
    this.currentWritable = null;
    this.stopErrors?.();
    this.stopErrors = undefined;
    await Promise.all([readable?.cancel(), writable?.close()]);
    connection.close();
  }

  /** Takes back the permission; an open port is closed if its streams are free. */
  async forget() {
    const isOpen = this.connection !== undefined;
    if (isOpen) {
      await this.close();
    }

    this.known.grants.forget(this.interfacePath);
    this.known.ports.delete(this.interfacePath);
  }

  /**
   * Sets the output control lines.
   *
   * @param signals - At least one of `dataTerminalReady`, `requestToSend` and `break`.
   * @throws {TypeError} When none is given.
   */
  async setSignals(signals: SerialOutputSignals = {}) {
    const connection = this.requireOpen();
    const isEmpty = Object.values(signals).every(value => value === undefined);
    if (isEmpty) {
      throw new TypeError("Failed to execute 'setSignals' on 'SerialPort': at least one signal is required");
    }

    connection.setSignals(signals);
  }

  /**
   * Reads the input control lines.
   *
   * @returns The lines' states.
   */
  async getSignals() {
    return this.requireOpen().getSignals();
  }

  /** Called when the port leaves: the open state ends. */
  markGone() {
    this.isPresent = false;
    this.connection = undefined;
    this.currentReadable = null;
    this.currentWritable = null;
    this.stopErrors?.();
    this.stopErrors = undefined;
  }

  /** Closes the port without waiting for its streams; used when the API is uninstalled. */
  dispose() {
    this.connection?.close();
    this.markGone();
  }

  /** Called when the port arrives again. */
  markBack() {
    this.isPresent = true;
  }

  private requireOpen() {
    const { connection } = this;
    const isClosed = connection === undefined;
    if (isClosed) {
      throw invalidState("The port is not open.");
    }

    return connection;
  }

  private createReadable({ connection, bufferSize }: {
    connection: SerialConnection;
    bufferSize: number;
  }) {
    let current: ReadableStreamDefaultController<Uint8Array> | undefined;
    let isErrored = false;
    const nextChunk = () => this.nextChunk({
      connection,
      bufferSize
    });
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        current = controller;
      },
      async pull(controller) {
        const chunk = await nextChunk();
        if (isErrored) {
          return;
        }

        const isEnd = chunk === null;
        if (isEnd) {
          controller.close();
          return;
        }

        controller.enqueue(chunk);
      }
    }, new ByteLengthQueuingStrategy({ highWaterMark: bufferSize }));
    this.stopErrors?.();
    this.stopErrors = connection.onError(error => {
      isErrored = true;
      current?.error(new DOMException(`The serial line reported ${error}`, error));
      const isStillOpen = this.connection === connection;
      if (isStillOpen) {
        this.currentReadable = this.createReadable({
          connection,
          bufferSize
        });
      }
    });
    return stream;
  }

  private nextChunk({ connection, bufferSize }: {
    connection: SerialConnection;
    bufferSize: number;
  }) {
    const read = this.pendingRead ?? connection.read(bufferSize);
    this.pendingRead = read;
    return read.finally(() => {
      const isCurrent = this.pendingRead === read;
      if (isCurrent) {
        this.pendingRead = undefined;
      }
    });
  }

  private createWritable(connection: SerialConnection) {
    return new WritableStream<BufferSource>({
      async write(chunk) {
        await guarded({
          work: () => connection.write(bytesOfBufferSource(chunk)),
          name: DomErrorName.NETWORK
        });
      }
    });
  }

  get [Symbol.toStringTag]() {
    return "SerialPort";
  }
}

/**
 * The one SerialPort that stands for a port.
 *
 */
export function portOf({ known, info }: {
  known: SerialContext;
  info: SerialPortInfo;
}) {
  const existing = known.ports.get(info.id);
  const isKnown = existing !== undefined;
  if (isKnown) {
    return existing;
  }

  const created = new SerialPort(known, info);
  known.ports.set(info.id, created);
  return created;
}
