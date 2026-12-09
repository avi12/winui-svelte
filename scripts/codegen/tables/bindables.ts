import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";

// A property whose value changes by the user raises an event; the property
// is then $bindable(). The rule `<Property>Changed` finds the regular ones;
// these are the irregular, each listing the events that say the value
// changed. An event the class does not have is left out.
export const bindableEvents = new Map<string, string[]>([
  ["IsOn", ["Toggled"]],
  ["SelectedIndex", ["SelectionChanged"]],
  ["SelectedItem", ["SelectionChanged"]],
  ["SelectedValue", ["SelectionChanged"]],
  ["SelectionStart", ["SelectionChanged"]],
  ["SelectionLength", ["SelectionChanged"]],
  ["IsChecked", ["Checked", "Unchecked", "Indeterminate"]],
  ["IsDropDownOpen", ["DropDownOpened", "DropDownClosed"]],
  ["IsExpanded", ["Expanding", "Collapsed"]],
  ["IsOpen", ["Opened", "Closed"]],
  ["IsPaneOpen", ["PaneOpened", "PaneClosed"]]
]);

// A property the rule would make bindable but is not the control's to give
// back: the data context is pushed down by the owner, and its change event
// also fires when an ancestor's changes; IsEnabled is the effective value, so
// a disabled parent would write false into an enabled child for good.
export const neverBindable = new Set(["DataContext", "IsEnabled"]);

// Read-only state a control exposes one-way, as a bindable prop the control
// writes and the app only reads: `Class.Property`, each with the events that
// say it changed (an event the class does not have is left out). Not the
// regular `<Property>Changed` rule: the base classes (FrameworkElement's
// ActualTheme, ActualWidth) would put the subscription in every component.
export const observedProperties = new Map<string, string[]>([
  ["NavigationView.DisplayMode", ["DisplayModeChanged"]],
  ["Frame.CanGoBack", ["Navigated"]],
  ["Frame.CanGoForward", ["Navigated"]],
  ["Frame.BackStackDepth", ["Navigated"]],
  ["ScrollViewer.HorizontalOffset", ["ViewChanged"]],
  ["ScrollViewer.VerticalOffset", ["ViewChanged"]],
  ["ScrollViewer.ZoomFactor", ["ViewChanged"]],
  ["ScrollView.HorizontalOffset", ["ViewChanged"]],
  ["ScrollView.VerticalOffset", ["ViewChanged"]],
  ["ScrollView.ZoomFactor", ["ViewChanged"]],
  ["ScrollView.ExtentWidth", ["ExtentChanged"]],
  ["ScrollView.ExtentHeight", ["ExtentChanged"]],
  ["ScrollView.State", ["StateChanged"]],
  ["ScrollPresenter.State", ["StateChanged"]],
  ["Popup.ActualPlacement", ["ActualPlacementChanged"]],
  ["TwoPaneView.Mode", ["ModeChanged"]],
  ["TextBlock.IsTextTrimmed", ["IsTextTrimmedChanged"]],
  ["RichTextBlock.IsTextTrimmed", ["IsTextTrimmedChanged"]],
  ["RichTextBlockOverflow.IsTextTrimmed", ["IsTextTrimmedChanged"]]
]);

// A property the rule would make bindable but whose items host keeps in step
// with the app's keys itself (`selectedKey`): TreeView.SelectedItem holds the
// control's own nodes, and two-way binding it undoes the host's selection.
export const hostOwnedBindables = new Map<string, string[]>([
  ["TreeView", ["SelectedItem"]]
]);

// Classes whose static Set<Name>(element, value) methods are attached
// properties, each as a prop named by the prefix and the property: gridRow,
// automationName, toolTip. A property that starts with the prefix already
// keeps its own name (AutomationId is automationId, not automationAutomationId).
// `slots` names the properties (as WinUI does) whose value is a control, so a
// snippet of that name fills them as it fills a property: the tool tip a
// ToolTipService sets. The others point at a control placed elsewhere or hold
// data. FlyoutBase.AttachedFlyout is left to the `attached` prop
// (`attached={[FlyoutBase, "AttachedFlyout", flyout]}`): as a prop of every
// framework element it puts FlyoutBase, a binding module of its own, and a
// snippet block in every component, which the one-Button bundle budget
// (scripts/pack/bundle/treeshake.test.ts) cannot take.
export const attachedOwners: {
  owner: TypeName;
  prefix: string;
  slots?: string[];
}[] = [
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "Grid"
    },
    prefix: "grid"
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "Canvas"
    },
    prefix: "canvas"
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "RelativePanel"
    },
    prefix: "relativePanel"
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "VariableSizedWrapGrid"
    },
    prefix: "variableSizedWrapGrid"
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "ScrollViewer"
    },
    prefix: "scrollViewer"
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "ToolTipService"
    },
    prefix: "toolTip",
    slots: ["ToolTip"]
  },
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Automation",
      name: "AutomationProperties"
    },
    prefix: "automation"
  },
  // The target of an animation: storyboardTarget, storyboardTargetName and
  // storyboardTargetProperty, on every timeline.
  {
    owner: {
      namespace: "Microsoft.UI.Xaml.Media.Animation",
      name: "Storyboard"
    },
    prefix: "storyboard"
  }
];

// Props that name an attached property the way the IDE frameworks
// (intellij-svelte, vscode-svelte) name their accessibility contract: `label`
// is the accessible name, `helpText` what is said after it (not `description`,
// which TextBox, ComboBox and others already have), `live` how
// urgently a change is spoken ("off", "polite" or "assertive"). Each is the
// same setter as the attached property it stands for, so both spellings work
// and the audit sees either, and the attached property's own prop wins when both
// are given; `isLowercase` lets an enum prop take its member
// names in lowercase.
export const attachedAliases = new Map<string, {
  alias: string;
  documentation: string;
  isLowercase?: boolean;
}>([
  ["automationName", {
    alias: "label",
    documentation: "The accessible name a screen reader says, without the role: `label=\"Recent chats\"`, not \"Recent chats button\". The same as `automationName`."
  }],
  ["automationHelpText", {
    alias: "helpText",
    documentation: "What a screen reader says after the name. The same as `automationHelpText`."
  }],
  ["automationLiveSetting", {
    alias: "live",
    documentation: "How urgently a screen reader speaks a change of the element: `\"polite\"` waits for the user, `\"assertive\"` interrupts, `\"off\"` says nothing. The same as `automationLiveSetting`.",
    isLowercase: true
  }]
]);
