/** What an audio session is for; Windows tunes the graph (and turns echo cancellation on) by it. */
export const AudioCategory = {
  COMMUNICATIONS: "communications",
  SPEECH: "speech",
  MEDIA: "media",
  GAME_CHAT: "gameChat",
  OTHER: "other"
} as const;

/** What an audio session is for. */
export type AudioCategory = (typeof AudioCategory)[keyof typeof AudioCategory];
