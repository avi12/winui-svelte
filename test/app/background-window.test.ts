import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { removeFolder } from "#test/support/remove-folder.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";

// A `startDev` window opened in the background, then opened again by a new
// process, as a dev background that restarts reopens it: neither time is it
// activated (its thread has no active window), made the foreground window or
// put in front of the window the user works in.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 180_000;
const OPEN_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
const OPENS = 2;

const APP_FILES: Record<string, string> = {
  "package.json": "{ \"name\": \"background-window-app\", \"type\": \"module\" }\n",
  "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Background", isBackground: true }
});
`,
  "App.svelte": `<script lang="ts">
  import { TextBlock } from "winui-svelte/components";
  import { onMount } from "svelte";

  onMount(() => console.log("mounted"));
</script>

<TextBlock text="background" />
`
};

const placementSchema = z.object({
  window: z.string(),
  activeInThread: z.string(),
  foreground: z.string(),
  isForegroundTopmost: z.boolean(),
  windowRank: z.number(),
  foregroundRank: z.number()
});

// Where the process's WinUI window stands: its thread's active window, the
// foreground window, and both ranks in the z-order (0 is the top)
function placementOf(pid: number) {
  const script = `
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Placement {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct GuiInfo { public uint size, flags; public IntPtr active, focus, capture, menuOwner, moveSize, caret; public Rect caretRect; }
  public delegate bool EnumProc(IntPtr hwnd, IntPtr param);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GuiInfo info);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
  public static string Of(uint owner) {
    IntPtr window = IntPtr.Zero; IntPtr foreground = GetForegroundWindow();
    int rank = 0, windowRank = -1, foregroundRank = -1;
    EnumWindows((hwnd, param) => {
      if (!IsWindowVisible(hwnd)) { return true; }
      uint pid; GetWindowThreadProcessId(hwnd, out pid);
      var name = new StringBuilder(256); GetClassName(hwnd, name, 256);
      if (pid == owner && windowRank < 0 && name.ToString() == "WinUIDesktopWin32WindowClass") { window = hwnd; windowRank = rank; }
      if (hwnd == foreground) { foregroundRank = rank; }
      rank++;
      return true;
    }, IntPtr.Zero);
    uint ignored; uint thread = GetWindowThreadProcessId(window, out ignored);
    var info = new GuiInfo(); info.size = (uint)Marshal.SizeOf(info);
    GetGUIThreadInfo(thread, ref info);
    bool isTopmost = (GetWindowLongPtr(foreground, -20).ToInt64() & 0x8) != 0;
    return "{\\"window\\":\\"" + window + "\\",\\"activeInThread\\":\\"" + info.active + "\\",\\"foreground\\":\\"" + foreground
      + "\\",\\"isForegroundTopmost\\":" + (isTopmost ? "true" : "false") + ",\\"windowRank\\":" + windowRank + ",\\"foregroundRank\\":" + foregroundRank + "}";
  }
}
'@
[Placement]::Of(${pid})`;
  const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    windowsHide: true
  });
  return placementSchema.parse(JSON.parse(result.stdout.trim()));
}

async function openOnce(root: string) {
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "main.ts")], {
    cwd: root,
    env: backgroundEnvironment(),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => {
      output += String(chunk);
    });
  }

  try {
    const deadline = Date.now() + OPEN_TIMEOUT_MILLISECONDS;
    while (!output.includes("mounted") && child.exitCode === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
    }

    assert.match(output, /mounted/u, output.slice(-2000));
    const placement = placementOf(child.pid ?? 0);
    assert.notEqual(placement.window, "0", "the window is open");
    assert.equal(placement.activeInThread, "0", "nothing activated the window");
    assert.notEqual(placement.foreground, placement.window, "the window took the foreground");
    const isRanked = placement.foregroundRank >= 0 && !placement.isForegroundTopmost;
    if (isRanked) {
      assert.ok(placement.windowRank > placement.foregroundRank, "the window opened in front of the foreground window");
    }
  } finally {
    // The window's process only: never anything matched by name
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
  }
}

test("a background dev window, opened and opened again, is never activated or put in front", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const root = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "background-window-"));
  for (const [file, text] of Object.entries(APP_FILES)) {
    writeFileSync(path.join(root, file), text);
  }

  const installed = path.join(root, "node_modules", "winui-svelte");
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(PACKAGE_ROOT, installed, "junction");
  try {
    for (let i = 0; i < OPENS; i++) {
      await openOnce(root);
    }
  } finally {
    // The link first, so removing the app can never follow it into the repository
    unlinkSync(installed);
    await removeFolder(root);
  }
});
