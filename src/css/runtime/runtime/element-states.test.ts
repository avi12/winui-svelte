import { elementHasOf } from "#src/css/runtime/queries/has.js";
import { visualStatesWith } from "#src/css/runtime/queries/visual-states.js";
import { installCssRuntime, provideHas, provideStates, provideVisualStates, registerPropertyGroups, registerStyleSheet, unregisterStyleSheet } from "#src/css/runtime/runtime.js";
import { control, fake, fakeNative, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { controlStateSupport } from "#src/css/runtime/states/control-states.js";
import { partGroups } from "#src/css/translate/state/part-properties.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Rules that ask for more than one state, for one that must not hold, and for
// the states of the opt-in module, against the fake WinUI of the other tests.

installCssRuntime(fakeNative);
provideStates(controlStateSupport);
provideHas(elementHasOf);
registerPropertyGroups(partGroups());
provideVisualStates(
  visualStatesWith(({ control: target, states }) => {
    const fakeControl = fake(target);
    for (const { state, brushes } of states) {
      fakeControl.states[state] = brushes.map(({ source }) => source).join(" ");
    }

    return () => {
      fakeControl.states = {};
    };
  })
);

function styled({ css, classes, elementType = "border", properties = {} }: {
  css: string;
  classes: string;
  elementType?: string;
  properties?: Record<string, NativeValue>;
}) {
  const id = `${classes}.svelte`;
  registerStyleSheet(
    sheet({
      id,
      css
    })
  );
  // A class with no dependency properties: what changes here says so through an event
  const target = control({
    constructor: control(),
    ...properties
  });
  const element = styledFakeElement({
    control: target,
    elementType
  });
  element.setClasses(classes);
  return {
    target,
    raise: (event: string) => target.handlers.get(event)?.(),
    opacity: () => /Property="Opacity" Value="(?<value>[\d.]+)"/u.exec(target.style ?? "")?.groups?.["value"],
    dispose() {
      element.dispose();
      unregisterStyleSheet(id);
    }
  };
}

test("two states must both hold, and one behind :not() must not", () => {
  const { raise, opacity, dispose, target } = styled({
    css: ".two { opacity: 0.9 } .two:hover:focus { opacity: 0.5 } .two:not(:hover) { opacity: 0.7 }",
    classes: "two"
  });
  assert.equal(opacity(), "0.7");
  raise("PointerEntered");
  assert.equal(opacity(), "0.9");
  raise("GotFocus");
  assert.equal(opacity(), "0.5");
  raise("PointerExited");
  assert.equal(opacity(), "0.7");
  dispose();
  assert.equal(target.handlers.size, 0);
});

test("a panel is not focused by what is in it, and a control is", () => {
  for (const [properties, expected] of [
    [{ focusState: 0 }, undefined],
    [{ focusState: 3 }, "0.5"],
    [{
      focusState: 0,
      isEnabled: true
    }, "0.5"]
  ] as const) {
    const { raise, opacity, dispose } = styled({
      css: ".held:focus { opacity: 0.5 }",
      classes: "held",
      properties
    });
    raise("GotFocus");
    assert.equal(opacity(), expected, JSON.stringify(properties));
    dispose();
  }
});

test("a check box that becomes indeterminate is no longer checked", () => {
  const { raise, opacity, dispose } = styled({
    css: ".box:checked { opacity: 0.5 }",
    classes: "box",
    elementType: "check-box",
    properties: {
       isChecked: true 
    }
  });
  assert.equal(opacity(), "0.5");
  raise("Indeterminate");
  assert.equal(opacity(), undefined);
  dispose();
});

test("an indeterminate check box says so", () => {
  const { raise, opacity, dispose, target } = styled({
    css: ".mixed:indeterminate { opacity: 0.2 }",
    classes: "mixed",
    elementType: "check-box",
    properties: {
       isChecked: false 
    }
  });
  assert.equal(opacity(), undefined);
  target.properties["isChecked"] = null;
  raise("Indeterminate");
  assert.equal(opacity(), "0.2");
  dispose();
});

test("a field's state is read as its text changes", () => {
  const { raise, opacity, dispose, target } = styled({
    css: ".name:placeholder-shown:not(:focus) { opacity: 0.4 }",
    classes: "name",
    elementType: "text-box",
    properties: {
      placeholderText: "Name",
      text: ""
    }
  });
  assert.equal(opacity(), "0.4");
  target.properties["text"] = "Avi";
  raise("TextChanged");
  assert.equal(opacity(), undefined);
  dispose();
});

test("::placeholder and ::selection are brushes of the control", () => {
  const { target, dispose } = styled({
    css: ".part::placeholder { color: #123456 } .part::selection { background-color: #654321 }",
    classes: "part",
    elementType: "text-box"
  });
  assert.match(target.style ?? "", /Property="PlaceholderForeground" Value="#123456"/u);
  assert.match(target.style ?? "", /Property="SelectionHighlightColor" Value="#654321"/u);
  dispose();
});

test("a Button's brush under two states is its template's, while the other state holds", () => {
  const { target, raise, dispose } = styled({
    css: ".go:hover:not(:disabled) { background-color: #111111 } .go:hover:focus { background-color: #222222 } .go:active:hover:enabled { color: #333333 }",
    classes: "go",
    elementType: "button"
  });
  assert.deepEqual(target.states, {
    PointerOver: "#111111",
    Pressed: "#333333"
  });
  raise("GotFocus");
  assert.equal(target.states["PointerOver"], "#222222");
  raise("LostFocus");
  assert.equal(target.states["PointerOver"], "#111111");
  dispose();
});

test("a rule about another element's state follows it, with the scope of its component", () => {
  const css = ".wsc-1.svelte-a.wsh-on-1 { opacity: 0.3 }";
  registerStyleSheet(
    sheet({
      id: "other.svelte",
      css
    })
  );
  const list = control({ parent: null });
  const item = control({ parent: list });
  const holder = styledFakeElement({
    control: list,
    elementType: "stack-panel"
  });
  const styledItem = styledFakeElement({
    control: item,
    elementType: "text-block"
  });
  holder.setClasses("svelte-a wsh-el-1@1:hover");
  styledItem.setClasses("wsc-1 svelte-a wsh-if-wsh-on-1=1@1:hover");
  assert.equal(item.style, null);
  list.handlers.get("PointerEntered")?.();
  assert.match(item.style ?? "", /0\.3/u);
  list.handlers.get("PointerExited")?.();
  assert.equal(item.style, null);
  holder.dispose();
  styledItem.dispose();
  unregisterStyleSheet("other.svelte");
});
