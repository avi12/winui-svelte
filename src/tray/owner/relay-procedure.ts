import { CALLBACK_MESSAGE, TrayShellChange } from "./tray-owner.ts";
import { hex, immediate32, immediate64, loadMachineCode, procedureAddress } from "#src/native-code/executable.js";
import { bindDll, wideMemory } from "#src/win32-calls.js";

// The shell sends the tray's messages, TaskbarCreated and the setting broadcasts to the owner window, and only
// a window procedure sees a sent message. The package has no native callback, so the procedure is a few bytes
// of machine code that posts each to the same window's queue under an id of its own, where a message loop
// hears it: nothing is polled. Any other message goes to DefWindowProcW.

const WINDOW_PROCEDURE_INDEX = -4;
const MESSAGE_FILTER_ALLOW = 1;
const TASKBAR_CREATED_NAME = "TaskbarCreated";
const WM_SETTINGCHANGE = 0x1A;
const WM_DISPLAYCHANGE = 0x7E;
const COMPARE_MESSAGE = "81fa";

/** The names the procedure's posted message ids are registered under. */
export const REPOSTED_NAMES = {
  CALLBACK: "winui-svelte.tray.callback",
  TASKBAR: "winui-svelte.tray.taskbar",
  SETTINGS: "winui-svelte.tray.settings"
} as const;

/** The ids under which the procedure posts what it was sent. */
export type RepostedMessages = Readonly<Record<keyof typeof REPOSTED_NAMES, number>>;

// x64: hwnd, message, wParam and lParam arrive in rcx, edx, r8 and r9, the registers PostMessageW and
// DefWindowProcW take them in, so both are tail calls. Each `74 xx` is a `je` to one of the three
// `mov edx, <posted id>` below the jump to DefWindowProcW.
function machineCode({ taskbarCreated, reposted, post, defaultProcedure }: {
  readonly taskbarCreated: number;
  readonly reposted: RepostedMessages;
  readonly post: bigint;
  readonly defaultProcedure: bigint;
}) {
  return Buffer.concat([
    hex(COMPARE_MESSAGE),
    immediate32(CALLBACK_MESSAGE),
    hex("7424" + COMPARE_MESSAGE),
    immediate32(taskbarCreated),
    hex("7423" + COMPARE_MESSAGE),
    immediate32(WM_SETTINGCHANGE),
    hex("7422" + COMPARE_MESSAGE),
    immediate32(WM_DISPLAYCHANGE),
    hex("741a" + "48b8"),
    immediate64(defaultProcedure),
    hex("ffe0" + "ba"),
    immediate32(reposted.CALLBACK),
    hex("eb0c" + "ba"),
    immediate32(reposted.TASKBAR),
    hex("eb05" + "ba"),
    immediate32(reposted.SETTINGS),
    hex("48b8"),
    immediate64(post),
    hex("ffe0")
  ]);
}

/** A system-wide message id for `name`. */
export function registeredMessage(name: string) {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      register: ["RegisterWindowMessageW", ["pointer"], "u32"]
    }
  });
  const text = wideMemory(name);
  try {
    return user32.register(text);
  } finally {
    text.release();
  }
}

/** What a posted message of an owner window means: `change` is null for a callback; null when not the tray's. */
export function meaningOf({ id, reposted }: {
  readonly id: number;
  readonly reposted: RepostedMessages;
}) {
  const isCallback = id === CALLBACK_MESSAGE || id === reposted.CALLBACK;
  if (isCallback) {
    return { change: null };
  }

  const isTaskbar = id === reposted.TASKBAR;
  if (isTaskbar) {
    return { change: TrayShellChange.TASKBAR_CREATED };
  }

  return id === reposted.SETTINGS ? { change: TrayShellChange.SETTINGS } : null;
}

/** Loads the window procedure; `release` once no window uses it. */
export function createRelayProcedure() {
  const reposted: RepostedMessages = {
    CALLBACK: registeredMessage(REPOSTED_NAMES.CALLBACK),
    TASKBAR: registeredMessage(REPOSTED_NAMES.TASKBAR),
    SETTINGS: registeredMessage(REPOSTED_NAMES.SETTINGS)
  };
  const taskbarCreated = registeredMessage(TASKBAR_CREATED_NAME);
  const code = loadMachineCode(
    machineCode({
      taskbarCreated,
      reposted,
      post: procedureAddress({
        dll: "user32.dll",
        name: "PostMessageW"
      }),
      defaultProcedure: procedureAddress({
        dll: "user32.dll",
        name: "DefWindowProcW"
      })
    })
  );
  return {
    ...code,
    reposted,
    taskbarCreated
  };
}

/** Gives `hwnd` the procedure, and lets an unelevated shell's TaskbarCreated reach an elevated process. */
export function installRelayProcedure({ hwnd, procedure }: {
  readonly hwnd: bigint;
  readonly procedure: ReturnType<typeof createRelayProcedure>;
}) {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      setProcedure: ["SetWindowLongPtrW", ["pointer", "i32", "i64"], "pointer"],
      allowMessage: ["ChangeWindowMessageFilterEx", ["pointer", "u32", "u32", "pointer"], "i32"]
    }
  });
  user32.setProcedure(hwnd, WINDOW_PROCEDURE_INDEX, procedure.address);
  user32.allowMessage(hwnd, procedure.taskbarCreated, MESSAGE_FILTER_ALLOW, null);
}
