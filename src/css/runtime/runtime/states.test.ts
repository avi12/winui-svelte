import { ElementEnvironment } from "#src/css/runtime/queries/environment.js";
import { visualStatesWith } from "#src/css/runtime/queries/visual-states.js";
import {
  installCssRuntime,
  provideEnvironment,
  provideVisualStates,
  registerPropertyGroups,
  registerStyleSheet,
  styleOfClasses,
  unregisterStyleSheet
} from "#src/css/runtime/runtime.js";
import {
  control,
  fake,
  fakeNative,
  fakeStore,
  mergedResources,
  sheet,
  styledFakeElement
} from "#src/css/runtime/runtime/test-support/fixtures.js";
import { animationGroups } from "#src/css/translate/animation/animation-properties.js";
import { type ScrollHost, scrollTimelineGroups } from "#src/css/translate/scroll/scroll-timeline-properties.js";
import { focusGroups } from "#src/css/translate/state/focus-properties.js";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import { resourceGroups } from "#src/css/translate/state/resource-properties.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { onUiError } from "#src/runtime/ui-errors.js";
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
  const element = styledFakeElement({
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
  const element = styledFakeElement({
    control: target,
    elementType: "border"
  });
  element.setClasses("early");
  assert.match(target.style ?? "", /Value="0.5"/u);

  // A local value outranks the class's Style setter in WinUI, as inline outranks a class in CSS.
  element.setInlineStyle("opacity: 0.25; padding: 4px");
  assert.match(target.style ?? "", /Value="0.5"/u);
  assert.deepEqual(target.locals, {
    Opacity: "0.25",
    Padding: "4,4,4,4"
  });

  // style:opacity={0.75} reaches the renderer as a longer style string.
  element.setInlineStyle("opacity: 0.25; padding: 4px; opacity: 0.75");
  assert.equal(target.locals["Opacity"], "0.75");

  element.setInlineStyle(null);
  assert.match(target.style ?? "", /Value="0.5"/u);
  assert.deepEqual(target.locals, {});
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
  const element = styledFakeElement({
    control: target,
    elementType: "grid"
  });
  element.setClasses("g");
  assert.equal(target.columns, "columns:Auto,*");
  assert.match(target.style ?? "", /RowSpacing/u);
  element.dispose();
});

test("a scaled element pivots about its centre and follows its size once the layout pass is over", async () => {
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
  const element = styledFakeElement({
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
    x: 50,
    y: 20,
    z: 0
  }, "not inside the layout pass, where it would hide the composition animations started after it");
  await new Promise(resolve => {
    setTimeout(resolve);
  });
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
  const element = styledFakeElement({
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
  const dangerElement = styledFakeElement({
    control: danger,
    elementType: "button"
  });
  const other = control();
  const otherElement = styledFakeElement({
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
  const element = styledFakeElement({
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
  const element = styledFakeElement({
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
  const element = styledFakeElement({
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

test("a property the element's type lacks is left out of its Style, and the rest still applies", () => {
  registerStyleSheet(
    sheet({
      id: "theme.css",
      css: ".quiet { opacity: 0.456; padding: 4px }"
    })
  );
  const target = control();
  const element = styledFakeElement({
    control: target,
    elementType: "font-icon"
  });
  element.setClasses("quiet");
  const style = fake(target).style ?? "";
  assert.doesNotMatch(style, /Property="Opacity"/u, "the property the type lacks is left out");
  assert.match(style, /Property="Padding"/u, "the rest of the rule still applies");
  element.dispose();
  unregisterStyleSheet("theme.css");
});

test("an element that cannot take a changed sheet is reported and keeps its style, and the others restyle", () => {
  registerStyleSheet(
    sheet({
      id: "swapped.svelte",
      css: ".swapped { opacity: 0.2 }"
    })
  );
  const refusing = control();
  const refusingElement = styledFakeElement({
    control: refusing,
    elementType: "border"
  });
  refusingElement.setClasses("swapped");
  const taking = control();
  const takingElement = styledFakeElement({
    control: taking,
    elementType: "text-block"
  });
  takingElement.setClasses("swapped");
  const kept = fake(refusing).style;
  const reports: string[] = [];
  const stopReports = onUiError(report => reports.push(String(report.error)));
  assert.doesNotThrow(() => registerStyleSheet(
    sheet({
      id: "swapped.svelte",
      css: "border.swapped { opacity: 0.123 }\ntext-block.swapped { opacity: 0.3 }"
    })
  ));
  stopReports();
  assert.equal(reports.length, 1, "the element that cannot take it is reported");
  assert.match(reports[0] ?? "", /<border> cannot take the style of swapped\.svelte/u);
  assert.equal(fake(refusing).style, kept, "it keeps the style it had");
  assert.match(fake(taking).style ?? "", /Value="0\.3"/u, "the others take the new sheet");
  refusingElement.dispose();
  takingElement.dispose();
  unregisterStyleSheet("swapped.svelte");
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
  const element = styledFakeElement({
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
  const element = styledFakeElement({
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
  const element = styledFakeElement({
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

test("a width transition starts a storyboard on a change, from a rule or from the style attribute alike", () => {
  registerPropertyGroups(transformGroups());
  registerStyleSheet(
    sheet({
      id: "width-transition.svelte",
      css: ".glide { width: 10px; transition: width 500ms ease-out }"
    })
  );
  const inline = control();
  const inlineElement = styledFakeElement({
    control: inline,
    elementType: "grid"
  });
  inlineElement.setInlineStyle("width: 468px; transition: width 300ms ease-out");
  assert.deepEqual(inline.animations, []);
  inlineElement.setInlineStyle("width: 76px; transition: width 300ms ease-out");
  assert.equal(inline.animations.length, 1);
  assert.match(inline.animations[0] ?? "", /Storyboard\.TargetProperty="Width" EnableDependentAnimation="True"/u);
  const ruled = control();
  const ruledElement = styledFakeElement({
    control: ruled,
    elementType: "grid"
  });
  ruledElement.setClasses("glide");
  ruledElement.setInlineStyle("width: 468px");
  ruledElement.setInlineStyle("width: 76px");
  assert.equal(ruled.animations.length, 1);
  assert.match(ruled.animations[0] ?? "", /Storyboard\.TargetProperty="Width" EnableDependentAnimation="True"/u);
  inlineElement.dispose();
  ruledElement.dispose();
});
