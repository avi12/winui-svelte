import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { act, exists, names, read } from "#test/interaction/uia.ts";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { interactionQueries, TIMEOUT_MILLISECONDS } from "#test/interaction/svelte/session.ts";

// The interaction example (examples/interaction) in a real WinUI window, off
// screen: each Svelte feature that reaches a control (events, two-way
// bindings, blocks, directives, lifecycle) is driven the way a user or an
// assistive tool does, through UI Automation, and read back from the native
// control and from the component. Skipped where the Windows App SDK was not
// restored.

const LIST_ITEM = /^\w\d$/u;
const GRID_CELL = /^\w@\d$/u;

describe("interaction", { skip: !IS_WINDOWS_APP_SDK_RESTORED }, () => {
  let example: ExampleProcess;
  const { stats, set, native } = interactionQueries(() => example);

  before(async () => {
    example = ExampleProcess.start({ entry: "examples/interaction/main.ts" });
    await stats();
  }, { timeout: TIMEOUT_MILLISECONDS });

  after(() => {
    example.kill();
  });

  test("a click reaches the handler with (sender, args), for a component and a raw element", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    const clicked = act({
      pid,
      id: "click-component",
      action: "invoke"
    });
    assert.equal(clicked.name, "component 1", "the text follows the state");
    const report = await stats();
    assert.equal(report["componentClicks"], 1);
    assert.match(String(report["lastClick"]), /^object:object:/u);

    const raw = act({
      pid,
      name: "raw 0",
      action: "invoke"
    });
    assert.equal(raw.name, "raw 1");
    assert.match(String((await stats())["log"]), /raw:object:object/u);
  });

  test("two-way bind: reaches the component from the control, and the control from the component", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    // ToggleSwitch.isOn
    act({
      pid,
      id: "toggle",
      action: "toggle"
    });
    let report = await stats();
    assert.equal(report["isOn"], true);
    assert.equal(native(report)["toggle"], true);
    await set({
      name: "isOn",
      value: false
    });
    assert.equal(
      read({
        pid,
        id: "toggle"
      }).toggle, "Off"
    );

    // TextBox.text, and the text events it raises
    const before = Number((await stats())["textChanges"]);
    act({
      pid,
      id: "text",
      action: "set-value",
      value: "typed"
    });
    report = await stats();
    assert.equal(report["text"], "typed");
    assert.equal(native(report)["text"], "typed");
    assert.ok(Number(report["textChanges"]) > before, "TextChanged reached the handler");
    await set({
      name: "text",
      value: "from svelte"
    });
    assert.equal(
      read({
        pid,
        id: "text"
      }).value, "from svelte"
    );

    // Slider.value
    act({
      pid,
      id: "slider",
      action: "set-range",
      value: "42"
    });
    assert.equal((await stats())["sliderValue"], 42);
    await set({
      name: "sliderValue",
      value: 7
    });
    assert.equal(
      read({
        pid,
        id: "slider"
      }).range, 7
    );

    // NumberBox.value
    act({
      pid,
      id: "number",
      action: "set-range",
      value: "17"
    });
    assert.equal((await stats())["numberValue"], 17);
    await set({
      name: "numberValue",
      value: 3
    });
    assert.equal(
      read({
        pid,
        id: "number"
      }).range, 3
    );

    // ComboBox selection
    act({
      pid,
      id: "combo",
      action: "select-item",
      item: "two"
    });
    report = await stats();
    assert.equal(report["comboIndex"], 2);
    assert.equal(native(report)["combo"], 2);
    report = await set({
      name: "comboIndex",
      value: 0
    });
    assert.equal(native(report)["combo"], 0);

    // CheckBox.isChecked
    act({
      pid,
      id: "check",
      action: "toggle"
    });
    assert.equal((await stats())["isChecked"], true);
    await set({
      name: "isChecked",
      value: false
    });
    assert.equal(
      read({
        pid,
        id: "check"
      }).toggle, "Off"
    );

    // RadioButtons.selectedIndex
    act({
      pid,
      id: "radio-1",
      action: "select"
    });
    assert.equal((await stats())["radioIndex"], 1);
    await set({
      name: "radioIndex",
      value: 0
    });
    assert.equal(
      read({
        pid,
        id: "radio-0"
      }).selected, true
    );
  });

  test("{#if}, keyed {#each} (in a StackPanel and a Grid), {#await} and {#key} follow the state", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    await set({
      name: "isShown",
      value: false
    });
    assert.equal(
      exists({
        pid,
        id: "if-block"
      }), false
    );
    assert.equal(
      exists({
        pid,
        id: "else-block"
      }), true
    );
    await set({
      name: "isShown",
      value: true
    });
    assert.equal(
      exists({
        pid,
        id: "if-block"
      }), true
    );

    assert.deepEqual(
      names({
        pid,
        pattern: LIST_ITEM
      }), ["a0", "b1", "c2"]
    );
    await set({
      name: "names",
      value: "c,a,d"
    });
    assert.deepEqual(
      names({
        pid,
        pattern: LIST_ITEM
      }), ["c0", "a1", "d2"], "moved, removed and inserted by key"
    );
    assert.deepEqual(
      names({
        pid,
        pattern: GRID_CELL
      }), ["c@0", "a@1", "d@2"]
    );
    await set({
      name: "names",
      value: ""
    });
    assert.deepEqual(
      names({
        pid,
        pattern: LIST_ITEM
      }), []
    );
    await set({
      name: "names",
      value: "x,y"
    });
    assert.deepEqual(
      names({
        pid,
        pattern: GRID_CELL
      }), ["x@0", "y@1"]
    );

    assert.equal(
      read({
        pid,
        id: "await"
      }).name, "pending"
    );
    await example.ask({
      command: {
        cmd: "resolve"
      },
      kind: "stats"
    });
    await stats();
    assert.equal(
      read({
        pid,
        id: "await"
      }).name, "then resolved"
    );
    await example.ask({
      command: {
        cmd: "renew"
      },
      kind: "stats"
    });
    await example.ask({
      command: {
        cmd: "reject"
      },
      kind: "stats"
    });
    await stats();
    assert.equal(
      read({
        pid,
        id: "await"
      }).name, "catch rejected"
    );

    act({
      pid,
      id: "keyed-button",
      action: "invoke"
    });
    act({
      pid,
      id: "keyed-button",
      action: "invoke"
    });
    assert.equal(
      read({
        pid,
        id: "keyed-button"
      }).name, "keyed 2"
    );
    await set({
      name: "counterKey",
      value: 1
    });
    assert.equal(
      read({
        pid,
        id: "keyed-button"
      }).name, "keyed 0", "a new key makes a new component"
    );
  });
});
