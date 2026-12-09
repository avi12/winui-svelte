import { PropertyKind } from "#scripts/codegen/tables.ts";

// What each kind of value is written through, and the type its prop takes.
// `readBack` is what a bindable prop reads the control's value through, when
// the bindings' type is not the one the app writes.
export interface Converter {
  convert: string;
  inputType: string;
  readBack?: string;
  // The conversion also takes the control and the prop's name (a Style prop
  // finds the element it styles by them).
  isOwned?: boolean;
  // The conversion boxes into an IReference, which the property takes but does
  // not read back as, so it is written by assignment.
  isBoxed?: boolean;
}

const DURATION: Converter = {
  convert: "durationOf",
  inputType: "DurationInput"
};

const TIME_SPAN: Converter = {
  convert: "timeSpanOf",
  inputType: "TimeSpanInput",
  readBack: "timeSpanInputOf"
};

const DATE_TIME: Converter = {
  convert: "dateTimeOf",
  inputType: "DateInput",
  readBack: "dateInputOf"
};

export const converters = new Map<PropertyKind, Converter>([
  [PropertyKind.DURATION, DURATION],
  [PropertyKind.TIME_SPAN, TIME_SPAN],
  [PropertyKind.KEY_TIME, {
    convert: "keyTimeOf",
    inputType: "KeyTimeInput"
  }],
  [PropertyKind.REPEAT_BEHAVIOR, {
    convert: "repeatBehaviorOf",
    inputType: "RepeatBehaviorInput"
  }],
  [PropertyKind.FONT_WEIGHT, {
    convert: "fontWeightOf",
    inputType: "FontWeightInput"
  }],
  [PropertyKind.POINT, {
    convert: "pointOf",
    inputType: "PointInput"
  }],
  [PropertyKind.SIZE, {
    convert: "sizeOf",
    inputType: "SizeInput"
  }],
  [PropertyKind.RECT, {
    convert: "rectOf",
    inputType: "RectInput"
  }],
  [PropertyKind.MATRIX, {
    convert: "matrixOf",
    inputType: "MatrixInput"
  }],
  [PropertyKind.VECTOR3, {
    convert: "vector3Of",
    inputType: "Vector3Input"
  }],
  [PropertyKind.DATE_TIME, DATE_TIME],
  [PropertyKind.POINT_COLLECTION, {
    convert: "pointCollectionOf",
    inputType: "PointCollectionInput"
  }],
  [PropertyKind.DOUBLE_COLLECTION, {
    convert: "doubleCollectionOf",
    inputType: "DoubleCollectionInput"
  }],
  [PropertyKind.INPUT_SCOPE, {
    convert: "inputScopeOf",
    inputType: "InputScopeInput"
  }],
  [PropertyKind.GEOMETRY, {
    convert: "geometryOf",
    inputType: "GeometryInput"
  }],
  [PropertyKind.CONTROL_TEMPLATE, {
    convert: "controlTemplateOf",
    inputType: "ControlTemplateInput"
  }],
  [PropertyKind.DATA_TEMPLATE, {
    convert: "dataTemplateOf",
    inputType: "DataTemplateInput"
  }],
  [PropertyKind.ITEMS_PANEL_TEMPLATE, {
    convert: "itemsPanelTemplateOf",
    inputType: "ItemsPanelTemplateInput"
  }],
  [PropertyKind.STYLE, {
    convert: "styleOf",
    inputType: "StyleInput",
    isOwned: true
  }],
  [PropertyKind.RESOURCE_DICTIONARY, {
    convert: "resourcesOf",
    inputType: "ResourcesInput"
  }],
  [PropertyKind.NULLABLE_TIME_SPAN, {
    convert: "nullableTimeSpanOf",
    inputType: "NullableTimeSpanInput",
    isBoxed: true,
    readBack: "nullableTimeSpanInputOf"
  }],
  [PropertyKind.NULLABLE_DATE_TIME, {
    convert: "nullableDateTimeOf",
    inputType: "NullableDateInput",
    isBoxed: true,
    readBack: "nullableDateInputOf"
  }],
  [PropertyKind.NULLABLE_POINT, {
    convert: "nullablePointOf",
    inputType: "NullablePointInput",
    isBoxed: true
  }],
  [PropertyKind.NULLABLE_RECT, {
    convert: "nullableRectOf",
    inputType: "NullableRectInput",
    isBoxed: true
  }],
  [PropertyKind.NULLABLE_COLOR, {
    convert: "nullableColorOf",
    inputType: "NullableColorInput",
    isBoxed: true
  }],
  [PropertyKind.THICKNESS, {
    convert: "thicknessOf",
    inputType: "ThicknessInput"
  }],
  [PropertyKind.CORNER_RADIUS, {
    convert: "cornerRadiusOf",
    inputType: "CornerRadiusInput"
  }],
  [PropertyKind.GRID_LENGTH, {
    convert: "gridLengthOf",
    inputType: "GridLengthInput"
  }],
  [PropertyKind.BRUSH, {
    convert: "brushOf",
    inputType: "BrushInput"
  }],
  [PropertyKind.COLOR, {
    convert: "colorOf",
    inputType: "ColorInput"
  }],
  [PropertyKind.IMAGE_SOURCE, {
    convert: "imageSourceOf",
    inputType: "ImageSourceInput"
  }],
  [PropertyKind.MEDIA_PLAYBACK_SOURCE, {
    convert: "mediaPlaybackSourceOf",
    inputType: "MediaPlaybackSourceInput"
  }],
  [PropertyKind.FONT_FAMILY, {
    convert: "fontFamilyOf",
    inputType: "FontFamilyInput"
  }],
  [PropertyKind.GLYPH, {
    convert: "glyphOf",
    inputType: "GlyphInput"
  }],
  [PropertyKind.URI, {
    convert: "uriOf",
    inputType: "UriInput"
  }],
  [PropertyKind.NULLABLE_BOOLEAN, {
    convert: "nullableBooleanOf",
    inputType: "NullableBooleanInput",
    isBoxed: true
  }],
  [PropertyKind.NULLABLE_DOUBLE, {
    convert: "nullableDoubleOf",
    inputType: "NullableDoubleInput",
    isBoxed: true
  }],
  [PropertyKind.OBJECT, {
    convert: "objectOf",
    inputType: "ObjectInput",
    readBack: "objectInputOf"
  }]
]);

export const plainTypes = new Map<PropertyKind, string>([
  [PropertyKind.BOOLEAN, "boolean"],
  [PropertyKind.NUMBER, "number"],
  [PropertyKind.STRING, "string"]
]);
