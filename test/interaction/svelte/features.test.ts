import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { act, exists, read } from "#test/interaction/uia.ts";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { interactionQueries, TIMEOUT_MILLISECONDS } from "#test/interaction/svelte/session.ts";

// The rest of the interaction example's Svelte features: snippets, directives and lifecycle.


describe("interaction features", { skip: !IS_WINDOWS_APP_SDK_RESTORED }, () => {
  let example: ExampleProcess;
  const { stats, set, native } = interactionQueries(() => example);

  before(async () => {
    example = ExampleProcess.start({ entry: "examples/interaction/main.ts" });
    await stats();
  }, { timeout: TIMEOUT_MILLISECONDS });

  after(() => {
    example.kill();
  });

  test("snippets, $state, $derived and $effect update the controls", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    assert.equal(
      read({
        pid,
        id: "snippet"
      }).name, "snippet direct"
    );
    assert.equal(
      read({
        pid,
        id: "card-header"
      }).name, "header card"
    );
    assert.equal(
      read({
        pid,
        id: "card-body"
      }).name, "body"
    );
    await set({
      name: "rounds",
      value: 3
    });
    assert.equal(
      read({
        pid,
        id: "derived"
      }).name, "derived 6"
    );
    assert.match(String((await stats())["log"]), /effect:rounds=3/u);
  });

  test("class:, style: and class arrays, use:, {@attach}, <svelte:element> and <svelte:boundary>", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    let report = await stats();
    assert.equal(native(report)["styledOpacity"], 1);
    assert.equal(native(report)["arrayOpacity"], 1);
    assert.match(String(report["log"]), /action:styled/u, "the action ran");
    assert.match(String(report["handles"]), /styled/u, "the attachment ran");

    report = await set({
      name: "isHot",
      value: true
    });
    assert.equal(native(report)["styledOpacity"], 0.25, "class: and style: reach the control");
    assert.equal(native(report)["arrayOpacity"], 0.25, "a class array reaches the control");
    report = await set({
      name: "isHot",
      value: false
    });
    assert.equal(native(report)["styledOpacity"], 1);
    assert.equal(native(report)["arrayOpacity"], 1);

    assert.equal(native(report)["dynamic"], "TextBlock");
    report = await set({
      name: "tag",
      value: "button"
    });
    assert.equal(native(report)["dynamic"], "Button", "the element's tag changes");
    assert.equal(
      exists({
        pid,
        id: "boundary"
      }), false
    );
    await set({
      name: "isBombArmed",
      value: true
    });
    assert.equal(
      read({
        pid,
        id: "boundary"
      }).name, "failed boom"
    );
    await set({
      name: "isBombArmed",
      value: false
    });
    act({
      pid,
      id: "boundary-reset",
      action: "invoke"
    });
    await set({
      name: "isBombArmed",
      value: false
    });
    assert.equal(
      exists({
        pid,
        id: "boundary"
      }), false, "the boundary recovers when reset"
    );
  });

  test("context, onMount cleanup and unmount release the controls", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    assert.equal(
      read({
        pid,
        id: "lifecycle"
      }).name, "context dark"
    );
    let report = await stats();
    assert.match(String(report["log"]), /lifecycle:mounted/u);
    assert.match(String(report["handles"]), /lifecycle/u);

    report = await set({
      name: "isLifecycleShown",
      value: false
    });
    const log = String(report["log"]);
    for (const line of ["lifecycle:mount-cleanup", "lifecycle:effect-cleanup", "lifecycle:destroyed"]) {
      assert.ok(log.includes(line), `${line} ran`);
    }

    assert.doesNotMatch(String(report["handles"]), /lifecycle/u, "the control was let go");
    assert.equal(
      exists({
        pid,
        id: "lifecycle"
      }), false
    );
  });
});
