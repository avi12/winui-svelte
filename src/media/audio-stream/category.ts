/** What an audio session is for; Windows tunes the graph (and turns echo cancellation on) by it. */
export const AudioCategory = {
  /** A live conversation, such as a call; echo cancellation is on and other sounds may be lowered. */
  COMMUNICATIONS: "communications",
  /** Spoken output the user listens to, such as an assistant or a screen reader. */
  SPEECH: "speech",
  /** Playback the user chose, such as music or a video. */
  MEDIA: "media",
  /** Players talking to each other in a game. */
  GAME_CHAT: "gameChat",
  /** Anything else. */
  OTHER: "other"
} as const;

/** What an audio session is for. */
export type AudioCategory = (typeof AudioCategory)[keyof typeof AudioCategory];
