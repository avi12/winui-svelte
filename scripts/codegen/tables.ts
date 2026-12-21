import type { TypeName } from "./metadata/winmd.ts";

export { bindingsAfterWinapp, BindingScope, COMPONENT_WINMD, componentWinmds, extraBindings, extraPackages, referenceWinmds } from "#scripts/codegen/tables/winmds.ts";
export { createdCollections, extendedClasses, implementingSubclasses, madeFromProps, narrowedObjectInputs, nonConstructible, renamedEnums, reservedKeys, settledOnFirstLoad, skippedProperties, subclassInterfaceSuffixes, unimplementedEvents, unslottedProperties, unslottedSuffixes, widthHeldWhileOpen } from "#scripts/codegen/tables/members.ts";
export { lateClasses } from "#scripts/codegen/tables/late-classes.ts";
export { attachedAliases, attachedOwners, bindableEvents, hostOwnedBindables, neverBindable, observedProperties } from "#scripts/codegen/tables/bindables.ts";
export { coreClasses, featureClasses, supportClasses } from "#scripts/codegen/tables/classes.ts";
export { ItemsHost, itemsHosted, OverlayHost, overlayHosted } from "#scripts/codegen/tables/hosts.ts";
export { constructedClasses, ENUMS_MODULE, kindOfProperty, kindOfType, nullableKindOfType, numericPrimitives, OFFERED_INPUTS, PropertyKind, supportEnums } from "#scripts/codegen/tables/kinds.ts";
export type { TypeReference } from "#scripts/codegen/tables/kinds.ts";

// What the metadata cannot say, or says too loosely, in one place: the
// generator reads these tables and nothing else decides it.

// Where a component hierarchy starts. Everything below is a component or the
// abstract base one inherits from.
export const rootClasses: TypeName[] = [
  {
    namespace: "Microsoft.UI.Xaml",
    name: "UIElement"
  },
  {
    namespace: "Microsoft.UI.Xaml.Documents",
    name: "TextElement"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls.Primitives",
    name: "FlyoutBase"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Brush"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Geometry"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Transform"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "PathSegment"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "PathFigure"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "GradientStop"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "Transition"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "Timeline"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "Layout"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "KeyboardAccelerator"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "XamlUICommand"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "SystemBackdrop"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Shadow"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "TreeViewNode"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "ImageSource"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "IconSource"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "EasingFunctionBase"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "DoubleKeyFrame"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "ColorKeyFrame"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "ObjectKeyFrame"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "PointKeyFrame"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "KeySpline"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "NavigationTransitionInfo"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Media3D",
    name: "Transform3D"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "Projection"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media",
    name: "CacheMode"
  },
  {
    namespace: "Microsoft.UI.Xaml.Documents",
    name: "ContentLinkProvider"
  },
  // The visual state groups of a control's root element, which a control
  // template would hold: the states, their setters and their triggers.
  {
    namespace: "Microsoft.UI.Xaml",
    name: "VisualStateGroup"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "VisualState"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "VisualTransition"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "SetterBase"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "StateTriggerBase"
  },
  // What a list needs to group its items natively: the source that groups
  // them and the style of a group's header.
  {
    namespace: "Microsoft.UI.Xaml.Data",
    name: "CollectionViewSource"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "GroupStyle"
  },
  // Value objects that are not elements: a swipe control's commands and the
  // list of them, a map's layers and what they hold, a text block's
  // highlights, a rating control's glyphs or images.
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "SwipeItem"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "SwipeItems"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "MapElement"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "MapLayer"
  },
  {
    namespace: "Microsoft.UI.Xaml.Documents",
    name: "TextHighlighter"
  },
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "RatingItemInfo"
  }
];
