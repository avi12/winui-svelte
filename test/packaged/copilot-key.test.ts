import { runSpike } from "#examples/copilot-key/run-spike.ts";
import { Route, SpikeWindow } from "#examples/copilot-key/spike-log.ts";
import type { SpikeEntry } from "#examples/copilot-key/spike-log.ts";
import { Verdict, verdictOf } from "#examples/copilot-key/verdict.ts";
import { CopilotKeyTrigger } from "#src/app/copilot-key/copilot-key.js";
import { IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { isPackagedTestEnabled, PACKAGED_TEST_VARIABLE } from "#test/support/test-package.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The Copilot key spike (examples/copilot-key), rehearsed: another thread
// posts and sends the message to the window that asked for it, and the shell
// opens the key's link. No key is pressed and no setting is read back as
// changed, so this shows that the spike can tell the cases apart, not which
// one Windows is. It registers a package on this machine, so it runs only with
// WINUI_SVELTE_PACKAGED_TEST=1.

const TIMEOUT_MILLISECONDS = 420_000;

function keyEntry({ route, parameter }: {
  route: (typeof Route)[keyof typeof Route];
  parameter: CopilotKeyTrigger;
}) {
  return {
    kind: "key",
    route,
    window: SpikeWindow.HIDDEN,
    parameter,
    isInSendMessage: route === Route.SENT
  } satisfies SpikeEntry;
}

const POSTED = keyEntry({
  route: Route.POSTED,
  parameter: CopilotKeyTrigger.TAP
});
const SENT = keyEntry({
  route: Route.SENT,
  parameter: CopilotKeyTrigger.TAP
});
const LINK: SpikeEntry = {
  kind: "link",
  link: "scheme://key"
};
const CHOSEN: SpikeEntry = {
  kind: "choice",
  isSpike: true,
  appId: "spike"
};

for (const [name, entries, verdict] of [
  ["a posted press", [CHOSEN, POSTED], Verdict.POSTED],
  ["a sent press, with the link as well", [CHOSEN, SENT, LINK], Verdict.SENT],
  ["both", [CHOSEN, POSTED, SENT], Verdict.BOTH],
  ["the link alone", [CHOSEN, LINK], Verdict.LINK],
  ["nothing, chosen", [CHOSEN], Verdict.SILENT],
  ["nothing, not chosen", [], Verdict.NOT_CHOSEN]
] as const) {
  test(`the verdict of ${name}`, () => {
    assert.equal(verdictOf(entries), verdict);
  });
}

test(`the spike tells a posted message, a sent one and a link apart (${PACKAGED_TEST_VARIABLE}=1)`, {
  skip: !isPackagedTestEnabled() || !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const { entries } = await runSpike({ isRehearsal: true });
  const keys = entries.filter(entry => entry.kind === "key").toSorted((first, second) => first.parameter - second.parameter);
  assert.deepEqual(keys, [
    POSTED,
    keyEntry({
      route: Route.SENT,
      parameter: CopilotKeyTrigger.HOLD_START
    }),
    keyEntry({
      route: Route.SENT,
      parameter: CopilotKeyTrigger.HOLD_STOP
    })
  ]);
  const link = entries.find(entry => entry.kind === "link");
  assert.match(link?.link ?? "", /\?trigger=0$/u);
});
