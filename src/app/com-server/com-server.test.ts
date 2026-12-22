import { ExplorerCommandState } from "./shell-handlers/explorer-command.ts";
import { shellPipeName } from "./link.ts";
import { CLIENT, dist, POLL_MILLISECONDS, run, throwawayPackage } from "./test-support/throwaway-package.ts";
import { currentUserSid } from "#src/app/instance/instance-pipe.js";
import { BackgroundTrigger } from "./background-task.ts";
import { ExtensionKind } from "#src/vite/msix/options.js";
import { registerAppIdentity } from "#src/vite/msix/package.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Registers a throwaway sparse package for the current user (Developer Mode),
// activates its command through COM as Explorer would (no window, no UI) and
// its background task through the debugger's interface, then removes it all.
// Needs `bun run build`, `bun run build:shell-server` and, for the client,
// `cargo build --release --examples` in shell-server/.

const TIMEOUT_MILLISECONDS = 180_000;

// The app: logs what reaches it, and ends when the test writes `stop`.
function appSource({ commandId, taskId }: {
  commandId: string;
  taskId: string;
}) {
  return `
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { serveExplorerCommand, ExplorerCommandState } from ${dist("shell-handlers/explorer-command.js")};
import {
  serveBackgroundTask,
  registerBackgroundTask,
  BackgroundCondition,
  BackgroundTrigger
} from ${dist("background-task.js")};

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
function registerEveryKind() {
  const task = { classId: "${taskId}", name: "throwaway-kind" };
  for (const trigger of Object.values(BackgroundTrigger)) {
    registerBackgroundTask({ ...task, trigger }).unregister();
    log("accepted " + trigger);
  }
  registerBackgroundTask({ ...task, minutes: 30, conditions: Object.values(BackgroundCondition) }).unregister();
  log("accepted conditions");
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
      registerEveryKind();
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
  const app = throwawayPackage();
  const { scratch, folder, logged } = app;
  const commandId = randomUUID();
  const taskId = randomUUID();
  const client = async (parameters: string[]) => {
    const { stdout } = await run(CLIENT, [commandId, ...parameters], { windowsHide: true });
    return stdout.trim();
  };
  try {
    await registerAppIdentity({
      ...app.identity,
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
    assert.equal(app.log(), "");

    const target = path.join(scratch, "run-task");
    writeFileSync(target, "");
    await client(["invoke", target]);
    assert.equal(await logged("invoke "), `invoke ${target}`);

    assert.equal(await client(["title"]), "Live title");
    assert.equal(await client(["state"]), String(ExplorerCommandState.DISABLED));

    const registered = await logged("registered ");
    const accepted = app.log().split("\n").filter(line => line.startsWith("accepted "));
    const kinds = [...Object.values(BackgroundTrigger), "conditions"];
    assert.deepEqual(accepted, kinds.map(kind => `accepted ${kind}`));
    await run(CLIENT, [registered.slice("registered ".length), "task"], { windowsHide: true });
    assert.equal(await logged("task "), "task throwaway-task");
  } finally {
    context.diagnostic(app.log());
    assert.equal(await app.remove(), "0");
  }
});
