import { camelCase, gridLength, isNumeric, kebabCase, pascalCase, splitList, thicknessSides } from "#src/renderer/tree/markup.js";
import { gridLengths, HOST_TAG, isControlClass, registeredClassHandler, registeredControl, thicknessProperties } from "./registry.ts";
import { boxed, thickness } from "#src/renderer/host/values/values.js";
import { chooseWrapping, setDefaultWrap, TEXT_WRAPPING } from "#src/renderer/host/values/default-wrap.js";
import { call, read, write } from "#src/renderer/host/values/reflect.js";
import type { AttributeHandler, AttributeTarget, ElementAttributeTarget, TextConverter, TextToConvert, WinuiElement } from "./host-types.ts";
import type { UIElement } from "#src/winui.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import type { StyledElement, StyledElementInput } from "#src/css/runtime/engine/runtime-types.js";
import { sync } from "./sync.ts";

function nativeLength(text: string) {
  const length = gridLength(text);
  return gridLengths.get(length.unit)?.(length);
}

function nativeThickness(text: string) {
  return thickness(thicknessSides(text));
}

function enumMember({ property, name }: {
  property: string;
  name: string;
}) {
  const typeName = pascalCase(property);
  const member = read(registeredControl(kebabCase(property)), name);
  const isMemberMissing = member === undefined;
  if (isMemberMissing) {
    throw new Error(`${property}="${name}" names no ${typeName} (or registerControls was not given it)`);
  }

  return member;
}

function numberOrMember({ text, property }: TextToConvert) {
  return isNumeric(text) ? Number(text) : enumMember({
    property,
    name: text
  });
}

// By the type the property holds now. An object property such as a button's
// content takes a boxed string.
const textConverters = new Map<string, TextConverter>([
  ["boolean", ({ text }) => text === "true"],
  ["string", ({ text }) => text],
  ["number", numberOrMember]
]);

function boxedText({ text }: TextToConvert) {
  return boxed(text);
}

// A quoted value as the type the property holds now: an enum member by name,
// a number, a flag or a Thickness.
function convert({ control, property, value }: {
  control: UIElement;
  property: string;
  value: NativeValue;
}) {
  const isText = typeof value === "string";
  if (!isText) {
    return value;
  }

  if (thicknessProperties.has(property)) {
    return nativeThickness(value);
  }

  const converter = textConverters.get(typeof read(control, property)) ?? boxedText;
  return converter({
    text: value,
    property
  });
}

// `<host>` has no type of its own: the control placed there names it.
function elementType({ element, control }: {
  element: WinuiElement;
  control: UIElement;
}) {
  const isHost = element.name === HOST_TAG;
  return isHost ? kebabCase(control.constructor.name) : element.name;
}

// The CSS engine, set by `winui-svelte/element-styling`, which the compiler imports into every module that writes a
// class or a style: an app that never styles an element does not bundle the CSS parser
let createStyled: ((input: StyledElementInput) => StyledElement) | null = null;

/**
 * Plugs the CSS engine into the renderer; `enableElementStyling` calls it.
 *
 * @param factory - What makes an element's style from its control and type.
 */
export function installStyling(factory: (input: StyledElementInput) => StyledElement) {
  createStyled = factory;
}

function stylingOf({ element, control }: {
  element: WinuiElement;
  control: UIElement;
}) {
  if (createStyled === null) {
    throw new Error(`A class or style reached <${element.name}> from a component that never writes one: write \`class\` or \`style\` in that component's file, or call enableElementStyling() from "winui-svelte/element-styling" yourself`);
  }

  element.native.styled ??= createStyled({
    control,
    elementType: elementType({
      element,
      control
    }),
    refreshText() {
      sync(element);
    },
    setWrappingStyled(isStyled) {
      setDefaultWrap({
        control,
        isStyled
      });
    }
  });
  return element.native.styled;
}

/** Applies the class attribute. */
export function applyClass({ element, control, value }: ElementAttributeTarget) {
  const classNames = String(value ?? "");
  registeredClassHandler()?.(control, classNames);
  const isStyled = element.native.styled !== null || classNames.trim() !== "";
  if (isStyled) {
    stylingOf({
      element,
      control
    }).setClasses(classNames);
  }
}

// Svelte hands over the whole style attribute, style:name={value}
// directives merged into it.
/** Applies the style attribute. */
export function applyInlineStyle({ element, control, value }: ElementAttributeTarget) {
  const isRemoved = value === null || value === undefined;
  const isUnstyled = isRemoved && element.native.styled === null;
  if (isUnstyled) {
    return;
  }

  stylingOf({
    element,
    control
  }).setInlineStyle(isRemoved ? null : String(value));
}

/** Ends the styling of a node. */
export function disposeStyling(element: WinuiElement) {
  element.native.styled?.dispose();
  element.native.styled = null;
}

// A grid's columns or rows, each length a new definition; set again, they
// replace the ones before.
/** Applies row or column definitions. */
export function definitionsHandler({ typeTag, collectionName, sizeName }: {
  typeTag: string;
  collectionName: string;
  sizeName: string;
}) {
  return (({ control, value }) => {
    const type = registeredControl(typeTag);
    if (!isControlClass(type)) {
      throw new Error(`${collectionName} needs ${typeTag} (registerControls was not given it)`);
    }

    const collection = read(control, collectionName);
    call(collection, "clear");
    for (const length of splitList(String(value))) {
      const definition = new type();
      write(definition, sizeName, nativeLength(length));
      call(collection, "append", definition);
    }
  }) satisfies AttributeHandler;
}

/** Sets a property of a control. */
export function applyProperty({ control, name, value }: AttributeTarget) {
  const property = camelCase(name);
  if (property === TEXT_WRAPPING) {
    chooseWrapping(control);
  }

  write(
    control, property, convert({
      control,
      property,
      value
    })
  );
}
