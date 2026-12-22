import { installCssRuntime, registerStyleSheet, unregisterStyleSheet } from "#src/css/runtime/runtime.js";
import { followStyleClasses } from "#src/css/runtime/engine/style-follow.js";
import { fakeNative, sheet } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { read } from "#src/renderer/host/values/reflect.js";
import assert from "node:assert/strict";
import { test } from "node:test";

installCssRuntime(fakeNative);

function xamlOf(holder: { flyoutPresenterStyle: object | null }) {
  return String(read(holder.flyoutPresenterStyle, "xaml"));
}

test("a Style prop given a class takes the Style a swapped sheet makes of it", () => {
  registerStyleSheet(
    sheet({
      id: "calendar.svelte",
      css: ".calendar-frame { padding: 4px }"
    })
  );
  const holder: { flyoutPresenterStyle: object | null } = { flyoutPresenterStyle: null };
  holder.flyoutPresenterStyle = followStyleClasses({
    holder,
    property: "flyoutPresenterStyle",
    elementType: "flyout-presenter",
    classNames: "calendar-frame"
  });
  assert.doesNotMatch(xamlOf(holder), /Opacity/u);

  registerStyleSheet(
    sheet({
      id: "calendar.svelte",
      css: ".calendar-frame { padding: 4px; opacity: 0.5 }"
    })
  );
  assert.match(xamlOf(holder), /<Setter Property="Opacity" Value="0\.5"\/>/u);

  const kept = holder.flyoutPresenterStyle;
  registerStyleSheet(
    sheet({
      id: "unrelated.svelte",
      css: ".other { opacity: 0.2 }"
    })
  );
  assert.equal(holder.flyoutPresenterStyle, kept, "a sheet that leaves its rules alone leaves the Style alone");
  unregisterStyleSheet("unrelated.svelte");
  unregisterStyleSheet("calendar.svelte");
  assert.equal(holder.flyoutPresenterStyle, null, "a class no rule styles any more clears the prop");
});

test("setting a Style prop again follows only the classes it was given last", () => {
  registerStyleSheet(
    sheet({
      id: "pair.svelte",
      css: ".first { opacity: 0.1 }\n.second { opacity: 0.2 }"
    })
  );
  const holder: { flyoutPresenterStyle: object | null } = { flyoutPresenterStyle: null };
  for (const classNames of ["first", "second"]) {
    holder.flyoutPresenterStyle = followStyleClasses({
      holder,
      property: "flyoutPresenterStyle",
      elementType: "flyout-presenter",
      classNames
    });
  }

  registerStyleSheet(
    sheet({
      id: "pair.svelte",
      css: ".first { opacity: 0.3 }\n.second { opacity: 0.4 }"
    })
  );
  assert.match(xamlOf(holder), /Value="0\.4"/u);
  unregisterStyleSheet("pair.svelte");
});
