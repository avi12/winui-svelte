import type { TrayGesture } from "#src/tray/click-detector.js";
import type { TrayMessage } from "#src/tray/native.js";

/** How the tray learns what the user did, and when to look after the icon. */
export interface TrayInput {
  /** The icon shows now. */
  start(): void;

  /** The icon is hidden or removed. */
  stop(): void;

  /** Called after the icon was added or looked after. */
  settle(): void;

  /** Drops what arrived while a handler blocked. */
  discard(): void;

  /** The gestures a message of the shell stands for. */
  gesturesOf(message: TrayMessage): readonly TrayGesture[];

  /** True when the gesture was already reported another way. */
  isReported(gesture: TrayGesture): boolean;
}
