import type { ThumbnailToolbarBackend } from "./toolbar.ts";
import { DynWinRtValue } from "@microsoft/dynwinrt";
import { DynCom, DynComMethodSig, DynComUnsafe } from "@microsoft/dynwinrt/com/unsafe";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import {
  canRunMachineCode,
  hex,
  immediate32,
  immediate64,
  loadMachineCode,
  procedureAddress
} from "#src/native-code/executable.js";
import { bindDll, POINTER_BYTES, wideMemory } from "#src/win32/win32-calls.js";
import { createIconFileCalls } from "#src/win32/win32-icons.js";
import { addMessageHook } from "#src/window/host/message-hooks.js";
import { CLSID_TASKBAR_LIST, HR_INIT_SLOT, IID_TASKBAR_LIST_3 } from "#src/window/taskbar/taskbar-native.js";

// A thumbnail button's click is a WM_COMMAND the shell sends to the window, which no message hook sees. A
// comctl32 subclass of a few bytes of machine code posts it back to the window's own queue, where the
// pump's hooks hear it: nothing is polled, and the window's own procedure gets every other message.

const ADD_BUTTONS_SLOT = 15;
const UPDATE_BUTTONS_SLOT = 16;
const BUTTON_BYTES = 552;
const OFFSET_MASK = 0;
const OFFSET_ID = 4;
const OFFSET_ICON = 16;
const OFFSET_TIP = 24;
const OFFSET_FLAGS = 544;
const THB_ICON = 2;
const THB_TOOLTIP = 4;
const THB_FLAGS = 8;
const NO_ICON = 0n;
const THBN_CLICKED = 0x1800n;
const HIGH_WORD_SHIFT = 16n;
const WORD_MASK = 0xFFFFn;
const CREATED_MESSAGE_NAME = "TaskbarButtonCreated";
const REPOSTED_MESSAGE_NAME = "winui-svelte.thumbnail-toolbar";
const COMCTL32 = "comctl32.dll";

// x64, as a SUBCLASSPROC: hwnd, message, wParam and lParam arrive in rcx, edx, r8 and r9, the registers
// PostMessageW and DefSubclassProc take them in, so both are tail calls:
// `if (message == WM_COMMAND && HIWORD(wParam) == THBN_CLICKED || message == created)
//    return PostMessageW(hwnd, reposted, wParam, lParam); return DefSubclassProc(...)`.
function machineCode({ created, reposted, post, next }: {
  readonly created: number;
  readonly reposted: number;
  readonly post: bigint;
  readonly next: bigint;
}) {
  return Buffer.concat([
    hex("81fa11010000" + "750f" + "4c89c0" + "48c1e810" + "663d0018" + "740a" + "eb19" + "81fa"),
    immediate32(created),
    hex("7511" + "ba"),
    immediate32(reposted),
    hex("48b8"),
    immediate64(post),
    hex("ffe0" + "48b8"),
    immediate64(next),
    hex("ffe0")
  ]);
}

function taskbarCalls() {
  function pointer() {
    return DynComUnsafe.unclassifiedPointerType();
  }

  function buttonsSignature() {
    return new DynComMethodSig().addIn(pointer()).addIn(DynCom.u32Type()).addIn(pointer());
  }

  const methods = DynComUnsafe.registerIUnknownInterface("ITaskbarList3ThumbBar", IID_TASKBAR_LIST_3)
    .addMethodAt(HR_INIT_SLOT, "HrInit", new DynComMethodSig())
    .addMethodAt(ADD_BUTTONS_SLOT, "ThumbBarAddButtons", buttonsSignature())
    .addMethodAt(UPDATE_BUTTONS_SLOT, "ThumbBarUpdateButtons", buttonsSignature());
  const list = DynComUnsafe.coCreateInstance(CLSID_TASKBAR_LIST, IID_TASKBAR_LIST_3);
  methods.method(HR_INIT_SLOT).invoke(list, []);
  return {
    methods,
    list
  };
}

/**
 * The real shell and window calls behind a thumbnail toolbar. Nothing is bound when the module loads.
 *
 * @returns A backend for `ThumbnailToolbar`.
 * @throws {Error} On a processor other than x64, where the window procedure's machine code cannot run.
 */
export function createThumbnailToolbarNative() {
  if (!canRunMachineCode()) {
    throw new Error("thumbnail toolbar buttons need an x64 process: their clicks cannot be received otherwise");
  }

  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      register: ["RegisterWindowMessageW", ["pointer"], "u32"],
      post: ["PostMessageW", ["pointer", "u32", "i64", "i64"], "i32"]
    }
  });
  const comctl32 = bindDll({
    dll: COMCTL32,
    functions: {
      subclass: ["SetWindowSubclass", ["pointer", "pointer", "i64", "i64"], "i32"],
      unsubclass: ["RemoveWindowSubclass", ["pointer", "pointer", "i64"], "i32"]
    }
  });
  const icons = createIconFileCalls();
  let shell: {
    methods: ReturnType<typeof taskbarCalls>["methods"];
    list: DynWinRtValue;
  } | null = null;

  function registeredMessage(name: string) {
    const text = wideMemory(name);
    try {
      return user32.register(text);
    } finally {
      text.release();
    }
  }

  const backend: ThumbnailToolbarBackend = {
    listen({ hwnd, onClick, onTaskbarButtonCreated }) {
      const reposted = registeredMessage(REPOSTED_MESSAGE_NAME);
      const procedure = loadMachineCode(
        machineCode({
          created: registeredMessage(CREATED_MESSAGE_NAME),
          reposted,
          post: procedureAddress({
            dll: "user32.dll",
            name: "PostMessageW"
          }),
          next: procedureAddress({
            dll: COMCTL32,
            name: "DefSubclassProc"
          })
        })
      );
      const isSubclassed = comctl32.subclass(hwnd, procedure.address, procedure.address, 0n) !== 0;
      if (!isSubclassed) {
        procedure.release();
        throw new Error("the window could not be subclassed: pass a window that the calling thread made");
      }

      const unhook = addMessageHook(message => {
        const isOurs = message.id === reposted && message.hwnd === hwnd;
        if (!isOurs) {
          return false;
        }

        const isClick = message.wParam >> HIGH_WORD_SHIFT === THBN_CLICKED;
        if (isClick) {
          onClick(Number(message.wParam & WORD_MASK));
        } else {
          onTaskbarButtonCreated();
        }

        return true;
      });
      return () => {
        unhook();
        comctl32.unsubclass(hwnd, procedure.address, procedure.address);
        procedure.release();
      };
    },
    apply({ hwnd, buttons, isAdded }) {
      shell ??= taskbarCalls();
      const memory = DynComRawMemory.allocate(BUTTON_BYTES * buttons.length, POINTER_BYTES);
      const handles: bigint[] = [];
      try {
        memory.writeBytes(0, Buffer.alloc(BUTTON_BYTES * buttons.length));
        for (const [iButton, { icon, title, flags }] of buttons.entries()) {
          const start = iButton * BUTTON_BYTES;
          const hasIcon = icon !== null;
          const handle = hasIcon
            ? icons.loadIconFile({
              path: icon,
              size: icons.smallIconSize()
            })
            : NO_ICON;
          const isUnreadable = hasIcon && handle === NO_ICON;
          if (isUnreadable) {
            throw new Error(`the thumbnail button icon '${icon}' could not be loaded`);
          }

          handles.push(handle);
          memory.writeU32(start + OFFSET_MASK, (hasIcon ? THB_ICON : 0) | THB_TOOLTIP | THB_FLAGS);
          memory.writeU32(start + OFFSET_ID, iButton);
          memory.writeU64(start + OFFSET_ICON, handle);
          memory.writeBytes(start + OFFSET_TIP, Buffer.from(title, "utf16le"));
          memory.writeU32(start + OFFSET_FLAGS, flags);
        }

        const slot = isAdded ? UPDATE_BUTTONS_SLOT : ADD_BUTTONS_SLOT;
        shell.methods.method(slot).invoke(shell.list, [
          DynComUnsafe.pointer(hwnd),
          DynWinRtValue.u32(buttons.length),
          DynComUnsafe.pointer(memory.pointer().address)
        ]);
      } finally {
        memory.release();
        for (const handle of handles) {
          if (handle !== NO_ICON) {
            icons.destroyIcon(handle);
          }
        }
      }
    }
  };
  return backend;
}
