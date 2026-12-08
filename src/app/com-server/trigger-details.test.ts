import { serveBackgroundTask } from "./background-task.ts";
import { shellPipeName } from "./link.ts";
import { TriggerDetailKind, triggerDetailsOf } from "./trigger-details.ts";
import { currentUserSid } from "#src/app/instance/instance-pipe.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import net from "node:net";
import { test } from "node:test";

test("a run without details has none", () => {
  assert.equal(triggerDetailsOf(undefined), undefined);
});

test("a toast button's argument and inputs are read", () => {
  const details = {
    kind: TriggerDetailKind.TOAST_ACTION,
    argument: "reply",
    userInput: {
      text: "a\tb"
    }
  };
  assert.deepEqual(triggerDetailsOf(JSON.stringify(details)), details);
});

test("details of an unknown shape are refused", () => {
  assert.throws(() => triggerDetailsOf(JSON.stringify({ kind: TriggerDetailKind.PUSH_NOTIFICATION })));
});

test("serving a task again swaps run on the same pipe, with the details", { skip: process.platform !== "win32" }, async () => {
  const classId = randomUUID();
  const seen: string[] = [];
  const first = serveBackgroundTask({
    classId,
    run() {
      seen.push("old");
    }
  });
  const second = serveBackgroundTask({
    classId,
    run(name, details) {
      seen.push(`${name} ${details?.kind}`);
    }
  });
  const pipeName = shellPipeName({
    classId,
    sid: currentUserSid()
  });
  const socket = net.connect(pipeName);
  const details = {
    kind: TriggerDetailKind.PUSH_NOTIFICATION,
    content: "x"
  };
  socket.write(`task\tsync\t${JSON.stringify(details)}\n`);
  await once(socket.resume(), "close");
  assert.deepEqual(seen, [`sync ${TriggerDetailKind.PUSH_NOTIFICATION}`]);
  first.close();
  second.close();
});
