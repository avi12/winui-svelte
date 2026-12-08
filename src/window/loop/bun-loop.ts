import { I32 } from "#src/win32/win32-calls.js";
import { uiTimers } from "#src/window/timers/ui-timers.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Bun's thread runs a libuv loop of its own, and bun.exe exports libuv, so the
// loop can be asked when its next timer is due. Only Node-API names a thread's
// loop, and only compiled C is handed the environment Node-API needs, so a
// function of a few lines is compiled by Bun's own compiler (TinyCC).

const LOOP_SOURCE = `typedef int (*get_t)(void*, void**);
unsigned long long currentLoop(void* env, get_t get) {
  void* loop = 0;
  get(env, &loop);
  return (unsigned long long)loop;
}
`;
const FOLDER_PREFIX = "winui-svelte-loop-";
const SOURCE_NAME = "loop.c";
const GET_LOOP_NAME = "napi_get_uv_event_loop\0";
// uv_loop_t on Windows: the completion port is the first field after the public ones (libuv 1.x).
const IOCP_OFFSET = 56;
const UPDATE_TIME = "uv_update_time";
const BACKEND_TIMEOUT = "uv_backend_timeout";
const NO_TIMEOUT = -1;
// A loop with nothing referenced answers "do not wait", so one far timer is held.
const HOLD_MILLISECONDS = 0x7fffffff;

function compiledLoopAddress(ffi: BunFfi) {
  const kernel = ffi.dlopen("kernel32.dll", {
    GetModuleHandleW: {
      args: ["ptr"],
      returns: "ptr"
    },
    GetProcAddress: {
      args: ["ptr", "ptr"],
      returns: "ptr"
    }
  });
  const folder = mkdtempSync(path.join(tmpdir(), FOLDER_PREFIX));
  try {
    const source = path.join(folder, SOURCE_NAME);
    writeFileSync(source, LOOP_SOURCE);
    const compiled = ffi.cc({
      source,
      symbols: {
        currentLoop: {
          args: ["napi_env", "ptr"],
          returns: "u64"
        }
      }
    });
    const getLoop = kernel.symbols.GetProcAddress(kernel.symbols.GetModuleHandleW(null), ffi.ptr(Buffer.from(GET_LOOP_NAME)));
    // Bun fills the environment in; the first argument only holds its place.
    const loop = Number(compiled.symbols.currentLoop(null, getLoop));
    compiled.close();
    return loop;
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true
    });
    kernel.close();
  }
}

/**
 * This Bun thread's libuv loop, which is kept alive until `release`; undefined
 * where Bun cannot compile the function that finds it (a temporary folder
 * outside ASCII, a processor without TinyCC).
 */
export function openBunLoop() {
  try {
    const ffi = process.getBuiltinModule("bun:ffi");
    const loop = compiledLoopAddress(ffi);
    const isMissing = loop === 0;
    if (isMissing) {
      return undefined;
    }

    const { symbols } = ffi.dlopen(process.execPath, {
      [UPDATE_TIME]: {
        args: ["ptr"],
        returns: "void"
      },
      [BACKEND_TIMEOUT]: {
        args: ["ptr"],
        returns: I32
      }
    });
    const { libuv } = uiTimers();
    const held = libuv.setTimeout(() => undefined, HOLD_MILLISECONDS);
    return {
      port: ffi.read.u64(loop, IOCP_OFFSET),
      /** Milliseconds until the loop wants a turn; undefined when only I/O will ask for one. */
      dueMilliseconds() {
        // The loop's clock stands still between its turns.
        symbols[UPDATE_TIME](loop);
        const due = Number(symbols[BACKEND_TIMEOUT](loop));
        return due === NO_TIMEOUT ? undefined : due;
      },
      release() {
        libuv.clearTimeout(held);
      }
    };
  } catch {
    return undefined;
  }
}
