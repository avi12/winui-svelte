/** What a scheduler runs on: a clock, one alarm, and a queue for the next turn. */
export interface TimerDriver {
  /** Milliseconds on a clock that only goes forward. */
  now(): number;

  /** Calls `fire` once after at least `delay` milliseconds; replaces the alarm that was set. */
  arm(delay: number): void;

  /** Cancels the alarm. */
  disarm(): void;

  /** Runs `callback` on a later turn, before the next alarm is waited for. */
  enqueue(callback: () => void): void;
}

interface TimerHost {
  start(timeout: Timeout): void;
  stop(timeout: Timeout): void;
}

interface TimeoutOptions {
  id: number;
  invoke: (self: Timeout) => void;
  delay: number;
  nesting: number;
  isRepeating: boolean;
  host: TimerHost;
}

/** What `setTimeout` and `setInterval` return; the same members as Node's `Timeout`. */
export class Timeout {
  readonly id: number;
  readonly invoke: (self: Timeout) => void;
  readonly delay: number;
  readonly isRepeating: boolean;
  nesting: number;
  isActive = false;
  isRefed = true;
  dueAt = 0;
  sequence = 0;
  private readonly host: TimerHost;

  constructor(options: TimeoutOptions) {
    this.id = options.id;
    this.invoke = options.invoke;
    this.delay = options.delay;
    this.nesting = options.nesting;
    this.isRepeating = options.isRepeating;
    this.host = options.host;
  }

  /** Marks the timer as one that keeps the thread alive; timers here never do, so this only answers `hasRef`. */
  ref() {
    this.isRefed = true;
    return this;
  }

  /** The counterpart of `ref`. */
  unref() {
    this.isRefed = false;
    return this;
  }

  /** Whether `ref` was the last of the two called. */
  hasRef() {
    return this.isRefed;
  }

  /** Starts the wait again from now; a timer that already fired is scheduled once more. */
  refresh() {
    this.host.start(this);
    return this;
  }

  /** Cancels the timer, as `clearTimeout` does. */
  close() {
    this.host.stop(this);
    return this;
  }

  [Symbol.toPrimitive]() {
    return this.id;
  }

  [Symbol.dispose]() {
    this.close();
  }
}

/** What `setImmediate` returns. */
export class Immediate {
  readonly invoke: (self: Immediate) => void;
  isActive = true;
  isRefed = true;

  constructor(invoke: (self: Immediate) => void) {
    this.invoke = invoke;
  }

  /** See `Timeout.ref`. */
  ref() {
    this.isRefed = true;
    return this;
  }

  /** See `Timeout.unref`. */
  unref() {
    this.isRefed = false;
    return this;
  }

  /** See `Timeout.hasRef`. */
  hasRef() {
    return this.isRefed;
  }

  [Symbol.dispose]() {
    this.isActive = false;
  }
}

/** A scheduled timer in the queue. */
export interface Entry {
  readonly timeout: Timeout;
  readonly dueAt: number;
  readonly sequence: number;
}

class InvalidCallbackError extends TypeError {
  readonly code = "ERR_INVALID_ARG_TYPE";

  constructor(received: unknown) {
    super(`The "callback" argument must be of type function. Received ${typeof received}`);
  }
}

/** Refuses a timer callback that is not a function. */
export function assertCallback(callback: unknown) {
  const isFunction = typeof callback === "function";
  if (!isFunction) {
    throw new InvalidCallbackError(callback);
  }
}
