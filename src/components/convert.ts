import type { AttachedInput } from "#src/components/values/values.js";
import { attachedList } from "#src/components/values/values.js";
import { read } from "#src/renderer/host/values/reflect.js";

export { type AppBrushes, type BrushInput, type CollectionInput, type ControlTemplateInput, type DataTemplateInput, type DoubleCollectionInput, type ElementProps, type ElementReferenceInput, type EnumInput, type EventArguments, type FlagsInput, type FontFamilyInput, type GeometryInput, type GlyphInput, type GridLengthInput, type ImageSourceInput, type InputScopeInput, type ItemsPanelTemplateInput, type MediaPlaybackSourceInput, type NullableBooleanInput, type NullableColorInput, type NullableDateInput, type NullableDoubleInput, type NullablePointInput, type NullableRectInput, type NullableTimeSpanInput, type PointCollectionInput, type ResourcesInput, type StyleInput, type UriInput } from "#src/components/convert/input-types.js";
export { cornerRadiusOf, enumValue, gridLengthOf, lowercaseMember, objectInputOf, objectOf, thicknessOf } from "#src/components/convert/members.js";
export { brushOf } from "#src/components/convert/brushes.js";
export { dateInputOf, dateTimeOf, durationOf, keyTimeOf, nullableDateInputOf, nullableDateTimeOf, nullableTimeSpanInputOf, nullableTimeSpanOf, repeatBehaviorOf, timeSpanInputOf, timeSpanOf } from "#src/components/convert/timing.js";
export { collectionOf, doubleCollectionOf, fontWeightOf, inputScopeOf, matrixOf, nullableBooleanOf, nullableColorOf, nullableDoubleOf, nullablePointOf, nullableRectOf, pointCollectionOf, pointOf, rectOf, sizeOf, vector3Of } from "#src/components/convert/structs.js";
export { controlTemplateOf, dataTemplateOf, fontFamilyOf, geometryOf, imageSourceOf, itemsPanelTemplateOf, mediaPlaybackSourceOf, resourcesOf, styleOf, uriOf } from "#src/components/convert/resources.js";

// A prop's value as the bindings take it: the generated components call these
// where a prop is not already the bindings' own type.

export type {
  AttachedInput,
  ColorInput,
  CornerRadiusInput,
  DateInput,
  DurationInput,
  FontWeightInput,
  KeyTimeInput,
  MatrixInput,
  ObjectInput,
  ObjectReferenceInput,
  PointInput,
  RectInput,
  RepeatBehaviorInput,
  SizeInput,
  ThicknessInput,
  TimeSpanInput,
  Vector3Input
} from "./values/values.ts";

export { colorOf, glyphText as glyphOf } from "./values/values.ts";

/** Calls each Owner.set<Property>(control, value) an `attached` prop lists. */
export function setAttached({ control, input }: {
  control: object;
  input: AttachedInput;
}) {
  for (const [owner, property, value] of attachedList(input)) {
    const setter = read(owner, `set${property}`);
    const isFunction = typeof setter === "function";
    if (!isFunction) {
      throw new TypeError(`attached={[Owner, "${property}", …]}: the owner has no set${property}`);
    }

    setter.apply(owner, [control, value]);
  }
}
