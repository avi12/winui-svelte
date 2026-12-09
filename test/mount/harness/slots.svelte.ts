import type { Failure } from "#test/mount/mount-report.ts";
import SlotsFixture from "#test/components/Slots.fixture.svelte";
import { unboxObject } from "@microsoft/dynwinrt";
import * as bindings from "#src/components/generated/bindings.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { mountControl } from "#src/renderer/host/mount.svelte.js";
import { call, isRecord, read, vectorOf } from "#src/renderer/host/values/reflect.js";
import { attachedValue } from "#test/mount/harness/samples.svelte.ts";

// What the slots fixture's control of one name holds when the check runs.
interface SlotExpectation {
  name: string;
  what: string;
  isMet: (control: object) => boolean;
}

export function sizeOf({ control, property }: {
  control: object;
  property: string;
}) {
  return read(vectorOf(read(control, property)), "size");
}

function menuItemCountOf(button: object) {
  const flyout = read(button, "flyout");
  const menu = isRecord(flyout) ? bindings.projectAs(flyout, bindings.MenuFlyout) : null;
  return menu?.items?.size ?? 0;
}

// The panel's first visual state group as "group/state/triggers/setters".
function stateSummaryOf(control: NativeValue) {
  const groups = vectorOf(call(bindings.VisualStateManager, "getVisualStateGroups", control));
  const group = call(groups, "getAt", 0);
  const state = call(vectorOf(read(group, "states")), "getAt", 0);
  const sizes = ["stateTriggers", "setters"].map(property => String(read(read(state, property), "size")));
  return [read(group, "name"), read(state, "name"), ...sizes].join("/");
}

function highlightRangeCountOf(textBlock: object) {
  const highlighters = vectorOf(read(textBlock, "textHighlighters"));
  const isOne = read(highlighters, "size") === 1;
  return isOne ? read(read(call(highlighters, "getAt", 0), "ranges"), "size") : 0;
}

function pageLabelOf(navigator: object) {
  const page = bindings.projectAs(read(navigator, "content"), bindings.TextBlock);
  return page.text;
}

function stopCountOf(border: object) {
  const brush = bindings.projectAs(read(border, "background"), bindings.LinearGradientBrush);
  return brush.gradientStops.size;
}

function firstRootChildCountOf(tree: object) {
  const first = bindings.projectAs(call(read(tree, "rootNodes"), "getAt", 0), bindings.TreeViewNode);
  return first.children?.size ?? 0;
}

const slotsAtFirst: SlotExpectation[] = [
  {
    name: "comboBox",
    what: "the items written with {#each} are the combo box's items",
    isMet: control => sizeOf({
      control,
      property: "items"
    }) === 2
  },
  {
    name: "gradientBorder",
    what: "a brush in the background snippet holds its stops",
    isMet: control => stopCountOf(control) === 2
  },
  {
    name: "rotatedBorder",
    what: "a transform in the renderTransform snippet is the render transform",
    isMet: control => bindings.projectAs(read(control, "renderTransform"), bindings.RotateTransform).angle === 45
  },
  {
    name: "transitionPanel",
    what: "transitions in the childrenTransitions and transitions snippets fill collections made for the null properties",
    isMet: control => sizeOf({
      control,
      property: "childrenTransitions"
    }) === 2 && sizeOf({
      control,
      property: "transitions"
    }) === 1
  },
  {
    name: "navigator",
    what: "the navigator shows the page it was navigated to",
    isMet: control => pageLabelOf(control) === "First"
  },
  {
    name: "readyNavigator",
    what: "a page navigated to from onReady, while the control is being attached, is shown",
    isMet: control => pageLabelOf(control) === "Ready"
  },
  {
    name: "storyboard",
    what: "the animation is a child of the storyboard, which no panel holds",
    isMet: control => sizeOf({
      control,
      property: "children"
    }) === 1
  },
  {
    name: "splitView",
    what: "the pane snippet fills Pane, the children Content",
    isMet: control => isRecord(read(control, "pane")) && isRecord(read(control, "content"))
  },
  {
    name: "commandBar",
    what: "the children are the primary commands, an empty snippet adds no secondary one",
    isMet: control => sizeOf({
      control,
      property: "primaryCommands"
    }) === 1 && sizeOf({
      control,
      property: "secondaryCommands"
    }) === 0
  },
  {
    name: "navigationView",
    what: "the menuItems snippet fills MenuItems",
    isMet: control => sizeOf({
      control,
      property: "menuItems"
    }) === 1
  },
  {
    name: "textBlock",
    what: "text and an inline element are the inlines, spaced as a browser shows them",
    isMet: control => read(control, "text") === "Hello bold world"
  },
  {
    name: "button",
    what: "the flyout snippet fills Flyout, the flyout's children its items",
    isMet: control => menuItemCountOf(control) === 2
  },
  {
    name: "flyout",
    what: "a flyout among a panel's children is closed while open is false",
    isMet: control => read(control, "isOpen") === false
  },
  {
    name: "dialog",
    what: "a dialog among a panel's children holds its text as content",
    isMet: control => unboxObject(read(control, "content")) === "Sure?"
  },
  {
    name: "toggleSwitch",
    what: "the children are the header",
    isMet: control => unboxObject(read(control, "header")) === "Wi-Fi"
  },
  {
    name: "richTextBlock",
    what: "a paragraph is a block, a control in it an InlineUIContainer",
    isMet: control => sizeOf({
      control,
      property: "blocks"
    }) === 1
  },
  {
    name: "swipeControl",
    what: "the leftItems snippet fills LeftItems with the swipe items written in it",
    isMet: control => sizeOf({
      control,
      property: "leftItems"
    }) === 2
  },
  {
    name: "highlightedText",
    what: "the textHighlighters snippet adds a highlighter that holds its range",
    isMet: control => highlightRangeCountOf(control) === 1
  },
  {
    name: "ratingControl",
    what: "the itemInfo snippet fills ItemInfo",
    isMet: control => isRecord(read(control, "itemInfo"))
  },
  {
    name: "tipButton",
    what: "the toolTip snippet is the tool tip",
    isMet: control => isRecord(
      attachedValue({
        owner: "ToolTipService",
        setter: "setToolTip",
        control
      })
    )
  },
  {
    name: "groupedList",
    what: "the groupStyle snippet adds its group style to the list",
    isMet: control => sizeOf({
      control,
      property: "groupStyle"
    }) === 1
  },
  {
    name: "stateGrid",
    what: "VisualStateGroups fills the panel's visual state groups with a named group, state, trigger and setter",
    isMet: control => stateSummaryOf(control) === "Sizes/Wide/1/1"
  },
  {
    name: "mapControl",
    what: "the layers snippet adds its layer to the map",
    isMet: control => sizeOf({
      control,
      property: "layers"
    }) === 1
  },
  {
    name: "treeView",
    what: "the items are the root nodes, and an expanded key has its children made",
    isMet: control => sizeOf({
      control,
      property: "rootNodes"
    }) === 1 && firstRootChildCountOf(control) === 1
  }
];

const slotsWhenShown: SlotExpectation[] = [
  {
    name: "navigator",
    what: "a second navigation replaces the page in the control",
    isMet: control => pageLabelOf(control) === "Second"
  },
  {
    name: "flyout",
    what: "a flyout asked to open before its element is on screen waits for it instead of failing",
    isMet: control => read(control, "isOpen") === false
  },
  {
    name: "comboBox",
    what: "an item added by a block is an item",
    isMet: control => sizeOf({
      control,
      property: "items"
    }) === 3
  },
  {
    name: "commandBar",
    what: "a command the snippet adds is a secondary command",
    isMet: control => sizeOf({
      control,
      property: "secondaryCommands"
    }) === 1
  },
  {
    name: "navigationView",
    what: "an item the snippet adds is a menu item",
    isMet: control => sizeOf({
      control,
      property: "menuItems"
    }) === 2
  },
  {
    name: "treeView",
    what: "an item added to the items is a root node, the others stay",
    isMet: control => sizeOf({
      control,
      property: "rootNodes"
    }) === 2 && firstRootChildCountOf(control) === 1
  }
];

function unmetSlots({ controls, expectations }: {
  controls: ReadonlyMap<string, object>;
  expectations: SlotExpectation[];
}) {
  return expectations.filter(expectation => {
    const control = controls.get(expectation.name);
    return control === undefined || !expectation.isMet(control);
  });
}

// Children and snippet props through the renderer: each fills the property
// it stands for, and what a snippet stops rendering leaves it again.
export function checkSlotsThroughRenderer(failures: Failure[]) {
  const controls = new Map<string, object>();
  const phases: {
    isShown: boolean;
    expectations: SlotExpectation[];
  }[] = [
    {
      isShown: false,
      expectations: slotsAtFirst
    },
    {
      isShown: true,
      expectations: slotsWhenShown
    },
    {
      isShown: false,
      expectations: slotsAtFirst
    }
  ];
  try {
    const mounted = mountControl({
      component: SlotsFixture,
      props: {
        isShown: false,
        onFound({ name, native }: {
          name: string;
          native: object;
        }) {
          controls.set(name, native);
        }
      }
    });
    for (const { isShown, expectations } of phases) {
      mounted.set({ isShown });
      for (const unmet of unmetSlots({
        controls,
        expectations
      })) {
        failures.push({
          name: `behaviour: slots of ${unmet.name}`,
          step: isShown ? "shown" : "hidden",
          message: unmet.what
        });
      }
    }

    mounted.unmount();
  } catch (error) {
    failures.push({
      name: "behaviour: slots through the renderer",
      step: "mount",
      message: error instanceof Error ? String(error.stack) : String(error)
    });
  }
}
