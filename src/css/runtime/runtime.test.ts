import { ElementEnvironment } from "./queries/environment.ts";
import { visualStatesWith } from "./queries/visual-states.ts";
import {
  installCssRuntime,
  provideEnvironment,
  provideVisualStates,
  registerPropertyGroups,
  registerStyleSheet,
  unregisterStyleSheet
} from "./runtime.ts";
import {
  control,
  environment,
  fake,
  fakeNative,
  fakeStore,
  mergedResources,
  sheet,
  styledFakeElement
} from "#src/css/runtime/runtime/test-support/fixtures.js";
import { containerGroups } from "#src/css/translate/layout/container-properties.js";
import { publishStuck } from "#src/css/runtime/queries/scroll-state.js";
import { StuckEdge } from "#src/css/parse/conditions/media.js";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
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

test("a sheet registered before install has its custom properties merged at install", () => {
  assert.equal(mergedResources.length, 1);
  assert.match(mergedResources[0] ?? "", /<Color x:Key="Accent">#00AAFF<\/Color>/u);
});

test("classes become a Style, and a class toggled off removes it", () => {
  registerStyleSheet(
    sheet({
      id: "card.svelte",
      css: ".card.svelte-1 { padding: 12px 16px }\n.on.svelte-1 { opacity: 0.5 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("card svelte-1");
  assert.match(target.style ?? "", /TargetType="Border"/u);
  assert.match(target.style ?? "", /<Setter Property="Padding" Value="16,12,16,12"\/>/u);
  assert.doesNotMatch(target.style ?? "", /Opacity/u);

  element.setClasses("card svelte-1 on");
  assert.match(target.style ?? "", /<Setter Property="Opacity" Value="0.5"\/>/u);

  element.setClasses("");
  assert.equal(target.style, null);
  element.dispose();
});

test("a Style with no base builds on the control's default style, where WinUI has one", () => {
  registerStyleSheet(
    sheet({
      id: "switch.svelte",
      css: ".narrow { min-width: 0 }\n.caption { -winui-based-on: CaptionTextBlockStyle }"
    })
  );
  const toggle = control();
  const toggleElement = styledFakeElement({
    control: toggle,
    elementType: "toggle-switch"
  });
  toggleElement.setClasses("narrow");
  assert.match(toggle.style ?? "", /TargetType="ToggleSwitch" BasedOn="\{StaticResource DefaultToggleSwitchStyle\}"/u);

  const panel = control();
  const panelElement = styledFakeElement({
    control: panel,
    elementType: "stack-panel"
  });
  panelElement.setClasses("narrow");
  assert.doesNotMatch(panel.style ?? "", /BasedOn/u);

  const text = control();
  const textElement = styledFakeElement({
    control: text,
    elementType: "text-block"
  });
  textElement.setClasses("caption");
  assert.match(text.style ?? "", /BasedOn="\{StaticResource CaptionTextBlockStyle\}"/u);
  for (const element of [toggleElement, panelElement, textElement]) {
    element.dispose();
  }
});

test("an element that matches nothing is left alone", () => {
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("nothing-styles-this");
  assert.equal(target.styleChanges, 0);
  element.dispose();
});

test("the same classes again do not rebuild the Style", () => {
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("card svelte-1");
  element.setClasses("svelte-1 card");
  assert.equal(target.styleChanges, 1);
  element.dispose();
});

test("a state rule listens for its events and restyles as the state changes", () => {
  registerStyleSheet(
    sheet({
      id: "hover.svelte",
      css: ".btn.svelte-2 { opacity: 1 }\n.btn.svelte-2:hover { opacity: 0.5 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("btn svelte-2");
  assert.match(target.style ?? "", /Value="1"/u);
  assert.deepEqual([...target.handlers.keys()].sort((left, right) => left.localeCompare(right)), ["PointerEntered", "PointerExited"]);

  target.handlers.get("PointerEntered")?.();
  assert.match(target.style ?? "", /Value="0.5"/u);
  target.handlers.get("PointerExited")?.();
  assert.match(target.style ?? "", /Value="1"/u);

  element.setClasses("other");
  assert.equal(target.handlers.size, 0);
  element.dispose();
});

test("a rule under @media follows the window's size and listens only while one matches", () => {
  registerStyleSheet(
    sheet({
      id: "media.svelte",
      css: ".m.svelte-9 { opacity: 1 }\n@media (min-width: 600px) { .m.svelte-9 { opacity: 0.5 } }\n@media (max-width: 300px) { .m.svelte-9 { width: 7px } }"
    })
  );
  const target = control({
    width: 800,
    height: 400
  });
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("m svelte-9");
  assert.match(target.style ?? "", /Value="0.5"/u);
  assert.doesNotMatch(target.style ?? "", /Width/u);
  assert.ok(target.handlers.has("viewport"));

  target.properties["width"] = 200;
  target.handlers.get("viewport")?.();
  assert.match(target.style ?? "", /Value="1"/u);
  assert.match(target.style ?? "", /Width/u);

  element.setClasses("other");
  assert.equal(target.handlers.has("viewport"), false);
  element.dispose();
});

test("a rule under an environment @media follows the settings, the element's theme, and listens only while one matches", () => {
  registerStyleSheet(
    sheet({
      id: "environment.svelte",
      css: [
        ".e.svelte-8 { opacity: 1 }",
        "@media (prefers-reduced-motion: reduce) { .e.svelte-8 { opacity: 0.25 } }",
        "@media (prefers-color-scheme: dark) { .e.svelte-8 { width: 9px } }"
      ].join("\n")
    })
  );
  environment.inputs = {};
  const target = control({
    width: 800,
    height: 400,
    actualTheme: 1
  });
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("e svelte-8");
  assert.match(target.style ?? "", /Value="1"/u);
  assert.doesNotMatch(target.style ?? "", /Width/u);
  assert.ok(target.handlers.has("ActualThemeChanged"));
  assert.deepEqual([...environment.changes.at(-1) ?? []], ["settings"]);

  environment.inputs = { isAnimationEnabled: () => false };
  for (const callback of environment.callbacks) {
    callback();
  }

  assert.match(target.style ?? "", /Value="0.25"/u, "reduced motion applies live");

  target.properties["actualTheme"] = 2;
  target.handlers.get("ActualThemeChanged")?.();
  assert.match(target.style ?? "", /Width/u, "the element's own theme answers prefers-color-scheme");

  element.setClasses("other");
  assert.equal(environment.callbacks.size, 0);
  assert.equal(target.handlers.has("ActualThemeChanged"), false);
  element.dispose();
});

test("an @container rule follows the nearest container's size, and listens only while one matches", () => {
  registerPropertyGroups(containerGroups());
  registerStyleSheet(
    sheet({
      id: "container.svelte",
      css: ".host.svelte-8 { container: card / inline-size }\n.k.svelte-8 { opacity: 1 }\n@container card (min-width: 300px) { .k.svelte-8 { opacity: 0.5 } }"
    })
  );
  const host = control({
    actualWidth: 500,
    actualHeight: 100
  });
  const hostElement = styledFakeElement({
    control: host,
    elementType: "border"
  });
  hostElement.setClasses("host svelte-8");
  const target = control({
    parent: host
  });
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("k svelte-8");
  assert.match(target.style ?? "", /Value="0.5"/u);
  assert.ok(host.handlers.has("SizeChanged"));

  host.properties["actualWidth"] = 200;
  host.handlers.get("SizeChanged")?.();
  assert.match(target.style ?? "", /Value="1"/u);

  element.setClasses("other");
  assert.equal(host.handlers.has("SizeChanged"), false);
  element.dispose();
  hostElement.dispose();
});

test("an @container scroll-state rule applies while its sticky container is stuck at that edge", () => {
  registerPropertyGroups(containerGroups());
  registerStyleSheet(
    sheet({
      id: "stuck.svelte",
      css: ".head.svelte-9 { container-type: inline-size scroll-state }\n.ground.svelte-9 { opacity: 0 }\n@container scroll-state(stuck: top) { .ground.svelte-9 { opacity: 1 } }\n@container (min-width: 300px) { .ground.svelte-9 { width: 10px } }"
    })
  );
  const head = control({
    actualWidth: 500,
    actualHeight: 40
  });
  const headElement = styledFakeElement({
    control: head,
    elementType: "border"
  });
  headElement.setClasses("head svelte-9");
  const ground = control({
    parent: head
  });
  const element = styledFakeElement({
    control: ground,
    elementType: "border"
  });
  element.setClasses("ground svelte-9");
  assert.match(ground.style ?? "", /Opacity" Value="0"/u);
  assert.match(ground.style ?? "", /Width" Value="10"/u, "the same container still answers size queries");

  publishStuck({
    control: head,
    edges: new Set([StuckEdge.TOP])
  });
  assert.match(ground.style ?? "", /Opacity" Value="1"/u);

  publishStuck({
    control: head,
    edges: new Set([StuckEdge.BOTTOM])
  });
  assert.match(ground.style ?? "", /Opacity" Value="0"/u);

  publishStuck({
    control: head,
    edges: new Set()
  });
  element.dispose();
  headElement.dispose();
});

test("@starting-style styles an element until it is loaded, then the normal style takes over", () => {
  registerStyleSheet(
    sheet({
      id: "starting.svelte",
      css: ".s.svelte-6 { opacity: 1 }\n@starting-style { .s.svelte-6 { opacity: 0 } }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("s svelte-6");
  assert.match(target.style ?? "", /Value="0"/u);
  assert.ok(target.handlers.has("Loaded"));

  target.handlers.get("Loaded")?.();
  assert.match(target.style ?? "", /Value="1"/u);
  assert.equal(target.handlers.has("Loaded"), false);
  element.dispose();
});

test(":disabled and :checked start from the control's own state", () => {
  registerStyleSheet(
    sheet({
      id: "flags.svelte",
      css: ".f.svelte-3:disabled { opacity: 0.3 }\n.f.svelte-3:checked { width: 9px }"
    })
  );
  const target = control({
    isEnabled: false,
    isChecked: true
  });
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("f svelte-3");
  assert.match(target.style ?? "", /Opacity/u);
  assert.match(target.style ?? "", /Width/u);
  element.dispose();
});

test("replacing a sheet (hot reload) restyles live elements and keeps the others", () => {
  registerStyleSheet(
    sheet({
      id: "hot.svelte",
      css: ".h.svelte-4 { opacity: 0.1 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("h svelte-4");
  assert.match(target.style ?? "", /Value="0.1"/u);

  registerStyleSheet(
    sheet({
      id: "hot.svelte",
      css: ".h.svelte-4 { opacity: 0.9 }"
    })
  );
  assert.match(target.style ?? "", /Value="0.9"/u);

  unregisterStyleSheet("hot.svelte");
  assert.equal(target.style, null);
  element.dispose();
});

test("replacing a sheet leaves an element that matches none of its rules untouched", () => {
  registerStyleSheet(
    sheet({
      id: "bystander.svelte",
      css: ".bystander { opacity: 0.3 }"
    })
  );
  registerStyleSheet(
    sheet({
      id: "other.svelte",
      css: ".other { opacity: 0.2 }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("bystander");
  const changes = target.styleChanges;

  registerStyleSheet(
    sheet({
      id: "other.svelte",
      css: ".other { opacity: 0.7 }"
    })
  );
  assert.equal(target.styleChanges, changes);
  element.dispose();
});
