import { CALLBACK_MESSAGE, createMessageMailbox } from "./events/message-mailbox.ts";
import type { MailboxMessage } from "./events/message-mailbox.ts";
import { canRunMachineCode } from "#src/native-code/executable.js";
import { createPointerShare } from "./events/pointer-share.ts";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import { bindDll, DWORD_BYTES, WIDE_CHAR_BYTES, wideMemory, withMemory } from "#src/win32/win32-calls.js";
import { allowForeground, bringWindowToFront } from "#src/win32/win32-foreground.js";
import { createIconFileCalls } from "#src/win32/win32-icons.js";
import { decodeKeyState, PointerButtonKey } from "#src/win32/win32-key-state.js";
import { NotifyOperation } from "#src/tray/native-types.js";
import type { BalloonWriter, NotifyData, TrayIdentity, TrayMessage, TrayNative } from "#src/tray/native-types.js";
import { OFFSET_SIZE, packPoint, POINT_BYTES } from "#src/tray/events/native.js";

export { BalloonIcon, NotifyOperation, TrayNotification } from "#src/tray/native-types.js";
export type { Balloon, BalloonWriter, ButtonSample, NotifyData, PointerSample, ScreenRect, TrayIdentity, TrayMessage, TrayNative, TrayWorkArea } from "#src/tray/native-types.js";
export { createCursorReader, createWorkAreaReader } from "#src/tray/events/native.js";

const NOTIFY_ICON_DATA_SIZE = 976;

const ICON_IDENTIFIER_SIZE = 40;

const RECT_SIZE = 16;

const TOOLTIP_CHARS = 128;

const ICON_IDENTIFIER_ALIGNMENT = 8;

const OFFSET_OWNER = 8;

const OFFSET_ID = 16;

export const OFFSET_FLAGS = 20;

const OFFSET_IDENTIFIER_GUID = 20;

const OFFSET_CALLBACK = 24;

const OFFSET_ICON = 32;

const OFFSET_TOOLTIP = 40;

const OFFSET_VERSION = 816;

const OFFSET_GUID = 952;

const GUID_FIRST_FIELD_END = 4;

const GUID_SECOND_FIELD_END = 6;

const GUID_THIRD_FIELD_END = 8;

const GUID_LITTLE_ENDIAN_FIELDS = [
  [0, GUID_FIRST_FIELD_END],
  [GUID_FIRST_FIELD_END, GUID_SECOND_FIELD_END],
  [GUID_SECOND_FIELD_END, GUID_THIRD_FIELD_END]
] as const;

const RECT_RIGHT_OFFSET = 8;

const RECT_BOTTOM_OFFSET = 12;

const FLAG_MESSAGE = 0x1;

const FLAG_ICON = 0x2;

const FLAG_TIP = 0x4;

const FLAG_GUID = 0x20;

const FLAG_SHOW_TIP = 0x80;

const NOTIFY_VERSION_4 = 4;

const PEEK_REMOVE = 1;

const MESSAGE_SIZE = 48;

const MESSAGE_ALIGNMENT = 8;

const MESSAGE_OFFSET_WPARAM = 16;

const MESSAGE_OFFSET_LPARAM = 24;

const LOW_WORD_MASK = 0xFFFFn;

const SIGNED_WORD_LIMIT = 0x8000;

const WORD_RANGE = 0x10000;

const WORD_BITS = 16n;

const WS_POPUP = 0x80000000;

const GA_ROOT = 2;

const CLASS_NAME_CHARS = 128;

// One share per process: GetAsyncKeyState's "pressed since the last call" flag is process-wide.
const pointerShare = createPointerShare();

const TRAY_WINDOW_CLASSES: ReadonlySet<string> = new Set([
  "Shell_TrayWnd",
  "Shell_SecondaryTrayWnd",
  "NotifyIconOverflowWindow",
  "TopLevelWindowForOverflowXamlIsland"
]);

/** Writes a fixed-size UTF-16 field, cut to leave room for the terminator. */
export function writeWide({ memory, offset, text, chars }: {
  memory: DynComRawMemory;
  offset: number;
  text: string;
  chars: number;
}) {
  const cut = text.slice(0, chars - 1);
  memory.writeBytes(offset, Buffer.from(`${cut}\0`, "utf16le"));
}

// A GUID string as the 16 bytes Windows keeps: the first three fields little endian.
function guidBytes(guid: string) {
  const bytes = Buffer.from(guid.replaceAll("-", ""), "hex");
  for (const [start, end] of GUID_LITTLE_ENDIAN_FIELDS) {
    bytes.subarray(start, end).reverse();
  }

  return bytes;
}

// NOTIFYICONDATAW (the version 4 layout) for one call.
function writeNotifyData({ memory, operation, data, writeBalloon }: {
  memory: DynComRawMemory;
  operation: NotifyOperation;
  data: NotifyData;
  writeBalloon: BalloonWriter | undefined;
}) {
  const { identity, balloon } = data;
  const guidFlag = identity.guid === null ? 0 : FLAG_GUID;
  memory.writeU32(OFFSET_SIZE, NOTIFY_ICON_DATA_SIZE);
  memory.writeU64(OFFSET_OWNER, identity.owner);
  memory.writeU32(OFFSET_ID, identity.id);
  memory.writeU32(OFFSET_FLAGS, FLAG_MESSAGE | FLAG_ICON | FLAG_TIP | FLAG_SHOW_TIP | guidFlag);
  memory.writeU32(OFFSET_CALLBACK, CALLBACK_MESSAGE);
  memory.writeU64(OFFSET_ICON, data.icon);
  writeWide({
    memory,
    offset: OFFSET_TOOLTIP,
    text: data.tooltip,
    chars: TOOLTIP_CHARS
  });
  const isVersionCall = operation === NotifyOperation.setVersion;
  if (isVersionCall) {
    memory.writeU32(OFFSET_VERSION, NOTIFY_VERSION_4);
  }

  const { guid } = identity;
  const hasGuid = guid !== null;
  if (hasGuid) {
    memory.writeBytes(OFFSET_GUID, guidBytes(guid));
  }

  const hasBalloon = balloon !== null;
  if (hasBalloon) {
    writeBalloon?.({
      memory,
      balloon
    });
  }
}

/**
 * The real Win32 calls for the tray. They are bound when this is called, never
 * when the module loads.
 */
export function createTrayNative({ writeBalloon }: { writeBalloon?: BalloonWriter | undefined } = {}) {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      createWindow: [
        "CreateWindowExW",
        ["u32", "pointer", "pointer", "u32", "i32", "i32", "i32", "i32", "pointer", "pointer", "pointer", "pointer"],
        "pointer"
      ],
      destroyWindow: ["DestroyWindow", ["pointer"], "i32"],
      cursorPosition: ["GetCursorPos", ["pointer"], "i32"],
      keyState: ["GetAsyncKeyState", ["i32"], "i32"],
      windowFromPoint: ["WindowFromPoint", ["i64"], "pointer"],
      ancestor: ["GetAncestor", ["pointer", "u32"], "pointer"],
      className: ["GetClassNameW", ["pointer", "pointer", "i32"], "i32"],
      peekMessage: ["PeekMessageW", ["pointer", "pointer", "u32", "u32", "u32"], "i32"]
    }
  });
  const shell32 = bindDll({
    dll: "shell32.dll",
    functions: {
      notify: ["Shell_NotifyIconW", ["u32", "pointer"], "i32"],
      iconRect: ["Shell_NotifyIconGetRect", ["pointer", "pointer"], "i32"]
    }
  });
  const icons = createIconFileCalls();
  const pointBuffer = DynComRawMemory.allocate(POINT_BYTES, DWORD_BYTES);
  const classBuffer = DynComRawMemory.allocate(CLASS_NAME_CHARS * WIDE_CHAR_BYTES, WIDE_CHAR_BYTES);

  function readKey(virtualKey: number) {
    return decodeKeyState(user32.keyState(virtualKey));
  }

  function isTrayWindowAt({ x, y }: {
    x: number;
    y: number;
  }) {
    const packed = packPoint({
      x,
      y
    });
    const root = user32.ancestor(user32.windowFromPoint(packed), GA_ROOT);
    user32.className(root, classBuffer, CLASS_NAME_CHARS);
    const name = classBuffer.readBytes(0, CLASS_NAME_CHARS * WIDE_CHAR_BYTES).toString("utf16le").split("\0")[0] ?? "";
    return TRAY_WINDOW_CLASSES.has(name);
  }

  function readIconRect(identity: TrayIdentity) {
    return withMemory({
      size: ICON_IDENTIFIER_SIZE,
      alignment: ICON_IDENTIFIER_ALIGNMENT,
      use(identifier) {
        identifier.writeU32(OFFSET_SIZE, ICON_IDENTIFIER_SIZE);
        identifier.writeU64(OFFSET_OWNER, identity.owner);
        identifier.writeU32(OFFSET_ID, identity.id);

        const { guid } = identity;
        const hasGuid = guid !== null;
        if (hasGuid) {
          identifier.writeBytes(OFFSET_IDENTIFIER_GUID, guidBytes(guid));
        }

        return withMemory({
          size: RECT_SIZE,
          alignment: DWORD_BYTES,
          use(rect) {
            const isFound = shell32.iconRect(identifier, rect) === 0;
            const bounds = {
              left: rect.readI32(0),
              top: rect.readI32(DWORD_BYTES),
              right: rect.readI32(RECT_RIGHT_OFFSET),
              bottom: rect.readI32(RECT_BOTTOM_OFFSET)
            };
            const isEmpty = bounds.right <= bounds.left;
            const isUsable = isFound && !isEmpty;
            return isUsable ? bounds : null;
          }
        });
      }
    });
  }

  function readRawPointer() {
    user32.cursorPosition(pointBuffer);
    const point = {
      x: pointBuffer.readI32(0),
      y: pointBuffer.readI32(DWORD_BYTES)
    };
    return {
      ...point,
      left: readKey(PointerButtonKey.left),
      right: readKey(PointerButtonKey.right),
      middle: readKey(PointerButtonKey.middle),
      isOnTray: isTrayWindowAt(point)
    };
  }

  const messageBuffer = DynComRawMemory.allocate(MESSAGE_SIZE, MESSAGE_ALIGNMENT);

  function signedWord(value: bigint) {
    const word = Number(value & LOW_WORD_MASK);
    return word >= SIGNED_WORD_LIMIT ? word - WORD_RANGE : word;
  }

  const mailboxes = new Map<bigint, ReturnType<typeof createMessageMailbox>>();

  function messageOf({ wparam, code }: MailboxMessage) {
    return {
      notification: code,
      x: signedWord(wparam),
      y: signedWord(wparam >> WORD_BITS)
    };
  }

  function readMessages(owner: bigint) {
    const messages: TrayMessage[] = [];
    while (user32.peekMessage(messageBuffer, owner, CALLBACK_MESSAGE, CALLBACK_MESSAGE, PEEK_REMOVE) !== 0) {
      messages.push(
        messageOf({
          wparam: messageBuffer.readU64(MESSAGE_OFFSET_WPARAM),
          code: Number(messageBuffer.readU64(MESSAGE_OFFSET_LPARAM) & LOW_WORD_MASK)
        })
      );
    }

    const sent = mailboxes.get(owner)?.read() ?? [];
    messages.push(...sent.map(messageOf));
    return messages;
  }

  const sharedPointer = pointerShare.join(readRawPointer);
  const native: TrayNative = {
    createOwnerWindow() {
      const classText = wideMemory("STATIC");
      try {
        const hwnd = user32.createWindow(0, classText, classText, WS_POPUP, 0, 0, 0, 0, null, null, null, null);
        if (canRunMachineCode()) {
          mailboxes.set(hwnd, createMessageMailbox(hwnd));
        }

        return hwnd;
      } finally {
        classText.release();
      }
    },
    destroyWindow(hwnd) {
      user32.destroyWindow(hwnd);
      mailboxes.get(hwnd)?.release();
      mailboxes.delete(hwnd);
    },
    loadIcon: icons.loadIconFile,
    destroyIcon: icons.destroyIcon,
    iconSize: icons.smallIconSize,
    notify({ operation, data }) {
      return withMemory({
        size: NOTIFY_ICON_DATA_SIZE,
        alignment: ICON_IDENTIFIER_ALIGNMENT,
        use(memory) {
          writeNotifyData({
            memory,
            operation,
            data,
            writeBalloon
          });
          return shell32.notify(operation, memory) !== 0;
        }
      });
    },
    iconRect: readIconRect,
    readPointer: sharedPointer.read,
    readMessages,
    isReceivingMessages: canRunMachineCode(),
    stopReadingPointer: sharedPointer.stop,
    focusWindow: bringWindowToFront,
    allowForeground
  };
  return native;
}
