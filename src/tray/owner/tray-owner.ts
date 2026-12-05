import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bindDll, wideMemory } from "#src/win32-calls.js";

/** The window message the shell sends for the icon's mouse, keyboard and touch events. */
export const CALLBACK_MESSAGE = 0x8001;
const WS_POPUP = 0x80000000;
const PEEK_REMOVE = 1;
const MESSAGE_SIZE = 48;
const MESSAGE_ALIGNMENT = 8;
const MESSAGE_OFFSET_WPARAM = 16;
const MESSAGE_OFFSET_LPARAM = 24;

/** What changed around the icon: the shell restarted, or a setting or the display did. */
export const TrayShellChange = {
  TASKBAR_CREATED: "taskbarCreated",
  SETTINGS: "settings"
} as const;
/** One of `TrayShellChange`'s values. */
export type TrayShellChange = typeof TrayShellChange[keyof typeof TrayShellChange];

/** The parameters of one callback message of the shell. */
export interface CallbackParameters {
  readonly wparam: bigint;
  readonly lparam: bigint;
}

/** What an owner window tells as it happens. */
export interface TrayOwnerListeners {
  onMessage(message: CallbackParameters): void;
  onShellChange(change: TrayShellChange): void;
}

/** The hidden top-level window that owns an icon, and how its messages reach JavaScript. */
export interface TrayOwner {
  create(): bigint;
  destroy(hwnd: bigint): void;

  /** Takes the callback messages that are waiting. */
  read(hwnd: bigint): CallbackParameters[];

  /** Tells of messages as they arrive; absent when they can only be polled with `read`. */
  readonly listen?: ((hwnd: bigint, listeners: TrayOwnerListeners) => void) | undefined;
}

/** Takes the messages with one id that wait in this thread's queue for a window. */
export function createQueueReader() {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      peekMessage: ["PeekMessageW", ["pointer", "pointer", "u32", "u32", "u32"], "i32"]
    }
  });
  const buffer = DynComRawMemory.allocate(MESSAGE_SIZE, MESSAGE_ALIGNMENT);
  return ({ hwnd, message }: {
    readonly hwnd: bigint;
    readonly message: number;
  }) => {
    const taken: CallbackParameters[] = [];
    while (user32.peekMessage(buffer, hwnd, message, message, PEEK_REMOVE) !== 0) {
      taken.push({
        wparam: buffer.readU64(MESSAGE_OFFSET_WPARAM),
        lparam: buffer.readU64(MESSAGE_OFFSET_LPARAM)
      });
    }

    return taken;
  };
}

/**
 * An owner window with no procedure of its own, whose posted messages are read by polling: what a
 * processor the machine code cannot run on gets.
 */
export function createPolledOwner() {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      createWindow: [
        "CreateWindowExW",
        ["u32", "pointer", "pointer", "u32", "i32", "i32", "i32", "i32", "pointer", "pointer", "pointer", "pointer"],
        "pointer"
      ],
      destroyWindow: ["DestroyWindow", ["pointer"], "i32"]
    }
  });
  const readQueue = createQueueReader();
  const owner: TrayOwner = {
    create() {
      const classText = wideMemory("STATIC");
      try {
        return user32.createWindow(0, classText, classText, WS_POPUP, 0, 0, 0, 0, null, null, null, null);
      } finally {
        classText.release();
      }
    },
    destroy(hwnd) {
      user32.destroyWindow(hwnd);
    },
    read: hwnd => readQueue({
      hwnd,
      message: CALLBACK_MESSAGE
    })
  };
  return owner;
}
