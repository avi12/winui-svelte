import { windowsMediaSessionBackend } from "./media-session-source.ts";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";
import { isPlaybackState, isSupportedAction, MediaMetadata, type MediaMetadataExtras, type MediaPositionState, type MediaSessionAction, type MediaSessionActionHandler, type MediaSessionAutoRepeatMode, type MediaSessionBackend, type MediaSessionExtras, type MediaSessionPlaybackState, type MediaSessionRequest, MediaSessionRequestKind, STANDARD_ONLY_ACTIONS } from "#src/web-apis/media/media-session/types.js";
import type { MediaPlayer } from "#winui/windows/media/playback/MediaPlayer";

export type {
  MediaImage,
  MediaMetadataExtras,
  MediaMetadataInit,
  MediaPositionState,
  MediaSessionActionDetails,
  MediaSessionActionHandler,
  MediaSessionAutoRepeatMode,
  MediaSessionBackend,
  MediaSessionExtras,
  MediaSessionMediaType,
  MediaSessionPlaybackState,
  MediaSessionRequest,
  MediaSessionSnapshot,
} from "#src/web-apis/media/media-session/types.js";
export { MediaMetadata, MediaSessionAction } from "#src/web-apis/media/media-session/types.js";

declare global {
  // The extras join the standard types wherever this module is imported.
  interface MediaMetadataInit extends MediaMetadataExtras {}
  interface MediaSession extends MediaSessionExtras {}
}

/** The `navigator.mediaSession` object. */
export class MediaSession extends HandlerEventTarget {
  isShuffleEnabled = false;
  autoRepeatMode: MediaSessionAutoRepeatMode = "none";
  private currentMetadata: MediaMetadata | null = null;
  private isCameraActive = false;
  private isMicrophoneActive = false;
  private currentPlaybackState: MediaSessionPlaybackState = "none";
  private position: Required<MediaPositionState> | null = null;
  private readonly actionHandlers = new Map<MediaSessionAction, MediaSessionActionHandler>();
  private readonly backend: MediaSessionBackend;
  private readonly stopListening: () => void;

  /** Made by `installMediaSession`. */
  constructor(backend: MediaSessionBackend) {
    super();
    this.backend = backend;
    this.stopListening = backend.onRequest(request => {
      this.receive(request);
    });
  }

  get metadata() {
    return this.currentMetadata;
  }

  set metadata(value: MediaMetadata | null) {
    const isInvalid = value !== null && !(value instanceof MediaMetadata);
    if (isInvalid) {
      throw new TypeError("Failed to set the 'metadata' property on 'MediaSession': The provided value is not of type 'MediaMetadata'.");
    }

    this.currentMetadata?.attach(undefined);
    this.currentMetadata = value;
    value?.attach(() => {
      this.update();
    });
    this.update();
  }

  get playbackState() {
    return this.currentPlaybackState;
  }

  set playbackState(value: MediaSessionPlaybackState) {
    const isValid = isPlaybackState(value);
    if (isValid) {
      this.currentPlaybackState = value;
      this.update();
    }
  }

  get onshufflechange() {
    return this.getHandler("shufflechange");
  }

  set onshufflechange(handler: EventListener | null) {
    this.setHandler({
      type: "shufflechange",
      handler
    });
  }

  get onrepeatchange() {
    return this.getHandler("repeatchange");
  }

  set onrepeatchange(handler: EventListener | null) {
    this.setHandler({
      type: "repeatchange",
      handler
    });
  }

  /**
   * Sets or clears the handler of an action; the overlay's button for that
   * action is enabled while it has one.
   *
   * @throws {TypeError} When the action is not a `MediaSessionAction`.
   */
  setActionHandler(action: string, handler: MediaSessionActionHandler | null) {
    const isKnown = isSupportedAction(action) || STANDARD_ONLY_ACTIONS.includes(action);
    if (!isKnown) {
      throw new TypeError(`Failed to execute 'setActionHandler' on 'MediaSession': The provided value '${action}' is not a valid enum value of type MediaSessionAction.`);
    }

    if (isSupportedAction(action)) {
      this.setSupportedHandler({
        action,
        handler
      });
    }
  }

  /**
   * Tells the overlay where the playback is.
   *
   * @throws {TypeError} When the values cannot be a position, as the spec has it.
   */
  setPositionState(state?: MediaPositionState) {
    const isCleared = state === undefined || Object.keys(state).length === 0;
    if (isCleared) {
      this.position = null;
      this.update();
      return;
    }

    const { duration = 0, playbackRate = 1, position = 0 } = state;
    const isDurationInvalid = !(duration >= 0);
    const isRateInvalid = playbackRate === 0 || !Number.isFinite(playbackRate);
    const isPositionInvalid = !(position >= 0) || position > duration;
    const isInvalid = isDurationInvalid || isRateInvalid || isPositionInvalid;
    if (isInvalid) {
      throw new TypeError("Failed to execute 'setPositionState' on 'MediaSession': The provided position state is invalid.");
    }

    this.position = {
      duration,
      playbackRate,
      position
    };
    this.update();
  }

  /** Tells the backend; the Windows overlay has no camera indicator, so it shows nothing. */
  setCameraActive(isActive: boolean) {
    this.isCameraActive = isActive;
    this.update();
  }

  /** Tells the backend; the Windows overlay has no microphone indicator, so it shows nothing. */
  setMicrophoneActive(isActive: boolean) {
    this.isMicrophoneActive = isActive;
    this.update();
  }

  update() {
    const metadata = this.currentMetadata;
    this.backend.show({
      metadata: metadata === null ? null : {
        title: metadata.title,
        artist: metadata.artist,
        album: metadata.album,
        artwork: metadata.artwork,
        extras: metadata.extras
      },
      playbackState: this.currentPlaybackState,
      position: this.position,
      actions: new Set(this.actionHandlers.keys()),
      isShuffleEnabled: this.isShuffleEnabled,
      autoRepeatMode: this.autoRepeatMode,
      isCameraActive: this.isCameraActive,
      isMicrophoneActive: this.isMicrophoneActive
    });
  }

  /** Stops listening to the overlay and releases it. */
  dispose() {
    this.stopListening();
    this.backend.close();
  }

  get [Symbol.toStringTag]() {
    return "MediaSession";
  }

  private setSupportedHandler({ action, handler }: {
    action: MediaSessionAction;
    handler: MediaSessionActionHandler | null;
  }) {
    const isSet = typeof handler === "function";
    if (isSet) {
      this.actionHandlers.set(action, handler);
    } else {
      this.actionHandlers.delete(action);
    }

    this.update();
  }

  private receive(request: MediaSessionRequest) {
    const isShuffle = request.kind === MediaSessionRequestKind.SHUFFLE;
    if (isShuffle) {
      this.isShuffleEnabled = request.isEnabled;
      this.dispatchEvent(new Event("shufflechange"));
      return;
    }

    const isRepeat = request.kind === MediaSessionRequestKind.REPEAT;
    if (isRepeat) {
      this.autoRepeatMode = request.mode;
      this.dispatchEvent(new Event("repeatchange"));
      return;
    }

    this.actionHandlers.get(request.details.action)?.(request.details);
  }
}

/** What `installMediaSession` takes. */
export interface MediaSessionInstallOptions {
  /** Stands in for the Windows overlay; the tests give one. */
  readonly backend?: MediaSessionBackend;

  /**
   * The `MediaPlayer` whose transport controls the overlay is; pass the one
   * `createMediaPlayer` made so the player's own state shows. Without it the
   * session owns a silent player.
   */
  readonly player?: MediaPlayer;
}

/**
 * Defines `navigator.mediaSession`, `MediaSession` and `MediaMetadata` over
 * the Windows media overlay (`SystemMediaTransportControls`). Nothing is
 * defined until this is called; call it on the thread the app's code runs on.
 *
 * @param options - A player to share, and test stand-ins.
 * @returns The function that takes them away again.
 */
export function installMediaSession(options: MediaSessionInstallOptions = {}) {
  const backend = options.backend ?? windowsMediaSessionBackend({ player: options.player });
  const session = new MediaSession(backend);
  const uninstalls = [
    defineNavigatorProperty({
      name: "mediaSession",
      value: session
    }),
    defineProperty({
      name: "MediaSession",
      value: MediaSession
    }),
    defineProperty({
      name: "MediaMetadata",
      value: MediaMetadata
    })
  ];
  return () => {
    session.dispose();
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
