import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";

// Enums the conversions and the hand-written components use, which arrive in
// the bindings with the classes that name them (ColumnDefinition and
// GridUnitType, KeyRoutedEventArgs and VirtualKey, MicaBackdrop and MicaKind).
export const supportEnums: TypeName[] = [
  {
    namespace: "Microsoft.UI.Xaml",
    name: "GridUnitType"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "DurationType"
  },
  {
    namespace: "Microsoft.UI.Xaml.Media.Animation",
    name: "RepeatBehaviorType"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "InputScopeNameValue"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "FocusState"
  },
  {
    namespace: "Microsoft.UI.Xaml.Input",
    name: "FocusNavigationDirection"
  },
  {
    namespace: "Microsoft.UI.Xaml",
    name: "WindowActivationState"
  },
  {
    namespace: "Microsoft.UI.Windowing",
    name: "DisplayAreaFallback"
  },
  {
    namespace: "Microsoft.UI.Composition.SystemBackdrops",
    name: "MicaKind"
  },
  {
    namespace: "Windows.System",
    name: "VirtualKey"
  },
  // What a ContentDialog answers (src/components/hand-written/overlay).
  {
    namespace: "Microsoft.UI.Xaml.Controls",
    name: "ContentDialogResult"
  }
];

// How a property's value is written, by the type it holds.
export const PropertyKind = {
  BOOLEAN: "boolean",
  NUMBER: "number",
  STRING: "string",
  ENUM: "enum",
  // An enum whose members are bits (FlagsAttribute): a list of names combines them.
  FLAGS: "flags",
  THICKNESS: "thickness",
  CORNER_RADIUS: "cornerRadius",
  GRID_LENGTH: "gridLength",
  BRUSH: "brush",
  COLOR: "color",
  IMAGE_SOURCE: "imageSource",
  FONT_FAMILY: "fontFamily",
  GLYPH: "glyph",
  URI: "uri",
  DURATION: "duration",
  TIME_SPAN: "timeSpan",
  KEY_TIME: "keyTime",
  REPEAT_BEHAVIOR: "repeatBehavior",
  FONT_WEIGHT: "fontWeight",
  POINT: "point",
  SIZE: "size",
  RECT: "rect",
  MATRIX: "matrix",
  VECTOR3: "vector3",
  DATE_TIME: "dateTime",
  POINT_COLLECTION: "pointCollection",
  DOUBLE_COLLECTION: "doubleCollection",
  INPUT_SCOPE: "inputScope",
  GEOMETRY: "geometry",
  CONTROL_TEMPLATE: "controlTemplate",
  DATA_TEMPLATE: "dataTemplate",
  ITEMS_PANEL_TEMPLATE: "itemsPanelTemplate",
  STYLE: "style",
  RESOURCE_DICTIONARY: "resourceDictionary",
  NULLABLE_BOOLEAN: "nullableBoolean",
  NULLABLE_DOUBLE: "nullableDouble",
  NULLABLE_TIME_SPAN: "nullableTimeSpan",
  NULLABLE_DATE_TIME: "nullableDateTime",
  NULLABLE_POINT: "nullablePoint",
  NULLABLE_RECT: "nullableRect",
  NULLABLE_COLOR: "nullableColor",
  MEDIA_PLAYBACK_SOURCE: "mediaPlaybackSource",
  OBJECT: "object",
  PASSTHROUGH: "passthrough"
} as const;

export type PropertyKind = (typeof PropertyKind)[keyof typeof PropertyKind];

// By "Type.Property", ahead of the type: a string that is also written as a code point.
export const kindOfProperty = new Map<string, PropertyKind>([
  ["FontIcon.Glyph", PropertyKind.GLYPH],
  ["FontIconSource.Glyph", PropertyKind.GLYPH]
]);

// By the full name of the type; anything else a value or a class is handed
// on as the bindings type it.
export const kindOfType = new Map<string, PropertyKind>([
  ["Microsoft.UI.Xaml.Thickness", PropertyKind.THICKNESS],
  ["Microsoft.UI.Xaml.CornerRadius", PropertyKind.CORNER_RADIUS],
  ["Microsoft.UI.Xaml.GridLength", PropertyKind.GRID_LENGTH],
  ["Microsoft.UI.Xaml.Media.Brush", PropertyKind.BRUSH],
  ["Windows.UI.Color", PropertyKind.COLOR],
  ["Microsoft.UI.Xaml.Media.ImageSource", PropertyKind.IMAGE_SOURCE],
  ["Windows.Media.Playback.IMediaPlaybackSource", PropertyKind.MEDIA_PLAYBACK_SOURCE],
  ["Microsoft.UI.Xaml.Media.FontFamily", PropertyKind.FONT_FAMILY],
  ["Windows.Foundation.Uri", PropertyKind.URI],
  ["Microsoft.UI.Xaml.Duration", PropertyKind.DURATION],
  ["Windows.Foundation.TimeSpan", PropertyKind.TIME_SPAN],
  ["Microsoft.UI.Xaml.Media.Animation.KeyTime", PropertyKind.KEY_TIME],
  ["Microsoft.UI.Xaml.Media.Animation.RepeatBehavior", PropertyKind.REPEAT_BEHAVIOR],
  ["Windows.UI.Text.FontWeight", PropertyKind.FONT_WEIGHT],
  ["Windows.Foundation.Point", PropertyKind.POINT],
  ["Windows.Foundation.Size", PropertyKind.SIZE],
  ["Windows.Foundation.Rect", PropertyKind.RECT],
  ["Microsoft.UI.Xaml.Media.Matrix", PropertyKind.MATRIX],
  ["Windows.Foundation.Numerics.Vector3", PropertyKind.VECTOR3],
  ["Windows.Foundation.DateTime", PropertyKind.DATE_TIME],
  ["Microsoft.UI.Xaml.Media.PointCollection", PropertyKind.POINT_COLLECTION],
  ["Microsoft.UI.Xaml.Media.DoubleCollection", PropertyKind.DOUBLE_COLLECTION],
  ["Microsoft.UI.Xaml.Input.InputScope", PropertyKind.INPUT_SCOPE],
  ["Microsoft.UI.Xaml.Media.Geometry", PropertyKind.GEOMETRY],
  ["Microsoft.UI.Xaml.Controls.ControlTemplate", PropertyKind.CONTROL_TEMPLATE],
  ["Microsoft.UI.Xaml.DataTemplate", PropertyKind.DATA_TEMPLATE],
  ["Microsoft.UI.Xaml.Controls.ItemsPanelTemplate", PropertyKind.ITEMS_PANEL_TEMPLATE],
  ["Microsoft.UI.Xaml.Style", PropertyKind.STYLE],
  ["Microsoft.UI.Xaml.ResourceDictionary", PropertyKind.RESOURCE_DICTIONARY]
]);

// The same for a value the metadata types IReference<T> (null when unset), by
// the full name of T.
export const nullableKindOfType = new Map<string, PropertyKind>([
  ["Windows.Foundation.TimeSpan", PropertyKind.NULLABLE_TIME_SPAN],
  ["Windows.Foundation.DateTime", PropertyKind.NULLABLE_DATE_TIME],
  ["Windows.Foundation.Point", PropertyKind.NULLABLE_POINT],
  ["Windows.Foundation.Rect", PropertyKind.NULLABLE_RECT],
  ["Windows.UI.Color", PropertyKind.NULLABLE_COLOR]
]);

export const numericPrimitives = new Set(["SByte", "Byte", "Int16", "UInt16", "Int32", "UInt32", "Single", "Double"]);

// Classes WinUI only accepts made ready (src/components/constructed.ts): the
// component reads these props once, when the control is made, and the helper
// makes the control from them. By class name: the helper, the interface of
// the props, and the props.
export const constructedClasses = new Map<string, {
  helper: string;
  props: string;
  keys: string[];
  // Whether the helper makes the control from XAML and needs the class's XAML name.
  isMadeByXaml: boolean;
}>([
  ["VisualState", {
    helper: "namedByXaml",
    props: "NamedProps",
    keys: ["name"],
    isMadeByXaml: true
  }],
  ["VisualStateGroup", {
    helper: "namedByXaml",
    props: "NamedProps",
    keys: ["name"],
    isMadeByXaml: true
  }],
  ["Setter", {
    helper: "setterAt",
    props: "SetterTargetProps",
    keys: ["target", "path"],
    isMadeByXaml: false
  }]
]);

export type TypeReference = string | {
  module: string;
  name: string;
};

const PACKAGE_MODULE = "winui-svelte/components";

/** The module that exports each enum, with the union of its member names. */
export const ENUMS_MODULE = "winui-svelte/enums";

// The input types whose names the editor can offer for an attribute, with what else each takes
export const OFFERED_INPUTS = new Map<string, TypeReference[]>([
  ["GlyphInput", [
    {
      module: PACKAGE_MODULE,
      name: "FluentGlyphName"
    },
    "string",
    "number",
    "number[]"
  ]],
  ["FontFamilyInput", [
    {
      module: PACKAGE_MODULE,
      name: "FontFamilyName"
    },
    "string"
  ]]
]);
