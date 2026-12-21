import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";

// An interface a class implements for the code that derives from it, not for
// the code that uses it.
export const subclassInterfaceSuffixes = ["Protected", "Overrides", "Private", "Factory", "Statics"];

const TEXT_ELEMENT: TypeName = {
  namespace: "Microsoft.UI.Xaml.Documents",
  name: "TextElement"
};

// Events a class declares but WinUI does not implement: subscribing returns
// E_NOTIMPL. By the full name of the class that declares them.
export const unimplementedEvents = new Map<string, string[]>([
  [
    `${TEXT_ELEMENT.namespace}.${TEXT_ELEMENT.name}`,
    ["AccessKeyDisplayDismissed", "AccessKeyDisplayRequested", "AccessKeyInvoked"]
  ]
]);

// The subclasses that do implement those events, each with the class that
// declares them: a Run or a Span has no access key, a Hyperlink does.
export const implementingSubclasses = new Map<string, TypeName>([
  ["Microsoft.UI.Xaml.Documents.Hyperlink", TEXT_ELEMENT]
]);

// A property a component does not take, and why: by its name, or by
// `Class.Name` for the one class that declares it.
export const skippedProperties = new Map<string, string>([
  ["Style", "style is the CSS string of the element; WinUI's Style object is set from the class"],
  ["Setter.Property", "a DependencyProperty handle: the setter's `path` prop names the property instead"],
  ["Setter.Target", "built by the setter's extension from its `target` and `path` props"],
  ["GroupStyle.ContainerStyle", "a group's container takes the class of the list's own item container"],
  ["GroupStyle.HeaderContainerStyle", "a group's header takes the class of the list's own header container"]
]);

// The metadata types these properties Object, but WinUI takes less than any
// value: the input type (src/components/convert/input-types.ts) each prop is narrowed to.
// Every other Object property keeps ObjectInput (a boxed string, number or
// boolean, or an object): content, headers, tool tips, command parameters,
// selected items, data contexts and tags hold whatever the app puts there.
export const narrowedObjectInputs = new Map<string, string>([
  // A collection (or an array, which is made one) of the items a control shows.
  ["itemsSource", "CollectionInput"],
  ["menuItemsSource", "CollectionInput"],
  ["footerMenuItemsSource", "CollectionInput"],
  ["tabItemsSource", "CollectionInput"],
  // A template (DataTemplate, selector or element factory) or a scroll host: a
  // boxed primitive is never one.
  ["itemTemplate", "ObjectReferenceInput"],
  ["scrollOwner", "ObjectReferenceInput"],
  // RelativePanel places an element by another element, or by its name.
  ["relativePanelLeftOf", "ElementReferenceInput"],
  ["relativePanelAbove", "ElementReferenceInput"],
  ["relativePanelRightOf", "ElementReferenceInput"],
  ["relativePanelBelow", "ElementReferenceInput"],
  ["relativePanelAlignHorizontalCenterWith", "ElementReferenceInput"],
  ["relativePanelAlignVerticalCenterWith", "ElementReferenceInput"],
  ["relativePanelAlignLeftWith", "ElementReferenceInput"],
  ["relativePanelAlignTopWith", "ElementReferenceInput"],
  ["relativePanelAlignRightWith", "ElementReferenceInput"],
  ["relativePanelAlignBottomWith", "ElementReferenceInput"]
]);

// A component with props the metadata cannot give (Grid's columns and rows
// and a text highlighter's ranges are read-only collections):
// src/components/extensions/<kebab-name>.ts exports `<Name>Extras` (the props)
// and `link<Name>Extras(control, props, link)`, which the generated level mixes
// in.
export const extendedClasses = new Set(["Grid", "TextHighlighter"]);

// Classes whose template animates a state's own storyboard (not only the
// transitions between states), so the first frame would show the animation
// to the props it was made with: ToggleSwitch's On state fades its colours in.
// Their first states are put at their end once the control has loaded
// (src/components/settled-states.ts).
export const settledOnFirstLoad = new Set(["ToggleSwitch"]);

// Classes that shrink while their drop-down is open, because the face that sized
// them is emptied, so WinUI places the list for the shrunk box: their width is
// held while open (src/components/held-width.ts).
export const widthHeldWhileOpen = new Set(["ComboBox"]);

// Properties markup does not fill with a snippet, though their type would let
// it (the slot rule in model.ts takes every settable property typed as a
// control or Object, and every collection of them, as one a <property>
// element fills): what holds the app's data or the control's state rather
// than something shown, and what points at a control placed elsewhere.
export const unslottedProperties = new Set([
  "Tag",
  "DataContext",
  "SelectedItem",
  "SelectedValue",
  "SelectedItems",
  "SectionHeaders",
  "SectionsInView",
  "PlacementTarget",
  "Target",
  "SemanticZoomOwner",
  "OverflowContentTarget",
  "Source",
  "View",
  "ScrollOwner",
  "SourceElement"
]);

// The same of a whole family, by the end of the name: a command's parameter,
// an items source, a template.
export const unslottedSuffixes = ["CommandParameter", "ItemsSource", "Template"];

// Settable collection properties that WinUI leaves null until the app gives
// them one (a panel's ChildrenTransitions), by the name of the property, with
// the class that is made for it. The component takes a snippet prop in place
// of the property, and renders it in a <property> element that names that
// class's tag: the renderer makes the collection when the property holds none,
// and the components that fit its items (the transitions) register the class,
// so an app bundles it only when it uses one.
const TRANSITION_COLLECTION: TypeName = {
  namespace: "Microsoft.UI.Xaml.Media.Animation",
  name: "TransitionCollection"
};

export const createdCollections = new Map<string, TypeName>([
  ["Transitions", TRANSITION_COLLECTION],
  ["ChildTransitions", TRANSITION_COLLECTION],
  ["ChildrenTransitions", TRANSITION_COLLECTION],
  ["ContentTransitions", TRANSITION_COLLECTION],
  ["ItemContainerTransitions", TRANSITION_COLLECTION],
  ["HeaderTransitions", TRANSITION_COLLECTION],
  ["FooterTransitions", TRANSITION_COLLECTION]
]);

// The classes a component makes from a string prop (a grid's `rows` and
// `columns` lists), by the component's name: it registers them beside its own,
// so the renderer finds them and an app bundles them only with the component.
export const madeFromProps = new Map<string, TypeName[]>([
  ["Grid", [
    {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "ColumnDefinition"
    },
    {
      namespace: "Microsoft.UI.Xaml.Controls",
      name: "RowDefinition"
    }
  ]]
]);

// A property that has its own props `children`, `class`, `style` or
// `attached`, which every component takes.
export const reservedKeys = new Set(["children", "class", "style", "attached"]);

// A class WinUI activates but the generator leaves out, and why. Filled from
// the mount test: a control the test cannot construct on its own.
// An enum whose WinUI name is a name the language already has, as it is
// exported from winui-svelte/enums: importing `Symbol` would hide the global
// one in the app's module.
export const renamedEnums = new Map<string, string>([
  ["Symbol", "SymbolGlyph"]
]);

export const nonConstructible = new Map<string, string>([
  [
    "Microsoft.UI.Xaml.Controls.SwapChainBackgroundPanel",
    "the UWP panel WinUI 3 keeps for compatibility, bound and mounted: it refuses Opacity, Width, Height, MinWidth, "
    + "MaxWidth, MinHeight, MaxHeight and Margin (0x80004005) and is allowed only as the application's root visual or "
    + "inside a Page, so it cannot be placed in a panel like every other component; SwapChainPanel is its replacement"
  ],
  [
    "Microsoft.UI.Xaml.Controls.Primitives.PivotHeaderItem",
    "covered by Pivot: WinUI makes it only inside a Pivot, as the header of a PivotItem (constructing it fails with "
    + "E_NOINTERFACE), so a header is styled with the `header` snippet of PivotItem"
  ]
]);
