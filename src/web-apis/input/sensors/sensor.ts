import type { Delivery } from "#src/devices/live/delivery.js";
import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { listenToSource } from "#src/web-apis/events/source-events.js";
import {
  MILLISECONDS_PER_SECOND,
  type SensorBackend,
  type SensorChannel,
  type SensorKind,
  type SensorValues
} from "#src/web-apis/input/sensors/backend.js";

/** The options of a sensor's constructor. */
export interface SensorOptions {
  /** How many readings a second are wanted; the sensor's own minimum interval is the limit. */
  readonly frequency?: number;
  readonly referenceFrame?: "device" | "screen";
}

/** Fired on a sensor's `error` event. */
export class SensorErrorEvent extends Event {
  readonly error: DOMException;

  /** Made by a sensor. */
  constructor(type: string, init: { error: DOMException }) {
    super(type);
    this.error = init.error;
  }
}

interface SensorContext {
  readonly backend: SensorBackend;
  readonly deliver: Delivery | undefined;
}

export let context: SensorContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: SensorContext | undefined) {
  context = value;
}

function requireContext() {
  if (!context) {
    throw new DOMException("Sensors are not installed: call installSensors() first", "InvalidStateError");
  }

  return context;
}

/** The base of the sensor classes: `start`, `stop`, `activated`, `hasReading`, `timestamp` and the events. */
export class Sensor<Kind extends SensorKind = SensorKind> extends HandlerEventTarget {
  private readonly kind: Kind;
  private readonly frequency: number | undefined;
  private channel: SensorChannel<SensorValues[Kind]> | undefined;
  private stopListening: (() => void) | undefined;
  private latest: SensorValues[Kind] | null = null;
  private isActive = false;
  private readingTime: number | null = null;

  /** Made by the sensor classes. */
  constructor({ kind, options }: {
    kind: Kind;
    options: SensorOptions | undefined;
  }) {
    super();
    this.kind = kind;
    this.frequency = options?.frequency;
  }

  get activated() {
    return this.isActive;
  }

  get hasReading() {
    return this.latest !== null;
  }

  get timestamp() {
    return this.readingTime;
  }

  /** The last reading in the units of the Generic Sensor API; subclasses expose it as `x`, `illuminance` and so on. */
  protected get value() {
    return this.latest;
  }

  /** Starts reading: `activate`, then `reading` on each reading; `error` when the machine lacks the sensor. */
  start() {
    if (this.isActive) {
      return;
    }

    const { backend, deliver } = requireContext();
    const channel = backend.open(this.kind);
    const isMissing = channel === null;
    if (isMissing) {
      queueMicrotask(() => this.fail("The sensor is not available on this machine"));
      return;
    }

    this.channel = channel;
    this.isActive = true;
    const hasFrequency = this.frequency !== undefined && this.frequency > 0;
    if (hasFrequency) {
      channel.setIntervalMilliseconds(MILLISECONDS_PER_SECOND / (this.frequency ?? 1));
    }

    this.stopListening = listenToSource({
      subscriptions: [notify => channel.listen(notify)],
      onChange: () => this.take(),
      ...deliver === undefined ? {} : { deliver }
    });
    this.dispatchEvent(new Event("activate"));
    this.take();
  }

  /** Stops reading; the last reading is forgotten. */
  stop() {
    this.stopListening?.();
    this.stopListening = undefined;
    this.channel = undefined;
    this.isActive = false;
    this.latest = null;
    this.readingTime = null;
  }

  get onreading() {
    return this.getHandler("reading");
  }

  set onreading(handler: EventListener | null) {
    this.setHandler({
      type: "reading",
      handler
    });
  }

  get onerror() {
    return this.getHandler("error");
  }

  set onerror(handler: EventListener | null) {
    this.setHandler({
      type: "error",
      handler
    });
  }

  get onactivate() {
    return this.getHandler("activate");
  }

  set onactivate(handler: EventListener | null) {
    this.setHandler({
      type: "activate",
      handler
    });
  }

  private take() {
    const value = this.channel?.read() ?? null;
    if (!value) {
      return;
    }

    this.latest = value;
    this.readingTime = performance.now();
    this.dispatchEvent(new Event("reading"));
  }

  private fail(message: string) {
    this.dispatchEvent(new SensorErrorEvent("error", { error: new DOMException(message, DomErrorName.NOT_READABLE) }));
  }
}
