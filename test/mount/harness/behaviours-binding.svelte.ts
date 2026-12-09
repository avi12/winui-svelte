import { BORDER_CANVAS_LEFT, BORDER_CORNER_RADIUS, BORDER_GRID_ROW, BORDER_PADDING_ENDS, BORDER_PADDING_SIDES, BORDER_WIDTH, HORIZONTAL_ALIGNMENT_CENTER, OPACITY_CHANGED, OPACITY_FIRST, SLIDER_FROM_STATE, SLIDER_FROM_USER } from "#test/mount/harness/behaviour-constants.ts";
import type { BehaviourKit } from "#test/mount/harness/behaviour-kit.ts";
import * as bindings from "#src/components/generated/bindings.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { onUiError } from "#src/runtime/ui-errors.js";
import assert from "node:assert/strict";
import { flushSync } from "svelte";
import { boundOver, open } from "#test/mount/harness/samples.svelte.ts";

/** Bindables, events and conversions between state and control. */
export function checkBindingBehaviours({ check, connectorFor }: BehaviourKit) {
  check({
    name: "a bindable goes both ways (ToggleSwitch.isOn)",
    action() {
      const toggle = new bindings.ToggleSwitch();
      const state = $state<Record<string, NativeValue>>({ isOn: true });
      const close = open({
        connect: connectorFor("ToggleSwitch"),
        control: toggle,
        props: {},
        bound: boundOver({
          state,
          name: "ToggleSwitch"
        })
      });
      flushSync();
      assert.ok(toggle.isOn, "the state's true did not reach the switch");
      toggle.isOn = false;
      assert.ok(state["isOn"] === false, "the user's flip did not reach the state");
      state["isOn"] = true;
      flushSync();
      assert.ok(toggle.isOn, "the state's change did not reach the switch");
      close();
    }
  });

  check({
    name: "an event prop gets the control as its sender, with the event's arguments (ToggleSwitch.ontoggled)",
    action() {
      const toggle = new bindings.ToggleSwitch();
      const state = $state<Record<string, NativeValue>>({});
      const seen: {
        sender: object;
        args: object;
      }[] = [];
      const close = open({
        connect: connectorFor("ToggleSwitch"),
        control: toggle,
        props: {
          ontoggled(sender: object, args: object) {
            seen.push({
              sender,
              args
            });
          }
        },
        bound: boundOver({
          state,
          name: "ToggleSwitch"
        })
      });
      flushSync();
      toggle.isOn = true;
      assert.equal(seen.length, 1, "the handler was not called");
      assert.equal(seen[0]?.sender, toggle, "the sender is not the control");
      assert.equal(typeof seen[0]?.args, "object", "the handler got no arguments");
      close();
    }
  });

  check({
    name: "a handler that throws is reported with its origin and does not end the process (ToggleSwitch.ontoggled)",
    action() {
      const toggle = new bindings.ToggleSwitch();
      const state = $state<Record<string, NativeValue>>({});
      const reports: string[] = [];
      const original = console.error;
      console.error = () => undefined;
      const stopListening = onUiError(report => reports.push(report.origin));
      const close = open({
        connect: connectorFor("ToggleSwitch"),
        control: toggle,
        props: {
          ontoggled() {
            throw new Error("handler failed");
          }
        },
        bound: boundOver({
          state,
          name: "ToggleSwitch"
        })
      });
      flushSync();
      try {
        toggle.isOn = true;
      } finally {
        console.error = original;
        stopListening();
        close();
      }

      assert.deepEqual(reports, ["event \"ontoggled\""]);
    }
  });

  check({
    name: "a wrong enum member is reported with the prop and the members it takes (TextBox.textWrapping)",
    action() {
      const box = new bindings.TextBox();
      const state = $state<Record<string, NativeValue>>({});
      const messages: string[] = [];
      const original = console.error;
      console.error = () => undefined;
      const stopListening = onUiError(report => messages.push(`${report.origin}: ${String(report.error)}`));
      try {
        const close = open({
          connect: connectorFor("TextBox"),
          control: box,
          props: {
            textWrapping: "wrap"
          },
          bound: boundOver({
            state,
            name: "TextBox"
          })
        });
        flushSync();
        close();
      } finally {
        console.error = original;
        stopListening();
      }

      assert.deepEqual(messages, ["prop \"textWrapping\": RangeError: textWrapping: \"wrap\" is not one of NoWrap, Wrap, WrapWholeWords"]);
    }
  });

  check({
    name: "a bindable number goes both ways (Slider.value)",
    action() {
      const slider = new bindings.Slider();
      const state = $state<Record<string, NativeValue>>({ value: SLIDER_FROM_STATE });
      const close = open({
        connect: connectorFor("Slider"),
        control: slider,
        props: {},
        bound: boundOver({
          state,
          name: "Slider"
        })
      });
      flushSync();
      assert.ok(slider.value === SLIDER_FROM_STATE, "the state's value did not reach the slider");
      slider.value = SLIDER_FROM_USER;
      assert.ok(state["value"] === SLIDER_FROM_USER, "the user's value did not reach the state");
      close();
    }
  });

  check({
    name: "a boolean-or-null bindable is written (CheckBox.isChecked)",
    action() {
      const box = new bindings.CheckBox();
      const state = $state<Record<string, NativeValue>>({ isChecked: true });
      const close = open({
        connect: connectorFor("CheckBox"),
        control: box,
        props: {},
        bound: boundOver({
          state,
          name: "CheckBox"
        })
      });
      flushSync();
      assert.ok(box.isChecked === true, `the state's true did not reach the box (it reads ${String(box.isChecked)})`);
      close();
    }
  });

  check({
    name: "an observed property holds the control's value as soon as it is linked (NavigationView.displayMode, TextBlock.isTextTrimmed)",
    action() {
      const view = new bindings.NavigationView();
      const text = new bindings.TextBlock();
      const viewState = $state<Record<string, NativeValue>>({});
      const textState = $state<Record<string, NativeValue>>({});
      const closeView = open({
        connect: connectorFor("NavigationView"),
        control: view,
        props: {},
        bound: boundOver({
          state: viewState,
          name: "NavigationView"
        })
      });
      const closeText = open({
        connect: connectorFor("TextBlock"),
        control: text,
        props: {},
        bound: boundOver({
          state: textState,
          name: "TextBlock"
        })
      });
      flushSync();
      assert.ok(typeof viewState["displayMode"] === "number", "the display mode did not reach the state");
      assert.ok(viewState["displayMode"] === view.displayMode, "the state is not the control's display mode");
      assert.ok(textState["isTextTrimmed"] === false, "the text block's trimming did not reach the state");
      closeView();
      closeText();
    }
  });

  check({
    name: "a changed prop is written again (Border.opacity)",
    action() {
      const border = new bindings.Border();
      const props = $state<Record<string, NativeValue>>({ opacity: OPACITY_FIRST });
      const close = open({
        connect: connectorFor("Border"),
        control: border,
        props,
        bound: {}
      });
      flushSync();
      assert.ok(border.opacity === OPACITY_FIRST, "the first value was not written");
      props["opacity"] = OPACITY_CHANGED;
      flushSync();
      assert.ok(border.opacity === OPACITY_CHANGED, "the changed value was not written");
      close();
    }
  });

  check({
    name: "an event prop is called (ToggleSwitch.ontoggled)",
    action() {
      const toggle = new bindings.ToggleSwitch();
      let calls = 0;
      function ontoggled() {
        calls++;
      }

      const close = open({
        connect: connectorFor("ToggleSwitch"),
        control: toggle,
        props: {
          ontoggled
        },
        bound: {}
      });
      flushSync();
      toggle.isOn = true;
      assert.ok(calls === 1, `the handler was called ${calls} times, not once`);
      close();
    }
  });

  check({
    name: "conversions build what WinUI takes (Border)",
    action() {
      const border = new bindings.Border();
      const props = {
        padding: [BORDER_PADDING_SIDES, BORDER_PADDING_ENDS],
        cornerRadius: BORDER_CORNER_RADIUS,
        background: "#336699",
        horizontalAlignment: "Center",
        width: BORDER_WIDTH,
        gridRow: BORDER_GRID_ROW,
        attached: [bindings.Canvas, "Left", BORDER_CANVAS_LEFT]
      };
      const close = open({
        connect: connectorFor("Border"),
        control: border,
        props,
        bound: {}
      });
      flushSync();
      const isPaddingOnSides = border.padding.left === BORDER_PADDING_SIDES;
      const isPaddingOnEnds = border.padding.top === BORDER_PADDING_ENDS;
      const isPaddingFromTwoNumbers = isPaddingOnSides && isPaddingOnEnds;
      assert.ok(isPaddingFromTwoNumbers, "padding [8, 4] is not left/right 8, top/bottom 4");
      assert.ok(border.cornerRadius.topLeft === BORDER_CORNER_RADIUS, "cornerRadius 6 is not 6 on every corner");
      assert.ok(border.horizontalAlignment === HORIZONTAL_ALIGNMENT_CENTER, "horizontalAlignment Center is not 1");
      assert.ok(border.width === BORDER_WIDTH, "width was not written");
      assert.ok(bindings.Grid.getRow(border) === BORDER_GRID_ROW, "gridRow 2 did not reach Grid.Row");
      assert.ok(bindings.Canvas.getLeft(border) === BORDER_CANVAS_LEFT, "attached Canvas.Left 7 did not reach Canvas.Left");
      assert.ok(border.background !== null, "the background color made no brush");
      close();
    }
  });
}
