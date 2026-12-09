/** What the system transport controls ask for. */
export const MediaSessionRequestKind = {
  ACTION: "action",
  SHUFFLE: "shuffle",
  REPEAT: "repeat"
} as const;

/** What the system transport controls ask for. */
export type MediaSessionRequestKind = (typeof MediaSessionRequestKind)[keyof typeof MediaSessionRequestKind];

/** The `MediaSessionAction` values the Windows media overlay can raise. */
export const MediaSessionAction = {
  PLAY: "play",
  PAUSE: "pause",
  STOP: "stop",
  PREVIOUS_TRACK: "previoustrack",
  NEXT_TRACK: "nexttrack",
  SEEK_BACKWARD: "seekbackward",
  SEEK_FORWARD: "seekforward",
  SEEK_TO: "seekto"
} as const;

/** One of the values of `MediaSessionAction`. */
export type MediaSessionAction = (typeof MediaSessionAction)[keyof typeof MediaSessionAction];

export const STANDARD_ONLY_ACTIONS = ["skipad", "togglecamera", "togglemicrophone", "hangup", "previousslide", "nextslide", "enterpictureinpicture"];

const PLAYBACK_STATES = ["none", "paused", "playing"] as const;

/** What the standard `MediaSession.playbackState` can be. */
export type MediaSessionPlaybackState = (typeof PLAYBACK_STATES)[number];

/** What kind of media the overlay shows the session as; WinUI-only. */
export type MediaSessionMediaType = "music" | "video" | "image";

/** What a Windows repeat button can ask for; WinUI-only. */
export type MediaSessionAutoRepeatMode = "none" | "track" | "list";

/** A picture of the standard `MediaMetadata.artwork` list. */
export interface MediaImage {
  readonly src: string;
  readonly sizes?: string;
  readonly type?: string;
}

/** What Windows adds to the standard `MediaMetadataInit`; a browser ignores every member. */
export interface MediaMetadataExtras {
  /** Music, video or image: how the overlay lays out the metadata; `music` by default. */
  readonly mediaType?: MediaSessionMediaType;

  /** The album's artist, music only. */
  readonly albumArtist?: string;

  /** The number of the track in the album, music only. */
  readonly trackNumber?: number;

  /** How many tracks the album has, music only. */
  readonly albumTrackCount?: number;

  /** The genres, music and video. */
  readonly genres?: readonly string[];

  /** The second line of a video, video only. */
  readonly subtitle?: string;
}

/** The standard `MediaMetadataInit`, with the extras. */
export interface MediaMetadataInit extends MediaMetadataExtras {
  readonly title?: string;
  readonly artist?: string;
  readonly album?: string;
  readonly artwork?: readonly MediaImage[];
}

/** What `setActionHandler` handlers receive. */
export interface MediaSessionActionDetails {
  readonly action: MediaSessionAction;
  readonly seekTime?: number;
  readonly seekOffset?: number;
  readonly fastSeek?: boolean;
}

/** A `setActionHandler` callback. */
export type MediaSessionActionHandler = (details: MediaSessionActionDetails) => void;

/** The position `setPositionState` was given, in seconds. */
export interface MediaPositionState {
  readonly duration?: number;
  readonly playbackRate?: number;
  readonly position?: number;
}

/** What Windows adds to `navigator.mediaSession`; set it, then call `update()`. */
export interface MediaSessionExtras {
  /** Whether the overlay shows shuffle as on; the overlay's shuffle button changes it and raises `shufflechange`. */
  isShuffleEnabled?: boolean;

  /** The repeat mode the overlay shows; its repeat button changes it and raises `repeatchange`. */
  autoRepeatMode?: MediaSessionAutoRepeatMode;

  /** Shows the state again; the setters do it, so call it only after setting `isShuffleEnabled` or `autoRepeatMode`. */
  update(): void;
}

/** Everything the overlay shows, handed to the backend whenever any of it changes. */
export interface MediaSessionSnapshot {
  readonly metadata: {
    readonly title: string;
    readonly artist: string;
    readonly album: string;
    readonly artwork: readonly MediaImage[];
    readonly extras: MediaMetadataExtras;
  } | null;
  readonly playbackState: MediaSessionPlaybackState;
  readonly position: Required<MediaPositionState> | null;
  readonly actions: ReadonlySet<MediaSessionAction>;
  readonly isShuffleEnabled: boolean;
  readonly autoRepeatMode: MediaSessionAutoRepeatMode;
  readonly isCameraActive: boolean;
  readonly isMicrophoneActive: boolean;
}

/** What the overlay asked for. */
export type MediaSessionRequest =
  | {
    readonly kind: typeof MediaSessionRequestKind.ACTION;
    readonly details: MediaSessionActionDetails;
  }
  | {
    readonly kind: typeof MediaSessionRequestKind.SHUFFLE;
    readonly isEnabled: boolean;
  }
  | {
    readonly kind: typeof MediaSessionRequestKind.REPEAT;
    readonly mode: MediaSessionAutoRepeatMode;
  };

/** What `navigator.mediaSession` drives: the Windows media overlay in the app, a fake in the tests. */
export interface MediaSessionBackend {
  show(snapshot: MediaSessionSnapshot): void;
  onRequest(callback: (request: MediaSessionRequest) => void): () => void;
  close(): void;
}

/**
 * Whether a string is a media session action this supports.
 *
 */
export function isSupportedAction(action: string): action is MediaSessionAction {
  return Object.values<string>(MediaSessionAction).includes(action);
}

/**
 * Whether a string is a playback state.
 *
 */
export function isPlaybackState(value: string): value is MediaSessionPlaybackState {
  return PLAYBACK_STATES.some(state => state === value);
}

/** The standard `MediaMetadata`: what the overlay shows about what plays. */
export class MediaMetadata {
  readonly extras: MediaMetadataExtras;
  private fields: {
    title: string;
    artist: string;
    album: string;
    artwork: readonly MediaImage[];
  };
  private onChange: (() => void) | undefined;

  constructor(init: MediaMetadataInit = {}) {
    const { title, artist, album, artwork, ...extras } = init;
    this.fields = {
      title: title ?? "",
      artist: artist ?? "",
      album: album ?? "",
      artwork: artwork?.map(image => ({ ...image })) ?? []
    };
    this.extras = extras;
  }

  get title() {
    return this.fields.title;
  }

  set title(value: string) {
    this.fields.title = String(value);
    this.onChange?.();
  }

  get artist() {
    return this.fields.artist;
  }

  set artist(value: string) {
    this.fields.artist = String(value);
    this.onChange?.();
  }

  get album() {
    return this.fields.album;
  }

  set album(value: string) {
    this.fields.album = String(value);
    this.onChange?.();
  }

  get artwork() {
    return this.fields.artwork;
  }

  set artwork(value: readonly MediaImage[]) {
    this.fields.artwork = value.map(image => ({ ...image }));
    this.onChange?.();
  }

  /** Told by the session this metadata is set on; `undefined` detaches it. */
  attach(onChange: (() => void) | undefined) {
    this.onChange = onChange;
  }

  get [Symbol.toStringTag]() {
    return "MediaMetadata";
  }
}
