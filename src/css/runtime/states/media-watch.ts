import { watchAll } from "./property-watch.ts";
import type { Watched } from "./property-watch.ts";
import type { ReadProperty } from "#src/css/runtime/engine/runtime-types.js";
import { readMember } from "#src/css/runtime/native-members.js";
import type { NativeValue } from "#src/winrt/native-value.js";

// The states of a MediaPlayerElement are its player's and the player's
// session's. The element has no player until it is given a source, and may be
// handed another, so what is listened to follows the element's `mediaPlayer`.

const PLAYER = "mediaPlayer";
const SESSION = "playbackSession";
// Windows.Media.Playback.MediaPlaybackState
const BUFFERING = 2;
const PLAYING = 3;

function isObject(value: NativeValue): value is object {
  return typeof value === "object" && value !== null;
}

function playbackStateOf(read: ReadProperty) {
  return readMember({
    target: readMember({
      target: read(PLAYER),
      key: SESSION
    }),
    key: "playbackState"
  });
}

/** Whether the control is one that plays media, with or without something to play. */
export function isPlayer(read: ReadProperty) {
  return read(PLAYER) !== undefined;
}

/** Whether the player waits for data to go on. */
export function isBuffering(read: ReadProperty) {
  return playbackStateOf(read) === BUFFERING;
}

/** Whether the player plays, or would if it had the data (CSS's `:playing`). */
export function isPlaying(read: ReadProperty) {
  return playbackStateOf(read) === PLAYING || isBuffering(read);
}

/** Whether the player makes no sound. */
export function isMuted(read: ReadProperty) {
  return readMember({
    target: read(PLAYER),
    key: "isMuted"
  }) === true;
}

/** Follows the player of a control and calls `changed` as it plays, waits, stops or is muted. */
export function watchPlayer({ native, control, changed }: Watched) {
  let stops: (() => void)[] = [];
  function stop() {
    for (const each of stops) {
      each();
    }

    stops = [];
  }

  function follow() {
    stop();
    const player = native.read({
      control,
      property: PLAYER
    });
    const session = readMember({
      target: player,
      key: SESSION
    });
    if (isObject(player)) {
      stops.push(...[native.subscribe(player, "IsMutedChanged", changed) ?? []].flat());
    }

    if (isObject(session)) {
      stops.push(...[native.subscribe(session, "PlaybackStateChanged", changed) ?? []].flat());
    }
  }

  const isPlayerless = native.read({
    control,
    property: PLAYER
  }) === undefined;
  if (isPlayerless) {
    return [];
  }

  follow();
  return [stop, ...watchAll({
    native,
    control,
    properties: [PLAYER],
    // The element may be given its player before it is in the window, which no property tells
    events: ["Loaded"],
    changed() {
      follow();
      changed();
    }
  })];
}
