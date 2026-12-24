import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { isNoEffect, type VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { ElementEnvironment } from "#src/css/runtime/queries/environment.js";
import { visualStatesWith } from "#src/css/runtime/queries/visual-states.js";
import {
  installCssRuntime,
  provideEnvironment,
  provideVisualStates,
  registerPropertyGroups,
  registerStyleSheet,
  unregisterStyleSheet
} from "#src/css/runtime/runtime.js";
import { control, fake, fakeNative, fakeStore, sheet, styledFakeElement } from "#src/css/runtime/runtime/test-support/fixtures.js";
import { textTransforms } from "#src/css/runtime/sheets/text-transforms.js";
import { positionGroups } from "#src/css/translate/layout/position-properties.js";
import { visualEffectGroups } from "#src/css/translate/paint/visual-effect-properties.js";
import { clipGroups } from "#src/css/translate/shape/clip/clip-properties.js";
import { compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import { stickyGroups, type StickyHost } from "#src/css/translate/sticky/sticky-properties.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The runtime against a fake WinUI: a "dictionary" is its XAML, a "style" is
// the XAML of the dictionary it was looked up in.

queryGroups();

provideVisualStates(
  visualStatesWith(({ control, part, states }) => {
    const fakeControl = fake(control);
    for (const { state, brushes } of states) {
      fakeControl.states[state] = brushes.map(({ property, source }) => `${part}.${property}=${source}`).join(" ");
    }

    return () => {
      fakeControl.states = {};
    };
  })
);

provideEnvironment(input => new ElementEnvironment({
  ...input,
  store: fakeStore
}));

// Sheets registered before the runtime is installed are merged by installing it.
registerStyleSheet(
  sheet({
    id: "early.svelte",
    css: ":root { --accent: #0af }\n.early { opacity: 0.5 }"
  })
);

installCssRuntime(fakeNative);

test("a sticky element is pinned with its class and let go without it", () => {
  const calls: string[] = [];
  registerPropertyGroups(positionGroups());
  const host = {
    pin({ insets }) {
      calls.push(`pin ${insets.top} ${insets.bottom}`);
      return () => calls.push("release");
    }
  } satisfies StickyHost;
  registerPropertyGroups(stickyGroups(host));
  registerStyleSheet(
    sheet({
      id: "stuck.svelte",
      css: ".stuck { position: sticky; top: 4px }"
    })
  );
  const element = styledFakeElement({
    control: control(),
    elementType: "border"
  });
  element.setClasses("stuck");
  element.setClasses("");
  element.setClasses("stuck");
  element.dispose();
  assert.deepEqual(calls, ["pin 4 null", "release", "pin 4 null", "release"]);
  unregisterStyleSheet("stuck.svelte");
});

test("a sticky rule a swapped sheet removes lets the element go", () => {
  const calls: string[] = [];
  const host = {
    pin({ insets }) {
      calls.push(`pin ${insets.top}`);
      return () => calls.push("release");
    }
  } satisfies StickyHost;
  registerPropertyGroups(stickyGroups(host));
  registerStyleSheet(
    sheet({
      id: "head.svelte",
      css: ".head { position: sticky; top: 0 }"
    })
  );
  const element = styledFakeElement({
    control: control(),
    elementType: "grid"
  });
  element.setClasses("head");
  registerStyleSheet(
    sheet({
      id: "head.svelte",
      css: ".head { opacity: 0.5 }\n.held-head { position: sticky; top: 0 }"
    })
  );
  assert.deepEqual(calls, ["pin 0", "release"]);
  element.dispose();
  unregisterStyleSheet("head.svelte");
});

// What a window would draw with, as the calls it was given.
function recordingHost() {
  const calls: string[] = [];
  return {
    calls,
    host: {
      setEffects({ effects }: {
        control: object;
        effects: VisualEffects;
      }) {
        calls.push(`effects ${isNoEffect(effects) ? "none" : JSON.stringify(effects.filter.map(step => step.kind))}`);
      },
      setClip({ shape }: {
        control: object;
        shape: ClipShape | null;
      }) {
        calls.push(`clip ${shape?.kind ?? "none"}`);
      }
    }
  };
}

test("a clip-path shape clips the element with the class and unclips without it", () => {
  const { calls, host } = recordingHost();
  registerPropertyGroups(clipGroups(host));
  registerStyleSheet(
    sheet({
      id: "clip.svelte",
      css: ".clipped { clip-path: polygon(0 0, 100% 0, 50% 100%) }"
    })
  );
  const element = styledFakeElement({
    control: control(),
    elementType: "border"
  });
  element.setClasses("clipped");
  assert.deepEqual(calls, ["clip polygon"]);
  element.setClasses("");
  assert.deepEqual(calls, ["clip polygon", "clip none"]);
});

test("filters, blend modes and masks are drawn as one graph, and taken off with the class", () => {
  const { calls, host } = recordingHost();
  registerPropertyGroups(visualEffectGroups(host));
  registerStyleSheet(
    sheet({
      id: "filter.svelte",
      css: ".soft { filter: blur(3px) sepia(1); mix-blend-mode: screen }"
    })
  );
  const element = styledFakeElement({
    control: control(),
    elementType: "border"
  });
  element.setClasses("soft");
  assert.deepEqual(calls, ["effects [\"blur\",\"matrix\"]"]);
  element.setClasses("");
  assert.deepEqual(calls, ["effects [\"blur\",\"matrix\"]", "effects none"]);
});

test("a border-color transition animates the brush from the old color to the new one", () => {
  registerPropertyGroups(transformGroups());
  registerStyleSheet(
    sheet({
      id: "border-transition.svelte",
      css: ".edge { border-color: #00f; transition: border-color 200ms ease-out }\n.edge.on { border-color: #f00 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("edge");
  assert.deepEqual(target.animations, []);
  element.setClasses("edge on");
  assert.equal(target.animations.length, 1);
  assert.match(target.animations[0] ?? "", /^<Storyboard .*Storyboard\.TargetProperty="BorderBrush\.\(SolidColorBrush\.Color\)".*FillBehavior="HoldEnd"/u);
  assert.match(target.animations[0] ?? "", /0:00:00\.200/u);
  assert.deepEqual(target.brushes, ["borderBrush:#0000FF"]);
  element.setClasses("edge");
  assert.deepEqual(target.brushes, ["borderBrush:#FF0000"]);
  element.dispose();
  assert.deepEqual(target.animations, []);
  unregisterStyleSheet("border-transition.svelte");
});

test("a text-transform sets what the control's text is shown with and asks for it to be written again", () => {
  registerPropertyGroups(compatGroups());
  registerStyleSheet(
    sheet({
      id: "text-transform.svelte",
      css: ".shout { text-transform: uppercase }\n.title { text-transform: capitalize }"
    })
  );
  const target = control();
  let refreshes = 0;
  const element = styledFakeElement({
    control: target,
    elementType: "text-block",
    refreshText() {
      refreshes++;
    }
  });
  element.setClasses("shout");
  assert.equal(textTransforms.get(target)?.("hello"), "HELLO");
  assert.equal(refreshes, 1);
  element.setClasses("title");
  assert.equal(textTransforms.get(target)?.("hello wide-world, it's x"), "Hello Wide-World, It's X");
  element.setClasses("");
  assert.equal(textTransforms.has(target), false);
  assert.ok(refreshes >= 3);
  element.setClasses("shout");
  element.dispose();
  assert.equal(textTransforms.has(target), false);
  unregisterStyleSheet("text-transform.svelte");
});

test("a Button's :hover and :active brushes go to its template's visual states, and the rest stays a Style", () => {
  registerStyleSheet(
    sheet({
      id: "visual-states.svelte",
      css: [
        ".cta.svelte-9 { background-color: #123456 }",
        ".cta.svelte-9:hover { background-color: #abcdef; opacity: 0.5 }",
        ".cta.svelte-9:active { color: #ff0000; border-color: #00ff00 }",
        ".cta.svelte-9:focus { color: #0000ff }"
      ].join("\n")
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "button"
  });
  element.setClasses("cta svelte-9");
  assert.deepEqual(Object.keys(target.states).sort((left, right) => left.localeCompare(right)), ["PointerOver", "Pressed"]);
  assert.match(target.states["PointerOver"] ?? "", /^ContentPresenter\.Background=#ABCDEF$/u);
  assert.match(target.states["Pressed"] ?? "", /^ContentPresenter\.BorderBrush=#00FF00 ContentPresenter\.Foreground=#FF0000$/u);
  assert.match(target.style ?? "", /<Setter Property="Background" Value="#123456"\/>/u);
  assert.doesNotMatch(target.style ?? "", /#ABCDEF/u);
  assert.deepEqual([...target.handlers.keys()].sort((left, right) => left.localeCompare(right)), ["GotFocus", "LostFocus", "PointerEntered", "PointerExited"]);

  target.handlers.get("PointerEntered")?.();
  assert.match(target.style ?? "", /<Setter Property="Opacity" Value="0.5"\/>/u);

  element.setClasses("");
  assert.deepEqual(target.states, {});
  element.dispose();
  unregisterStyleSheet("visual-states.svelte");
});

test("a control whose template is not driven keeps its state rules as Style setters", () => {
  registerStyleSheet(
    sheet({
      id: "visual-states-plain.svelte",
      css: ".plain.svelte-8:hover { background-color: #abcdef }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("plain svelte-8");
  assert.deepEqual(target.states, {});
  target.handlers.get("PointerEntered")?.();
  assert.match(target.style ?? "", /#ABCDEF/u);
  element.dispose();
  unregisterStyleSheet("visual-states-plain.svelte");
});

test(":focus-within follows the focus events that bubble up, and dispose releases them", () => {
  registerStyleSheet(
    sheet({
      id: "within.svelte",
      css: ".field:focus-within { opacity: 0.5 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "stack-panel"
  });
  element.setClasses("field");
  assert.equal(target.style, null);
  target.handlers.get("GotFocus")?.();
  assert.match(target.style ?? "", /<Setter Property="Opacity" Value="0.5"\/>/u);
  target.handlers.get("LostFocus")?.();
  assert.equal(target.style, null);
  element.dispose();
  assert.equal(target.handlers.size, 0);
});
