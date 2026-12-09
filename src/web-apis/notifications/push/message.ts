import type { PushChannel } from "#src/web-apis/notifications/push.js";

export const HEX_RADIX = 16;

export const SUPPORTED_ENCODINGS = ["aes128gcm"];

/** The options of `PushManager.subscribe`. */
export interface PushSubscriptionOptionsInit {
  readonly userVisibleOnly?: boolean;
  readonly applicationServerKey?: BufferSource | string | null;

  /** The Azure app id for Windows' notification service; overrides the install option. WinUI-only. */
  readonly remoteId?: string;
}

/** What a push subscription was made with. */
export class PushSubscriptionOptions {
  readonly userVisibleOnly: boolean;
  readonly applicationServerKey: ArrayBuffer | null;

  /** Made by `PushManager.subscribe`. */
  constructor({ userVisibleOnly, applicationServerKey }: {
    userVisibleOnly: boolean;
    applicationServerKey: ArrayBuffer | null;
  }) {
    this.userVisibleOnly = userVisibleOnly;
    this.applicationServerKey = applicationServerKey;
  }

  get [Symbol.toStringTag]() {
    return "PushSubscriptionOptions";
  }
}

/** The bytes of a push message, with the readers the spec names. */
export class PushMessageData {
  private readonly data: Uint8Array;

  /** Made by the push event. */
  constructor(data: Uint8Array) {
    this.data = data;
  }

  arrayBuffer() {
    return this.data.slice().buffer;
  }

  blob() {
    return new Blob([this.data.slice()]);
  }

  bytes() {
    return this.data.slice();
  }

  json() {
    const parsed: unknown = JSON.parse(this.text());
    return parsed;
  }

  text() {
    return new TextDecoder().decode(this.data);
  }

  get [Symbol.toStringTag]() {
    return "PushMessageData";
  }
}

/** The event `PushManager` fires for each message; WinUI-only (a browser fires it at the service worker). */
export class PushEvent extends Event {
  readonly data: PushMessageData | null;

  /** Made when a message arrives. */
  constructor(type: string, init: { data?: Uint8Array } = {}) {
    super(type);
    this.data = init.data === undefined ? null : new PushMessageData(init.data);
  }
}

/** A push subscription: the channel URI to give the app's server. */
export class PushSubscription {
  readonly endpoint: string;
  readonly expirationTime: number | null;
  readonly options: PushSubscriptionOptions;
  private readonly channel: PushChannel;
  private readonly release: () => void;

  /** Made by `PushManager.subscribe`. */
  constructor({ channel, options, release }: {
    channel: PushChannel;
    options: PushSubscriptionOptions;
    release: () => void;
  }) {
    this.channel = channel;
    this.endpoint = channel.uri;
    this.expirationTime = channel.expirationTime;
    this.options = options;
    this.release = release;
  }

  /** Windows' channel has no encryption keys of its own; always `null`. */
  getKey() {
    return null;
  }

  /** Closes the channel; resolves `true`. */
  async unsubscribe() {
    this.channel.close();
    this.release();
    return true;
  }

  toJSON() {
    return {
      endpoint: this.endpoint,
      expirationTime: this.expirationTime,
      keys: {}
    };
  }

  get [Symbol.toStringTag]() {
    return "PushSubscription";
  }
}
