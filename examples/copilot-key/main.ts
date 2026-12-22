import { COPILOT_KEY_MESSAGE, CopilotKeyTrigger } from "#src/app/copilot-key/copilot-key.js";
import { readLines, readSettings, writeEntry } from "./spike-log.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { initWindowsAppSdk } from "winui-svelte/bootstrap";
import { bindDll } from "winui-svelte/win32";
import { z } from "zod";

// The spike's host: it starts the window, and in a rehearsal (the test) it
// stands in for Windows. A message sent from here comes from another thread
// than the window's, as one from the shell would.

const POLL_MILLISECONDS = 100;
const readySchema = z.object({ hwnd: z.string() });
const { isRehearsal, logFile } = readSettings();
// Windows starts the app, so a test cannot hand it the variable that keeps windows off screen
if (isRehearsal) {
  Object.assign(process.env, backgroundEnvironment());
}

initWindowsAppSdk();
const worker = new Worker(path.join(import.meta.dirname, "window.js"));

function rehearse(hwnd: bigint) {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      post: ["PostMessageW", ["pointer", "u32", "pointer", "pointer"], "i32"],
      send: ["SendMessageW", ["pointer", "u32", "pointer", "pointer"], "pointer"]
    }
  });
  user32.post(hwnd, COPILOT_KEY_MESSAGE, BigInt(CopilotKeyTrigger.TAP), null);
  user32.send(hwnd, COPILOT_KEY_MESSAGE, BigInt(CopilotKeyTrigger.HOLD_START), null);
  user32.send(hwnd, COPILOT_KEY_MESSAGE, BigInt(CopilotKeyTrigger.HOLD_STOP), null);
  // A posted message waits its turn, so the window closes once every one is in the log
  const allTriggers = Object.keys(CopilotKeyTrigger).length;
  const timer = setInterval(() => {
    const isHeard = readLines(logFile).filter(line => line.entry.kind === "key").length === allTriggers;
    if (isHeard) {
      clearInterval(timer);
      worker.postMessage("close");
    }
  }, POLL_MILLISECONDS);
}

if (isRehearsal) {
  worker.on("message", message => {
    const { hwnd } = readySchema.parse(message);
    rehearse(BigInt(hwnd));
  });
}

worker.on("error", error => {
  writeEntry({
    logFile,
    entry: {
      kind: "note",
      text: `the window failed: ${error.stack ?? String(error)}`
    }
  });
});
worker.on("exit", code => process.exit(code));
