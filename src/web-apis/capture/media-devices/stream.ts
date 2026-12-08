import { MediaKind, TrackState } from "#src/web-apis/capture/media-devices/types.js";
import type { MediaStreamTrack } from "#src/web-apis/capture/media-devices/track.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import type { MediaCapture } from "#winui/windows/media/capture/MediaCapture";

/** The standard `MediaStream`: a set of tracks. */
export class MediaStream extends HandlerEventTarget {
  readonly id = crypto.randomUUID();
  private readonly tracks: MediaStreamTrack[] = [];
  private nativeCapture: MediaCapture | undefined;

  constructor(source?: MediaStream | readonly MediaStreamTrack[]) {
    super();
    const initial = source instanceof MediaStream ? source.getTracks().map(track => track.clone()) : source ?? [];
    for (const track of initial) {
      this.tracks.push(track);
    }

    const isCopy = source instanceof MediaStream;
    if (isCopy) {
      this.nativeCapture = source.mediaCapture;
    }
  }

  /** Whether any track is live. */
  get active() {
    return this.tracks.some(track => track.readyState === TrackState.LIVE);
  }

  /** The `MediaCapture` that feeds the stream, for everything WinRT does with it; WinUI-only. */
  get mediaCapture() {
    return this.nativeCapture;
  }

  set mediaCapture(value: MediaCapture | undefined) {
    this.nativeCapture = value;
  }

  get onaddtrack() {
    return this.getHandler("addtrack");
  }

  set onaddtrack(handler: EventListener | null) {
    this.setHandler({
      type: "addtrack",
      handler
    });
  }

  get onremovetrack() {
    return this.getHandler("removetrack");
  }

  set onremovetrack(handler: EventListener | null) {
    this.setHandler({
      type: "removetrack",
      handler
    });
  }

  getTracks() {
    return [...this.tracks];
  }

  getAudioTracks() {
    return this.tracks.filter(track => track.kind === MediaKind.AUDIO);
  }

  getVideoTracks() {
    return this.tracks.filter(track => track.kind === MediaKind.VIDEO);
  }

  getTrackById(id: string) {
    return this.tracks.find(track => track.id === id) ?? null;
  }

  addTrack(track: MediaStreamTrack) {
    const isKnown = this.tracks.includes(track);
    if (isKnown) {
      return;
    }

    this.tracks.push(track);
    this.dispatchEvent(new Event("addtrack"));
  }

  removeTrack(track: MediaStreamTrack) {
    const index = this.tracks.indexOf(track);
    const isKnown = index >= 0;
    if (isKnown) {
      this.tracks.splice(index, 1);
      this.dispatchEvent(new Event("removetrack"));
    }
  }

  clone() {
    return new MediaStream(this);
  }

  get [Symbol.toStringTag]() {
    return "MediaStream";
  }
}
