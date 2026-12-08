import { ElementEnvironment } from "./queries/environment.ts";
import { hasStyle } from "./sheets/resources.ts";
import type { CssNative } from "./runtime.ts";
import {
  installCssRuntime,
  provideEnvironment,
  provideVisualStates,
  registerPropertyGroups,
  registerStyleSheet,
  styledElement as styledElementOf,
  styleOfClasses,
  unregisterStyleSheet
} from "./runtime.ts";
import { textTransforms } from "./sheets/text-transforms.ts";
import { visualStatesWith } from "./queries/visual-states.ts";
import { fakeInputs } from "#src/css/media/fake-inputs.js";
import type { MediaChange, MediaInputs, MediaStore } from "#src/css/media/features.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { isNoEffect } from "#src/css/parse/paint/visual-effects.js";
import type { VisualEffects } from "#src/css/parse/paint/visual-effects.js";
import { animationGroups } from "#src/css/translate/animation/animation-properties.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { clipGroups } from "#src/css/translate/shape/clip-properties.js";
import { compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
import { containerGroups } from "#src/css/translate/layout/container-properties.js";
import { focusGroups } from "#src/css/translate/state/focus-properties.js";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import { resourceGroups } from "#src/css/translate/state/resource-properties.js";
import { positionGroups } from "#src/css/translate/layout/position-properties.js";
import { scrollTimelineGroups } from "#src/css/translate/scroll/scroll-timeline-properties.js";
import { stickyGroups } from "#src/css/translate/sticky/sticky-properties.js";
import type { StickyHost } from "#src/css/translate/sticky/sticky-properties.js";
import type { ScrollHost } from "#src/css/translate/scroll/scroll-timeline-properties.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import { visualEffectGroups } from "#src/css/translate/paint/visual-effect-properties.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { read } from "#src/renderer/host/values/reflect.js";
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

const environment: {
  inputs: Partial<MediaInputs>;
  callbacks: Set<() => void>;
  changes: ReadonlySet<MediaChange>[];
} = {
  inputs: {},
  callbacks: new Set(),
  changes: []
};
const fakeStore: MediaStore = {
  get inputs() {
    return fakeInputs(environment.inputs);
  },
  subscribe({ changes, callback }) {
    environment.changes.push(changes);
    environment.callbacks.add(callback);
    return () => environment.callbacks.delete(callback);
  }
};
provideEnvironment(input => new ElementEnvironment({
  ...input,
  store: fakeStore
}));

const resources = loadWinuiCatalogue();

interface FakeControl {
  style: string | null;
  styleChanges: number;
  columns: string | null;
  assigned: Record<string, unknown>;
  composed: Record<string, string>;
  resources: string[];
  handlers: Map<string, () => void>;
  properties: Record<string, NativeValue>;
  animations: string[];
  brushes: string[];
  states: Partial<Record<string, string>>;
}

function control(properties: Record<string, NativeValue> = {}) {
  const states: FakeControl["states"] = {};
  return {
    style: null,
    styleChanges: 0,
    columns: null,
    assigned: {},
    composed: {},
    resources: [],
    handlers: new Map(),
    properties,
    animations: [],
    brushes: [],
    states
  };
}

function isFakeControl(value: object): value is FakeControl {
  return "handlers" in value;
}

function fake(target: object) {
  if (!isFakeControl(target)) {
    throw new TypeError("not a fake control");
  }

  return target;
}

function styledElement({ control, elementType, refreshText = () => undefined }: {
  control: object;
  elementType: string;
  refreshText?: () => void;
}) {
  return styledElementOf({
    control,
    elementType,
    refreshText
  });
}

// WinUI refuses a Style whose property the element's type lacks; a Setter with this value does it here.
const REFUSED_PROPERTY = "Value=\"0.123\"";
const mergedResources: string[] = [];
const fakeNative: CssNative = {
  loadDictionary(xaml) {
    const isRefused = xaml.includes(REFUSED_PROPERTY);
    if (isRefused) {
      throw new Error("The property 'FontSize' was not found in type 'PathIcon'");
    }

    return { xaml };
  },
  mergeIntoApplication(dictionary) {
    mergedResources.push(String(read(dictionary, "xaml")));
  },
  mergeIntoControl(target, dictionary) {
    const { resources } = fake(target);
    const xaml = String(read(dictionary, "xaml"));
    resources.push(xaml);
    return () => resources.splice(resources.indexOf(xaml), 1);
  },
  lookupStyle: dictionary => dictionary,
  hasApplicationResource: key => hasStyle({
    catalogue: resources,
    key
  }),
  setStyle(target, style) {
    const fakeControl = fake(target);
    fakeControl.style = style === null ? null : String(read(style, "xaml"));
    fakeControl.styleChanges++;
  },
  viewportOf(target) {
    const { width, height } = fake(target).properties;
    const isSized = typeof width === "number" && typeof height === "number";
    return isSized ? {
      width,
      height
    } : null;
  },
  watchViewport(target, handler) {
    const fakeControl = fake(target);
    fakeControl.handlers.set("viewport", handler);
    return () => fakeControl.handlers.delete("viewport");
  },
  setGridDefinitions(target, kind, lengths) {
    fake(target).columns = `${kind}:${lengths}`;
  },
  setComposition({ control, property, value }) {
    fake(control).composed[property] = value;
    return () => delete fake(control).composed[property];
  },
  setTransition({ control, property, xaml }) {
    fake(control).composed[property] = xaml;
    return () => delete fake(control).composed[property];
  },
  assign(target, values) {
    Object.assign(fake(target).assigned, values);
  },
  subscribe(target, event, handler) {
    const fakeControl = fake(target);
    fakeControl.handlers.set(event, handler);
    return () => fakeControl.handlers.delete(event);
  },
  read: ({ control, property }) => fake(control).properties[property],
  animate({ control, storyboards, hasTransform, brushes }) {
    const { animations, brushes: animatedBrushes } = fake(control);
    animatedBrushes.push(...brushes.map(({ property, color }) => `${property}:${color}`));
    animations.push(...storyboards.map(({ xaml, isPaused }) => `${isPaused ? "paused " : ""}${hasTransform ? "transform " : ""}${xaml}`));
    return () => {
      animations.splice(0);
      animatedBrushes.splice(0);
    };
  }
};

function sheet({ id, css }: {
  id: string;
  css: string;
}) {
  const translation = translateStyleSheet({
    file: id,
    css,
    resources
  });
  assert.deepEqual(translation.diagnostics, []);
  return translation.sheet;
}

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
  const element = styledElement({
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
  const toggleElement = styledElement({
    control: toggle,
    elementType: "toggle-switch"
  });
  toggleElement.setClasses("narrow");
  assert.match(toggle.style ?? "", /TargetType="ToggleSwitch" BasedOn="\{StaticResource DefaultToggleSwitchStyle\}"/u);

  const panel = control();
  const panelElement = styledElement({
    control: panel,
    elementType: "stack-panel"
  });
  panelElement.setClasses("narrow");
  assert.doesNotMatch(panel.style ?? "", /BasedOn/u);

  const text = control();
  const textElement = styledElement({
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
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("nothing-styles-this");
  assert.equal(target.styleChanges, 0);
  element.dispose();
});

test("the same classes again do not rebuild the Style", () => {
  const target = control();
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const hostElement = styledElement({
    control: host,
    elementType: "border"
  });
  hostElement.setClasses("host svelte-8");
  const target = control({
    parent: host
  });
  const element = styledElement({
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

test("@starting-style styles an element until it is loaded, then the normal style takes over", () => {
  registerStyleSheet(
    sheet({
      id: "starting.svelte",
      css: ".s.svelte-6 { opacity: 1 }\n@starting-style { .s.svelte-6 { opacity: 0 } }"
    })
  );
  const target = control();
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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

test("a later sheet beats an earlier one at equal specificity", () => {
  registerStyleSheet(
    sheet({
      id: "first.svelte",
      css: ".same { opacity: 0.1 }"
    })
  );
  registerStyleSheet(
    sheet({
      id: "second.svelte",
      css: ".same { opacity: 0.2 }"
    })
  );
  const target = control();
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("same");
  assert.match(target.style ?? "", /Value="0.2"/u);
  registerStyleSheet(
    sheet({
      id: "first.svelte",
      css: ".same { opacity: 0.3 }"
    })
  );
  assert.match(target.style ?? "", /Value="0.2"/u);
  element.dispose();
});

test("style= and style: beat every class", () => {
  const target = control();
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("early");
  assert.match(target.style ?? "", /Value="0.5"/u);

  element.setInlineStyle("opacity: 0.25; padding: 4px");
  assert.match(target.style ?? "", /Value="0.25"/u);
  assert.match(target.style ?? "", /Value="4,4,4,4"/u);

  // style:opacity={0.75} reaches the renderer as a longer style string.
  element.setInlineStyle("opacity: 0.25; padding: 4px; opacity: 0.75");
  assert.match(target.style ?? "", /Value="0.75"/u);

  element.setInlineStyle(null);
  assert.match(target.style ?? "", /Value="0.5"/u);
  assert.doesNotMatch(target.style ?? "", /Padding/u);
  element.dispose();
});

test("a grid's templates are written to its definitions", () => {
  registerStyleSheet(
    sheet({
      id: "grid.svelte",
      css: "grid.g { grid-template-columns: auto 1fr; gap: 4px }"
    })
  );
  const target = control();
  const element = styledElement({
    control: target,
    elementType: "grid"
  });
  element.setClasses("g");
  assert.equal(target.columns, "columns:Auto,*");
  assert.match(target.style ?? "", /RowSpacing/u);
  element.dispose();
});

test("a scaled element pivots about its centre and follows its size", () => {
  registerPropertyGroups(transformGroups());
  registerStyleSheet(
    sheet({
      id: "pivot.svelte",
      css: ".grow { scale: 1.1 }\n.corner { rotate: 5deg; transform-origin: 100% 10px }"
    })
  );
  const target = control({
    actualWidth: 100,
    actualHeight: 40
  });
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("grow");
  assert.deepEqual(fake(target).assigned, {
    centerPoint: {
      x: 50,
      y: 20,
      z: 0
    }
  });

  target.properties["actualWidth"] = 200;
  target.handlers.get("SizeChanged")?.();
  assert.deepEqual(fake(target).assigned["centerPoint"], {
    x: 100,
    y: 20,
    z: 0
  });

  element.setClasses("corner");
  assert.deepEqual(fake(target).assigned, {
    centerPoint: {
      x: 200,
      y: 10,
      z: 0
    }
  });

  element.dispose();
  assert.equal(target.handlers.has("SizeChanged"), false);
});

test("a control resource that reads a themed custom property follows the element's theme live", () => {
  registerPropertyGroups(resourceGroups());
  registerStyleSheet(
    sheet({
      id: "share.svelte",
      css: ":root { --share: #d3e3fd }\n@media (prefers-color-scheme: dark) { :root { --share: #a8c7fa } }\n.share { --button-background: var(--share) }"
    })
  );
  const target = control({ actualTheme: 1 });
  const element = styledElement({
    control: target,
    elementType: "button"
  });
  element.setClasses("share");
  const [xaml = ""] = target.resources;
  assert.match(xaml, /x:Key="Light">\s*<SolidColorBrush x:Key="ButtonBackground" Color="#D3E3FD"\/>/u);
  assert.match(xaml, /x:Key="Dark">\s*<SolidColorBrush x:Key="ButtonBackground" Color="#A8C7FA"\/>/u);

  target.properties["actualTheme"] = 2;
  target.handlers.get("ActualThemeChanged")?.();
  assert.deepEqual(target.resources, [xaml], "WinUI's theme dictionaries pick the dark brush; the resources stay put");
  element.dispose();
});

test("a custom property on a class is a resource of the elements that have it", () => {
  registerPropertyGroups(resourceGroups());
  registerStyleSheet(
    sheet({
      id: "danger.svelte",
      css: ".danger { --button-background-pointer-over: #f00 }\n.quiet { --button-background-pointer-over: #0f0 }\n.danger.loud { --button-background-pointer-over: #00f }"
    })
  );
  const danger = control();
  const dangerElement = styledElement({
    control: danger,
    elementType: "button"
  });
  const other = control();
  const otherElement = styledElement({
    control: other,
    elementType: "button"
  });
  dangerElement.setClasses("danger");
  otherElement.setClasses("quiet");
  assert.equal(danger.resources.length, 1);
  assert.match(danger.resources[0] ?? "", /<SolidColorBrush x:Key="ButtonBackgroundPointerOver" Color="#FF0000"\/>/u);
  assert.match(other.resources[0] ?? "", /Color="#00FF00"/u);
  assert.doesNotMatch(mergedResources.join("\n"), /ButtonBackgroundPointerOver/u);

  dangerElement.setClasses("danger loud");
  assert.equal(danger.resources.length, 2);
  assert.match(danger.resources.at(-1) ?? "", /Color="#0000FF"/u);

  dangerElement.setClasses("");
  assert.deepEqual(danger.resources, []);
  dangerElement.setClasses("danger");
  dangerElement.dispose();
  assert.deepEqual(danger.resources, []);
  otherElement.dispose();
});

test("an outline turns on the control's system focus visuals", () => {
  registerPropertyGroups(focusGroups());
  registerStyleSheet(
    sheet({
      id: "focus.svelte",
      css: ".ring { outline: 2px solid #0af }"
    })
  );
  const target = control({ useSystemFocusVisuals: false });
  const element = styledElement({
    control: target,
    elementType: "button"
  });
  element.setClasses("ring");
  assert.equal(fake(target).assigned["useSystemFocusVisuals"], true);
  assert.match(target.style ?? "", /<Setter Property="FocusVisualPrimaryBrush" Value="#00AAFF"\/>/u);
  element.dispose();
});

test("a declaration the element cannot take fails with where it came from", () => {
  registerStyleSheet(
    sheet({
      id: "bad.svelte",
      css: ".b { gap: 4px }"
    })
  );
  const element = styledElement({
    control: control(),
    elementType: "border"
  });
  assert.throws(() => element.setClasses("b"), /<border> cannot take the style of bad\.svelte:1 \.b \{ row-gap, column-gap \}: gap has no WinUI meaning on <border>/u);
  element.dispose();
});

test("a Style that WinUI refuses to load is reported with the rule that made it", () => {
  registerStyleSheet(
    sheet({
      id: "icon.svelte",
      css: ".icon { opacity: 0.123 }"
    })
  );
  const element = styledElement({
    control: control(),
    elementType: "border"
  });
  assert.throws(() => element.setClasses("icon"), error => {
    const message = error instanceof Error ? error.message : "";
    return message.includes("<border> cannot take the style of icon.svelte:1 .icon { opacity }: The property 'FontSize' was not found in type 'PathIcon'")
      && error instanceof Error && error.cause instanceof Error;
  });
  element.dispose();
});

test("the classes of a prop that takes a Style make the Style an element of that type would get", () => {
  registerStyleSheet(
    sheet({
      id: "row.svelte",
      css: ".row { padding: 8px }\nlist-view-item.picked { opacity: 0.5 }\nbutton.picked { opacity: 0.1 }\n.row:hover { opacity: 0.9 }"
    })
  );
  const built = styleOfClasses({
    elementType: "list-view-item",
    classNames: "row picked"
  });
  const style = String(read(built, "xaml"));
  assert.match(style, /TargetType="ListViewItem" BasedOn="\{StaticResource DefaultListViewItemStyle\}"/u);
  assert.match(style, /<Setter Property="Padding" Value="8,8,8,8"\/>/u);
  assert.match(style, /<Setter Property="Opacity" Value="0\.5"\/>/u);
  assert.doesNotMatch(style, /0\.1|0\.9/u);
});

test("a prop given classes no rule knows gets no Style", () => {
  const unknown = styleOfClasses({
    elementType: "list-view-item",
    classNames: "nothing-styles-this"
  });
  const none = styleOfClasses({
    elementType: "list-view-item",
    classNames: ""
  });
  assert.equal(unknown, null);
  assert.equal(none, null);
});

test("a class that sets what only an element holds is refused for a Style", () => {
  registerStyleSheet(
    sheet({
      id: "grid-style.svelte",
      css: "grid.g2 { grid-template-columns: auto 1fr }"
    })
  );
  assert.throws(
    () => styleOfClasses({
      elementType: "grid",
      classNames: "g2"
    }),
    /"g2" sets columns, which an element holds and a Style does not/u
  );
});

test("an animation begins when its class applies and stops when the class goes", () => {
  registerPropertyGroups(animationGroups());
  registerStyleSheet(
    sheet({
      id: "animated.svelte",
      css: "@keyframes fade { from { opacity: 0 } to { opacity: 1 } }\n.fade { animation: fade 500ms ease-out forwards }\n.spin { animation: spin 1s linear infinite paused }\n@keyframes spin { to { transform: rotate(360deg) } }"
    })
  );
  const target = control();
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("fade");
  assert.equal(target.animations.length, 1);
  assert.match(target.animations[0] ?? "", /^<Storyboard .*Storyboard\.TargetProperty="Opacity".*FillBehavior="HoldEnd"/u);
  element.setClasses("");
  assert.deepEqual(target.animations, []);
  element.setClasses("spin");
  assert.match(target.animations[0] ?? "", /^paused transform <Storyboard .*CompositeTransform\.Rotation.*RepeatBehavior="Forever"/u);
  assert.deepEqual(fake(target).assigned["renderTransformOrigin"], {
    x: 0.5,
    y: 0.5
  });
  element.dispose();
  assert.deepEqual(target.animations, []);
});

test("an animation that names no @keyframes fails when the element is styled", () => {
  registerPropertyGroups(animationGroups());
  registerStyleSheet(
    sheet({
      id: "missing.svelte",
      css: ".gone { animation: nowhere 1s }"
    })
  );
  const element = styledElement({
    control: control(),
    elementType: "border"
  });
  assert.throws(() => element.setClasses("gone"), /@keyframes nowhere is not declared in any stylesheet/u);
  element.dispose();
  unregisterStyleSheet("missing.svelte");
});

function recordingScrollHost() {
  const calls: string[] = [];
  const host = {
    define({ definition }) {
      calls.push(`define ${definition.kind} ${definition.name} ${definition.axis}`);
      return () => calls.push(`undefine ${definition.name}`);
    },
    link({ animations }) {
      calls.push(`link ${animations.map(({ timeline, tracks, start }) => `${timeline.kind} ${tracks.map(track => track.property).join("+")} ${start?.name ?? "normal"}`).join(", ")}`);
      return () => calls.push("unlink");
    }
  } satisfies ScrollHost;
  return {
    calls,
    host
  };
}

test("an animation on a scroll timeline links with its host and unlinks when the class goes, without a Storyboard", () => {
  const { calls, host } = recordingScrollHost();
  registerPropertyGroups(animationGroups());
  registerPropertyGroups(scrollTimelineGroups(host));
  registerStyleSheet(
    sheet({
      id: "scrolled.svelte",
      css: "@keyframes shrink { from { opacity: 1; translate: 0 0 } to { opacity: 0; translate: 0 -40px } }\n.shrink { animation: shrink linear both scroll(root); animation-range: 10% 90% }\n.named { scroll-timeline: --page inline; view-timeline: --card y 10px }"
    })
  );
  const target = control();
  const element = styledElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("shrink");
  assert.deepEqual(calls, ["link scroll Opacity+Translation.X+Translation.Y normal"]);
  assert.deepEqual(target.animations, []);
  element.setClasses("named");
  assert.deepEqual(calls.slice(1), ["unlink", "define scroll --page x", "define view --card y"]);
  element.dispose();
  assert.deepEqual(calls.slice(-2), ["undefine --page", "undefine --card"]);
  unregisterStyleSheet("scrolled.svelte");
});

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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
  const element = styledElement({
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
