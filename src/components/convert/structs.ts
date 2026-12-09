import type { FontWeightInput, MatrixInput, ObjectInput, PointInput, RectInput, SizeInput, Vector3Input } from "#src/components/values/values.js";
import { colorOf, fontWeightNumber, numberList, pointList } from "#src/components/values/values.js";
import type { CollectionInput, DoubleCollectionInput, InputScopeInput, NullableBooleanInput, NullableColorInput, NullableDoubleInput, NullablePointInput, NullableRectInput, PointCollectionInput } from "./input-types.ts";
import { DoubleCollection, InputScope, InputScopeName, InputScopeNameValue, IReference_Boolean, IReference_Double, IReference_Point, IReference_Rect, IVector_Object, PointCollection, PropertyValue } from "#src/components/generated/bindings.js";
import { doubleCollection } from "#src/renderer/host/values/values.js";
import { enumValue } from "./members.ts";
import { objectOf } from "./members.ts";

/** A font weight prop as the bindings' `FontWeight`; throws a `RangeError` for a weight that is none. */
export function fontWeightOf(input: FontWeightInput) {
  const isValue = typeof input === "object";
  if (isValue) {
    return input;
  }

  return { weight: fontWeightNumber(input) };
}

/** A point prop as the bindings' `Point`. */
export function pointOf(input: PointInput) {
  const isValue = "x" in input;
  if (isValue) {
    return input;
  }

  const [x, y] = input;
  return {
    x,
    y
  };
}

/** A size prop as the bindings' `Size`. */
export function sizeOf(input: SizeInput) {
  const isValue = "width" in input;
  if (isValue) {
    return input;
  }

  const [width, height] = input;
  return {
    width,
    height
  };
}

/** A rect prop as the bindings' `Rect`. */
export function rectOf(input: RectInput) {
  const isValue = "width" in input;
  if (isValue) {
    return input;
  }

  const [x, y, width, height] = input;
  return {
    x,
    y,
    width,
    height
  };
}

/** A matrix prop as the bindings' `Matrix`. */
export function matrixOf(input: MatrixInput) {
  const isValue = "m11" in input;
  if (isValue) {
    return input;
  }

  const [m11, m12, m21, m22, offsetX, offsetY] = input;
  return {
    m11,
    m12,
    m21,
    m22,
    offsetX,
    offsetY
  };
}

/** A vector prop as the bindings' `Vector3`. */
export function vector3Of(input: Vector3Input) {
  const isValue = "z" in input;
  if (isValue) {
    return input;
  }

  const [x, y, depth] = input;
  return {
    x,
    y,
    z: depth
  };
}

/** A nullable point prop takes a boxed value. */
export function nullablePointOf(input: NullablePointInput) {
  const isUnset = input === null;
  return isUnset ? null : IReference_Point.from(PropertyValue.createPoint(pointOf(input)));
}

/** A nullable rect prop takes a boxed value. */
export function nullableRectOf(input: NullableRectInput) {
  const isUnset = input === null;
  return isUnset ? null : IReference_Rect.from(PropertyValue.createRect(rectOf(input)));
}

/** A nullable color prop: PropertyValue cannot box a color, so the color is handed on as it is. */
export function nullableColorOf(input: NullableColorInput) {
  const isUnset = input === null;
  return isUnset ? null : colorOf(input);
}

/** A list of points prop as a `PointCollection`; a collection is used as it is. */
export function pointCollectionOf(input: PointCollectionInput) {
  const isCollection = input instanceof PointCollection;
  if (isCollection) {
    return input;
  }

  const points = new PointCollection();
  for (const point of pointList(input)) {
    points.append(pointOf(point));
  }

  return points;
}

/** A list of numbers prop as a `DoubleCollection`; a collection is used as it is. */
export function doubleCollectionOf(input: DoubleCollectionInput) {
  const isCollection = input instanceof DoubleCollection;
  if (isCollection) {
    return input;
  }

  return doubleCollection([...numberList(input)]);
}

function isItemList(input: CollectionInput): input is readonly ObjectInput[] {
  return Array.isArray(input);
}

/** An items source prop as a collection: an array is made one, each item boxed as `objectOf` boxes it. */
export function collectionOf(input: CollectionInput) {
  const isList = isItemList(input);
  if (!isList) {
    return input;
  }

  return IVector_Object.create(input.map(item => objectOf(item)));
}

/** An input scope prop as an `InputScope` holding a name for each member. */
export function inputScopeOf(input: InputScopeInput) {
  const isScope = input instanceof InputScope;
  if (isScope) {
    return input;
  }

  const scope = new InputScope();
  const names = scope.names;
  const hasNames = names !== null;
  if (!hasNames) {
    throw new Error("a new input scope holds no list of names");
  }

  const isList = typeof input === "object";
  const members = isList ? input : [input];
  for (const member of members) {
    names.append(
      new InputScopeName(
        enumValue({
          table: InputScopeNameValue,
          input: member
        })
      )
    );
  }

  return scope;
}

/** A nullable boolean property (ToggleButton.IsChecked) takes a boxed value. */
export function nullableBooleanOf(isOn: NullableBooleanInput) {
  const isUnset = isOn === null;
  return isUnset ? null : IReference_Boolean.from(PropertyValue.createBoolean(isOn));
}

/** A nullable number property (DoubleAnimation.To) takes a boxed value. */
export function nullableDoubleOf(input: NullableDoubleInput) {
  const isUnset = input === null;
  return isUnset ? null : IReference_Double.from(PropertyValue.createDouble(input));
}
