import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { backgroundEnvironment } from "#src/window/events/background-mode.js";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// One `startDev` process on a copy of the package, as an app linked to a
// checkout runs: the package is rebuilt with half written files in it, its
// hot swap runtime is broken by a build, and a file is loaded as two modules.
// After each the next save of an app module applies, `element.animate()`
// plays, the window is the same native window and the process the same.

const PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..");
const TIMEOUT_MILLISECONDS = 600_000;
const EDIT_TIMEOUT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
// Longer than the dev server's settle delay: a build that pauses this long
// halfway is still held, by its stamp.
const BUILD_PAUSE_MILLISECONDS = 1500;
const RELATIVE_IMPORT = /(from\s*|import\s*\(?\s*)"(\.\.?\/[^"]+\.js)"/gu;

const APP_FILES: Record<string, string> = {
  "package.json": "{ \"name\": \"recovery-app\", \"type\": \"module\" }\n",
  "main.ts": `import { startDev } from "winui-svelte/dev";

process.exitCode = await startDev({
  root: import.meta.dirname,
  component: "/App.svelte",
  window: { title: "Recovery", isHidden: true, isBackground: true }
});
`,
  "label.ts": "export function label() {\n  return \"ts1\";\n}\n",
  "store.svelte.ts": "export const kept = $state({ token: Math.random() });\n",
  // Installed once, as an app installs it: the package keeps the installed state.
  "install.ts": "import { installAnimations } from \"winui-svelte/web-apis/animations\";\n\nexport const restoreAnimations = installAnimations();\n",
  "App.svelte": `<script lang="ts">
  import { StackPanel, TextBlock } from "winui-svelte/components";
  import "./install.ts";
  import { label } from "./label.ts";
  import { kept } from "./store.svelte.ts";

  const POLL_MILLISECONDS = 200;
  let node: Element | undefined;

  function track(element: Element) {
    node = element;
  }

  function animation() {
    try {
      return node?.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 100 }).playState ?? "none";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  function probe() {
    console.log("probe", JSON.stringify({
      token: kept.token,
      ts: label(),
      animation: animation(),
      pid: process.pid
    }));
  }

  $effect(() => {
    probe();
    const timer = setInterval(probe, POLL_MILLISECONDS);
    return () => clearInterval(timer);
  });
</script>

<StackPanel>
  <TextBlock text="recovery" />
  <TextBlock text="animated" {@attach track} />
</StackPanel>
`
};

// The native windows of a process: their handles, as Windows lists them.
function windowsOf(pid: number) {
  const script = `Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class TopLevel {
  delegate bool Visit(IntPtr hwnd, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr data);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
  public static string Of(uint owner) {
    var found = new List<string>();
    EnumWindows((hwnd, data) => {
      uint pid; GetWindowThreadProcessId(hwnd, out pid);
      var name = new StringBuilder(256); GetClassName(hwnd, name, 256);
      if (pid == owner && name.ToString() == "WinUIDesktopWin32WindowClass") { found.Add(hwnd.ToString()); }
      return true;
    }, IntPtr.Zero);
    return string.Join(",", found);
  }
}
'@
[TopLevel]::Of(${pid})`;
  const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    windowsHide: true
  });
  return result.stdout.trim();
}

// What a build that wrote `#src/` imports first wrote: each relative import
// of a built file named as the source alias.
function aliased({ file, dist }: {
  file: string;
  dist: string;
}) {
  return readFileSync(file, "utf8").replaceAll(RELATIVE_IMPORT, (_whole: string, lead: string, target: string) => {
    const source = path.relative(dist, path.join(path.dirname(file), target)).replaceAll(path.sep, "/");
    return `${lead}"#src/${source}"`;
  });
}

test("a thread rebuilds its module graph in place after a half written build, a broken runtime and a second copy of a module", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  mkdirSync(path.join(PACKAGE_ROOT, ".verify"), { recursive: true });
  const base = mkdtempSync(path.join(PACKAGE_ROOT, ".verify", "recovery-"));
  const root = path.join(base, "app");
  const pkg = path.join(base, "pkg");
  const dist = path.join(pkg, "dist");
  const stamp = path.join(pkg, ".verify", "build-stamp");
  for (const part of ["package.json", "dist", "src"]) {
    cpSync(path.join(PACKAGE_ROOT, part), path.join(pkg, part), { recursive: true });
  }

  mkdirSync(path.dirname(stamp), { recursive: true });
  writeFileSync(stamp, "built");
  for (const [file, text] of Object.entries(APP_FILES)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }

  // Linked, as an app on a checkout has it: the package's files sit outside the app's root.
  const installed = path.join(root, "node_modules", "winui-svelte");
  mkdirSync(path.dirname(installed), { recursive: true });
  symlinkSync(pkg, installed, "junction");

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

  async function shows(expected: RegExp) {
    const deadline = Date.now() + EDIT_TIMEOUT_MILLISECONDS;
    while (!expected.test(output) && child.exitCode === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, POLL_MILLISECONDS));
    }

    if (!expected.test(output)) {
      writeFileSync(path.join(PACKAGE_ROOT, ".verify", `recovery-out-${Date.now()}.txt`), output);
    }

    assert.match(output, expected);
    assert.equal(child.exitCode, null, "the process ended");
  }

  // A build as `bun run build` runs one: its stamp gone while it writes.
  async function build(write: () => Promise<void> | void) {
    rmSync(stamp, { force: true });
    await write();
    writeFileSync(stamp, "built");
  }

  try {
    await shows(/probe .*"ts":"ts1","animation":"(?:running|finished)"/u);
    const token = /"token":([\d.]+)/u.exec(output)?.[1];
    assert.ok(token);
    const pid = child.pid ?? 0;
    const windows = windowsOf(pid);
    assert.notEqual(windows, "");
    // Still playing once the run has settled, before anything changes.
    output = "";
    await shows(/probe .*"animation":"(?:running|finished)"/u);
    let revision = 1;

    async function nextSaveApplies() {
      revision += 1;
      output = "";
      writeFileSync(path.join(root, "label.ts"), `export function label() {\n  return "ts${revision}";\n}\n`);
      await shows(new RegExp(`"ts":"ts${revision}","animation":"(?:running|finished)","pid":${pid}`, "u"));
      const tokens = [...output.matchAll(/"token":([\d.]+)/gu)].map(match => match[1]);
      assert.deepEqual(tokens.filter(seen => seen !== token), [], "the kept state was lost");
      assert.equal(windowsOf(pid), windows, "the native window changed");
    }

    await context.test("the whole package rebuilt, half written partway", async () => {
      const files = globSync("**/*.js", { cwd: dist }).filter(file => !file.startsWith("bindings")).map(file => path.join(dist, file));
      await build(async () => {
        for (const file of files) {
          writeFileSync(
            file,
            aliased({
              file,
              dist
            })
          );
        }

        await new Promise(resolve => setTimeout(resolve, BUILD_PAUSE_MILLISECONDS));
        for (const file of files) {
          writeFileSync(file, `${readFileSync(path.join(PACKAGE_ROOT, path.relative(pkg, file)), "utf8")}\n// rebuilt\n`);
        }
      });
      await shows(/the module graph was rebuilt in place/u);
      await nextSaveApplies();
    });

    await context.test("a build that breaks the hot swap runtime", async () => {
      const runtime = path.join(dist, "vite", "hot-swap", "runtime.js");
      const working = readFileSync(runtime, "utf8");
      output = "";
      await build(() => writeFileSync(runtime, `${working}\nthrow new Error("the runtime broke");\n`));
      await shows(/the runtime broke/u);
      await nextSaveApplies();
      await build(() => writeFileSync(runtime, working));
    });

    await context.test("a module of the package loaded a second time, from its source", async () => {
      output = "";
      const copy = path.join(pkg, "src", "web-apis", "animation", "animations", "context.ts").replaceAll(path.sep, "/");
      writeFileSync(path.join(root, "copy.ts"), `export * from ${JSON.stringify(copy)};\n`);
      writeFileSync(path.join(root, "label.ts"), `import "./copy.ts";\nexport function label() {\n  return "copy";\n}\n`);
      await shows(/loaded as two modules/u);
      await nextSaveApplies();
    });
  } finally {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    // The link first, so removing the app can never follow it into the package.
    unlinkSync(installed);
    rmSync(base, {
      recursive: true,
      force: true,
      maxRetries: 5
    });
  }
});
