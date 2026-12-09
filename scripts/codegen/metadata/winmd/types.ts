/** The forms of a type signature. */
export const TypeSignatureKind = {
  PRIMITIVE: "primitive",
  NAMED: "named",
  GENERIC: "generic",
  ARRAY: "array",
  PARAMETER: "parameter"
} as const;

/** The forms of a type signature. */
type TypeSignatureKind = (typeof TypeSignatureKind)[keyof typeof TypeSignatureKind];

/** A type's namespace and name. */
export interface TypeName {
  namespace: string;
  name: string;
}

/** A type as a signature writes it. */
export type TypeSignature =
  | {
    kind: typeof TypeSignatureKind.PRIMITIVE;
    name: string;
  }
  | {
    kind: typeof TypeSignatureKind.NAMED;
    type: TypeName;
    isValueType: boolean;
  }
  | {
    kind: typeof TypeSignatureKind.GENERIC;
    type: TypeName;
    args: TypeSignature[];
  }
  | {
    kind: typeof TypeSignatureKind.ARRAY;
    element: TypeSignature;
  }
  | {
    kind: typeof TypeSignatureKind.PARAMETER;
    index: number;
  };

/** A property of a type, with the accessors it has. */
export interface PropertyInfo {
  name: string;
  type: TypeSignature;
  hasGetter: boolean;
  hasSetter: boolean;
}

/** An event of a type. */
export interface EventInfo {
  name: string;
  /** The delegate type the event raises: a named delegate, or a generic instance (`TypedEventHandler<A, B>`). */
  handler: TypeSignature | null;
}

/** A method of a type with its signature. */
export interface MethodInfo {
  name: string;
  isStatic: boolean;
  parameters: {
    name: string;
    type: TypeSignature;
  }[];
  returns: TypeSignature;
}

/** What an attribute argument holds: a string or type name, or an integer. */
export type AttributeValue = string | number | null;

/** A custom attribute applied to a type or an interface. */
export interface AttributeInfo {
  type: TypeName;
  fixed: AttributeValue[];
  named: Map<string, AttributeValue>;
}

/** An interface a type implements, with the attributes on that implementation. */
export interface InterfaceReference {
  // Null for a generic instance (IVector<UIElement>), which `signature` spells.
  type: TypeName | null;
  signature: TypeSignature | null;
  attributes: AttributeInfo[];
}

/** A type read from a .winmd. */
export interface TypeInfo {
  namespace: string;
  name: string;
  flags: number;
  base: TypeName | null;
  interfaces: InterfaceReference[];
  properties: PropertyInfo[];
  events: EventInfo[];
  methods: MethodInfo[];
  enumMembers: {
    name: string;
    value: number;
  }[];
  attributes: AttributeInfo[];
}

/** The dotted name of a type. */
export function fullName(type: TypeName) {
  return `${type.namespace}.${type.name}`;
}
