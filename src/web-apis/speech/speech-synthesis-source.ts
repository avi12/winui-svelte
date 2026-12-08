import { SpeechBoundaryKind } from "#src/web-apis/speech/speech-synthesis/types.js";
import type {
  SpeechBoundary,
  SpeechControl,
  SpeechListener,
  SpeechRequest,
  SpeechSynthesisBackend,
  SpeechVoiceInfo
} from "./speech-synthesis.ts";
import { read } from "#src/renderer/host/values/reflect.js";
import { MediaSource } from "#winui/windows/media/core/MediaSource";
import { IMediaPlaybackSource } from "#winui/windows/media/playback/IMediaPlaybackSource";
import { MediaPlaybackItem } from "#winui/windows/media/playback/MediaPlaybackItem";
import { MediaPlaybackState } from "#winui/windows/media/playback/MediaPlaybackState";
import { MediaPlayer } from "#winui/windows/media/playback/MediaPlayer";
import { TimedMetadataTrackPresentationMode } from "#winui/windows/media/playback/TimedMetadataTrackPresentationMode";
import { SpeechAppendedSilence } from "#winui/windows/media/speech-synthesis/SpeechAppendedSilence";
import { SpeechPunctuationSilence } from "#winui/windows/media/speech-synthesis/SpeechPunctuationSilence";
import type { SpeechSynthesisStream } from "#winui/windows/media/speech-synthesis/SpeechSynthesisStream";
import { SpeechSynthesizer } from "#winui/windows/media/speech-synthesis/SpeechSynthesizer";
import { VoiceGender } from "#winui/windows/media/speech-synthesis/VoiceGender";
import type { VoiceInformation } from "#winui/windows/media/speech-synthesis/VoiceInformation";

const TICKS_PER_MILLISECOND = 10_000n;
const MIN_SPEAKING_RATE = 0.5;
const MAX_SPEAKING_RATE = 6;
const SENTENCE_TRACK = "SpeechSentence";
const WORD_TRACK = "SpeechWord";
const TAG_PATTERN = /<[^>]*>/gu;
const WORD_PATTERN = /[\p{L}\p{N}']+/gu;
const SENTENCE_PATTERN = /[^.!?]+[.!?]*/gu;
const NATIVE_OBJECT = "_obj";
const ONLINE_VOICE_PATTERN = /online|natural/iu;

/** A boundary of rendered speech, with the time it is spoken at. */
export interface RenderedBoundary extends SpeechBoundary {
  readonly milliseconds: number;
}

/** Speech turned into audio without playing it. */
export interface RenderedSpeech {
  readonly boundaries: readonly RenderedBoundary[];
  readonly contentType: string;
  readonly byteLength: number;
}

interface PlaybackControl {
  player: MediaPlayer | undefined;

  /** Removes the listeners and closes the player. */
  release: () => void;
  isCanceled: boolean;
}

function voiceInfoOf({ voice, defaultId }: {
  voice: VoiceInformation;
  defaultId: string;
}) {
  return {
    id: voice.id,
    name: voice.displayName,
    language: voice.language,
    isDefault: voice.id === defaultId,
    isLocal: !ONLINE_VOICE_PATTERN.test(voice.id),
    gender: voice.gender === VoiceGender.Female ? "female" : "male",
    description: voice.description
  } satisfies SpeechVoiceInfo;
}

function allVoices() {
  return [...(SpeechSynthesizer.allVoices ?? [])];
}

function voiceOf(request: SpeechRequest) {
  const voices = allVoices();
  const language = request.language.toLowerCase();
  const hasLanguage = language !== "";
  return voices.find(voice => voice.id === request.voiceId)
    ?? (hasLanguage ? voices.find(voice => voice.language.toLowerCase().startsWith(language)) : undefined);
}

function markupFree(request: SpeechRequest) {
  return request.isSsml ? request.text.replace(TAG_PATTERN, " ") : request.text;
}

function timeOf(time: { duration: bigint }) {
  return Number(time.duration / TICKS_PER_MILLISECOND);
}

// SpeechCue (the text and char positions of a cue) is not bound, so the nth
// word cue is the nth word of the text and the nth sentence cue the nth sentence.
function boundariesOf({ stream, request }: {
  stream: SpeechSynthesisStream;
  request: SpeechRequest;
}) {
  const plain = markupFree(request);
  const parts = new Map([
    [WORD_TRACK, {
      kind: SpeechBoundaryKind.WORD,
      texts: plain.match(WORD_PATTERN) ?? []
    }],
    [SENTENCE_TRACK, {
      kind: SpeechBoundaryKind.SENTENCE,
      texts: plain.match(SENTENCE_PATTERN) ?? []
    }]
  ]);
  const boundaries: RenderedBoundary[] = [];
  for (const track of stream.timedMetadataTracks ?? []) {
    const part = parts.get(track.label);
    for (const [i, cue] of [...(track.cues ?? [])].entries()) {
      boundaries.push({
        kind: part?.kind ?? SpeechBoundaryKind.MARK,
        text: (part?.texts[i] ?? "").trim(),
        milliseconds: timeOf(cue.startTime)
      });
    }
  }

  for (const marker of stream.markers ?? []) {
    boundaries.push({
      kind: SpeechBoundaryKind.MARK,
      text: marker.text,
      milliseconds: timeOf(marker.time)
    });
  }

  return boundaries.sort((first, second) => first.milliseconds - second.milliseconds);
}

function configure({ synthesizer, request }: {
  synthesizer: SpeechSynthesizer;
  request: SpeechRequest;
}) {
  const options = synthesizer.options;
  options.includeWordBoundaryMetadata = true;
  options.includeSentenceBoundaryMetadata = true;
  options.audioVolume = request.volume;
  options.audioPitch = request.pitch;
  options.speakingRate = Math.min(MAX_SPEAKING_RATE, Math.max(MIN_SPEAKING_RATE, request.rate));
  options.punctuationSilence = request.punctuationSilence === "minimal" ? SpeechPunctuationSilence.Min : SpeechPunctuationSilence.Default;
  options.appendedSilence = request.appendedSilence === "minimal" ? SpeechAppendedSilence.Min : SpeechAppendedSilence.Default;
  const voice = voiceOf(request);
  const hasVoice = voice !== undefined;
  if (hasVoice) {
    synthesizer.voice = voice;
  }
}

async function synthesize(request: SpeechRequest) {
  const synthesizer = new SpeechSynthesizer();
  try {
    configure({
      synthesizer,
      request
    });

    if (request.isSsml) {
      return await synthesizer.synthesizeSsmlToStreamAsync(request.text);
    }

    return await synthesizer.synthesizeTextToStreamAsync(request.text);
  } finally {
    synthesizer.close();
  }
}

/**
 * Turns an utterance into audio without playing it: nothing is audible, and
 * the word, sentence and bookmark boundaries come with the time they are
 * spoken at.
 *
 * @param request - What to speak, and how.
 * @returns The boundaries, the audio's media type and its size in bytes.
 */
export async function renderSpeech(request: SpeechRequest) {
  const stream = await synthesize(request);
  const result = {
    boundaries: boundariesOf({
      stream,
      request
    }),
    contentType: stream.contentType,
    byteLength: Number(stream.size)
  } satisfies RenderedSpeech;
  stream.close();
  return result;
}

// Calls `onCue` with a cue's start as playback reaches it. A track raises cues only once it is presented.
function followCues({ item, onCue }: {
  item: MediaPlaybackItem;
  onCue: (milliseconds: number) => void;
}) {
  const tracks = item.timedMetadataTracks;
  return Array.from({ length: tracks.size }, (_, iTrack) => {
    const stop = tracks.getAt(iTrack).onCueEntered((_track, { cue }) => onCue(timeOf(cue.startTime)));
    tracks.setPresentationMode(iTrack, TimedMetadataTrackPresentationMode.ApplicationPresented);
    return stop;
  });
}

async function play({ request, listener, control }: {
  request: SpeechRequest;
  listener: SpeechListener;
  control: PlaybackControl;
}) {
  const stream = await synthesize(request);
  const boundaries = boundariesOf({
    stream,
    request
  });
  if (control.isCanceled) {
    stream.close();
    return;
  }

  const player = new MediaPlayer();
  control.player = player;
  const item = new MediaPlaybackItem(MediaSource.createFromStream(stream, stream.contentType));
  let iNext = 0;
  let isStarted = false;
  function start() {
    if (!isStarted) {
      isStarted = true;
      listener.onStart();
    }
  }

  // Every boundary up to the time, so one with no cue of its own is not lost.
  function raiseThrough(milliseconds: number) {
    start();
    const due = boundaries.slice(iNext).filter(boundary => boundary.milliseconds <= milliseconds);
    iNext += due.length;
    for (const boundary of due) {
      listener.onBoundary(boundary);
    }
  }

  const stops = [
    ...followCues({
      item,
      onCue: raiseThrough
    }),
    player.playbackSession.onPlaybackStateChanged(session => {
      const isPlaying = session.playbackState === MediaPlaybackState.Playing;
      if (isPlaying) {
        start();
      }
    }),
    player.onMediaEnded(() => {
      raiseThrough(Number.POSITIVE_INFINITY);
      control.release();
      listener.onEnd();
    }),
    player.onMediaFailed(() => {
      control.release();
      listener.onError("synthesis-failed");
    })
  ];
  control.release = () => {
    control.release = () => undefined;
    for (const stop of stops) {
      stop();
    }

    player.close();
  };
  // The projection's `from` takes the WinRT object, which `MediaPlaybackItem` keeps to itself.
  player.source = IMediaPlaybackSource.from(read(item, NATIVE_OBJECT));
  player.play();
}

/**
 * The backend over Windows' `SpeechSynthesizer`: each utterance is rendered
 * into a `SpeechSynthesisStream` and played by a `MediaPlayer` of its own,
 * with the stream's boundaries raised as the player enters their cues.
 *
 * @returns The backend.
 */
export function windowsSpeechSynthesisBackend() {
  const backend = {
    voices() {
      const defaultId = SpeechSynthesizer.defaultVoice.id;
      return allVoices().map(voice => voiceInfoOf({
        voice,
        defaultId
      }));
    },
    speak({ request, listener }) {
      const control: PlaybackControl = {
        player: undefined,
        release: () => undefined,
        isCanceled: false
      };
      play({
        request,
        listener,
        control
      }).catch((error: unknown) => {
        const isVoiceProblem = error instanceof Error && /voice/iu.test(error.message);
        const code = isVoiceProblem ? "voice-unavailable" : "synthesis-failed";
        listener.onError(code);
      });
      return {
        pause() {
          control.player?.pause();
        },
        resume() {
          control.player?.play();
        },
        cancel() {
          control.isCanceled = true;
          control.release();
        }
      } satisfies SpeechControl;
    }
  } satisfies SpeechSynthesisBackend;
  return backend;
}
