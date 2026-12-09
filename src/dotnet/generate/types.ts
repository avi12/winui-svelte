import { DOTNET_PROPERTY_KINDS } from "#src/dotnet/host/contract.js";
import type { DotnetDescription } from "#src/dotnet/host/contract.js";
import { camelCase, EVENT_PREFIX } from "#src/renderer/tree/markup.js";

/** One control of a described library. */
export type DotnetControl = DotnetDescription["controls"][number];
/** One property of a described control. */
export type DotnetControlProperty = DotnetControl["properties"][number];

/** A file the generator writes into the app's folder. */
export interface GeneratedFile {
  name: string;
  content: string;
}

/** The runtime module that generated components import. */
export const RUNTIME_MODULE = "winui-svelte/dotnet/host-control";

/** The names the generated files import from {@link RUNTIME_MODULE}. */
export const RUNTIME_NAMES = {
  COMPONENT: "HostControl",
  ELEMENT: "DotnetElement",
  EVENT_ARGUMENTS: "DotnetEventArguments"
} as const;

const IDENTIFIER = /^[A-Za-z_]\w*$/u;

/** A name from a foreign assembly, which is written into source code: anything but a plain identifier throws. */
export function identifierOf(name: string) {
  if (!IDENTIFIER.test(name)) {
    throw new Error(`Not an identifier: ${JSON.stringify(name)}`);
  }

  return name;
}

/** The prop a property becomes. */
export function propNameOf(property: DotnetControlProperty) {
  return camelCase(identifierOf(property.name));
}

/** The prop an event becomes: `on` and the event name in lowercase. */
export function eventPropNameOf(eventName: string) {
  return `${EVENT_PREFIX}${identifierOf(eventName).toLowerCase()}`;
}

const CONTENT_PROPERTY = "Content";

/** Whether a control has a `Content` that holds an element, so a component can take Svelte children. */
export function hasContent(control: DotnetControl) {
  return control.properties.some(({ name, kind }) => {
    const isElementKind = kind === DOTNET_PROPERTY_KINDS.ELEMENT || kind === DOTNET_PROPERTY_KINDS.OBJECT;
    return name === CONTENT_PROPERTY && isElementKind;
  });
}

/** Whether a property takes several members of its enum. */
export function isFlagsProperty(property: DotnetControlProperty) {
  return property.kind === DOTNET_PROPERTY_KINDS.ENUM && property.isFlags;
}

function valueTypeOf(property: DotnetControlProperty) {
  switch (property.kind) {
    case DOTNET_PROPERTY_KINDS.BOOLEAN:
    case DOTNET_PROPERTY_KINDS.NUMBER:
    case DOTNET_PROPERTY_KINDS.STRING:
      return property.kind;
    case DOTNET_PROPERTY_KINDS.CONVERTED:
      return "string";
    case DOTNET_PROPERTY_KINDS.ELEMENT:
      return RUNTIME_NAMES.ELEMENT;
    case DOTNET_PROPERTY_KINDS.OBJECT:
      return `boolean | number | string | ${RUNTIME_NAMES.ELEMENT}`;
    case DOTNET_PROPERTY_KINDS.ENUM: {
      const members = property.values.map(value => JSON.stringify(value)).join(" | ");
      if (property.isFlags) {
        return `ReadonlyArray<${members}>`;
      }

      return members;
    }
  }
}

/** The TypeScript type of the prop a property becomes. */
export function propTypeOf(property: DotnetControlProperty) {
  const type = valueTypeOf(property);
  if (property.isNullable) {
    return `${type} | null`;
  }

  return type;
}
