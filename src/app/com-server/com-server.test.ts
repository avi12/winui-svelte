import { ExplorerCommandState } from "./explorer-command.ts";
import { shellPipeName } from "./link.ts";
import { currentUserSid } from "#src/app/instance-pipe.js";
import { ExtensionKind } from "#src/vite/msix/options.js";
import { registerAppIdentity } from "#src/vite/msix/package.js";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

// Registers a throwaway sparse package for the current user (Developer Mode),
// activates its command through COM as Explorer would (no window, no UI) and
// its background task through the debugger's interface, then removes it all.
// Needs `pnpm build`, `pnpm build:shell-server` and, for the client,
// `cargo build --release --examples` in shell-server/.

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const CLIENT = path.join(ROOT, "shell-server", "target", "release", "examples", "client.exe");
const TIMEOUT_MILLISECONDS = 180_000;
const WAIT_MILLISECONDS = 60_000;
const POLL_MILLISECONDS = 100;
// A 1 by 1 transparent PNG.
const LOGO_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==", "base64");

const run = promisify(execFile);

function dist(file: string) {
  return JSON.stringify(pathToFileURL(path.join(ROOT, "dist", "app", "com-server", file)).href);
}

// The app: logs what reaches it, and ends when the test writes `stop`.
function appSource({ commandId, taskId }: {
  commandId: string;
  taskId: string;
}) {
  return `
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { serveExplorerCommand, ExplorerCommandState } from ${dist("explorer-command.js")};
import { serveBackgroundTask, registerBackgroundTask } from ${dist("background-task.js")};

const here = import.meta.dirname;
const log = line => appendFileSync(path.join(here, "log.txt"), line + "\\n");
function register() {
  const registration = registerBackgroundTask({
    classId: "${taskId}",
    name: "throwaway-task",
    minutes: 30,
    isOneShot: true
  });
  log("registered " + registration.id);
}
serveBackgroundTask({
  classId: "${taskId}",
  run: name => log("task " + name)
});
serveExplorerCommand({
  classId: "${commandId}",
  onInvoke: paths => {
    log("invoke " + paths.join("|"));
    if (paths[0].endsWith("run-task")) {
      register();
    }
  },
  title: () => "Live title",
  state: () => ExplorerCommandState.DISABLED
});
log("started " + process.pid);
setInterval(() => {
  if (existsSync(path.join(here, "stop"))) {
    process.exit(0);
  }
}, ${POLL_MILLISECONDS});
`;
}

async function until<T>({ read, what }: {
  read: () => T | undefined;
  what: string;
}) {
  const deadline = Date.now() + WAIT_MILLISECONDS;
  for (;;) {
    const value = read();
    if (value !== undefined) {
      return value;
    }

    assert.ok(Date.now() < deadline, `timed out waiting for ${what}`);
    await delay(POLL_MILLISECONDS);
  }
}

function powershell(command: string) {
  return execFileSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8",
    windowsHide: true
  }).trim();
}

test("a pipe name takes only a class id", () => {
  assert.throws(() => shellPipeName({
    classId: "..\\other",
    sid: currentUserSid()
  }), /not a class id/u);
});

test("Explorer's command and a background task reach the app, starting it when closed", {
  skip: process.platform !== "win32" || !existsSync(CLIENT),
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const scratch = mkdtempSync(path.join(tmpdir(), "winui-svelte-shell-"));
  const folder = path.join(scratch, "app");
  const logFile = path.join(folder, "log.txt");
  const name = `WinuiSvelte.ShellTest.${randomUUID().slice(0, 8)}`;
  const commandId = randomUUID();
  const taskId = randomUUID();
  const logged = (prefix: string) => until({
    read() {
      const text = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
      return text.split("\n").find(line => line.startsWith(prefix));
    },
    what: `"${prefix}" in the app's log`
  });
  const client = async (parameters: string[]) => {
    const { stdout } = await run(CLIENT, [commandId, ...parameters], { windowsHide: true });
    return stdout.trim();
  };
  try {
    const logo = path.join(scratch, "logo.png");
    writeFileSync(logo, LOGO_PNG);
    await registerAppIdentity({
      appDirectory: folder,
      logo,
      identity: {
        name,
        publisher: "CN=WinuiSvelteThrowaway",
        version: "1.0.0.0"
      },
      displayName: "winui-svelte shell test",
      publisherDisplayName: "winui-svelte",
      executableName: "shell-test.exe",
      parameters: "main.mjs",
      extensions: [
        {
          kind: ExtensionKind.EXPLORER_COMMAND,
          id: commandId,
          title: "Closed title"
        },
        {
          kind: ExtensionKind.BACKGROUND_TASK,
          id: taskId
        }
      ]
    });
    const source = appSource({
      commandId,
      taskId
    });
    writeFileSync(path.join(folder, "main.mjs"), source);

    // Closed: the configured title, and nothing is started for it
    assert.equal(await client(["title"]), "Closed title");
    assert.ok(!existsSync(logFile));

    const target = path.join(scratch, "run-task");
    writeFileSync(target, "");
    await client(["invoke", target]);
    assert.equal(await logged("invoke "), `invoke ${target}`);

    assert.equal(await client(["title"]), "Live title");
    assert.equal(await client(["state"]), String(ExplorerCommandState.DISABLED));

    const registered = await logged("registered ");
    await run(CLIENT, [registered.slice("registered ".length), "task"], { windowsHide: true });
    assert.equal(await logged("task "), "task throwaway-task");
  } finally {
    if (existsSync(folder)) {
      writeFileSync(path.join(folder, "stop"), "");
    }

    context.diagnostic(existsSync(logFile) ? readFileSync(logFile, "utf8") : "no log");
    const left = powershell(`Get-AppxPackage -Name '${name}' | Remove-AppxPackage; @(Get-AppxPackage -Name '${name}').Count`);
    context.diagnostic(`packages left after removal: ${left}`);
    assert.equal(left, "0");
    // The server leaves a few seconds after its last use, and the app after `stop`
    await rm(scratch, {
      recursive: true,
      force: true,
      maxRetries: 50,
      retryDelay: 400
    });
  }
});
