export const BYTES_PER_INT64 = 8;

export const BYTES_PER_INT32 = 4;

export const BYTES_PER_INT16 = 2;

const BYTES_PER_INT8 = 1;

/** The id of each metadata table (ECMA-335 II.22). */
export const TABLE_ID = {
  MODULE: 0x00,
  TYPE_REF: 0x01,
  TYPE_DEF: 0x02,
  FIELD_PTR: 0x03,
  FIELD: 0x04,
  METHOD_PTR: 0x05,
  METHOD_DEF: 0x06,
  PARAM_PTR: 0x07,
  PARAM: 0x08,
  INTERFACE_IMPL: 0x09,
  MEMBER_REF: 0x0a,
  CONSTANT: 0x0b,
  CUSTOM_ATTRIBUTE: 0x0c,
  FIELD_MARSHAL: 0x0d,
  DECL_SECURITY: 0x0e,
  CLASS_LAYOUT: 0x0f,
  FIELD_LAYOUT: 0x10,
  STAND_ALONE_SIG: 0x11,
  EVENT_MAP: 0x12,
  EVENT_PTR: 0x13,
  EVENT: 0x14,
  PROPERTY_MAP: 0x15,
  PROPERTY_PTR: 0x16,
  PROPERTY: 0x17,
  METHOD_SEMANTICS: 0x18,
  METHOD_IMPL: 0x19,
  MODULE_REF: 0x1a,
  TYPE_SPEC: 0x1b,
  IMPL_MAP: 0x1c,
  FIELD_RVA: 0x1d,
  ENC_LOG: 0x1e,
  ENC_MAP: 0x1f,
  ASSEMBLY: 0x20,
  ASSEMBLY_PROCESSOR: 0x21,
  ASSEMBLY_OS: 0x22,
  ASSEMBLY_REF: 0x23,
  ASSEMBLY_REF_PROCESSOR: 0x24,
  ASSEMBLY_REF_OS: 0x25,
  FILE: 0x26,
  EXPORTED_TYPE: 0x27,
  MANIFEST_RESOURCE: 0x28,
  NESTED_CLASS: 0x29,
  GENERIC_PARAM: 0x2a,
  METHOD_SPEC: 0x2b,
  GENERIC_PARAM_CONSTRAINT: 0x2c
} as const;

/** The `TypeAttributes` flags the generator reads. */
export const TypeAttribute = {
  INTERFACE: 0x20,
  ABSTRACT: 0x80,
  SEALED: 0x100
} as const;

export const METHOD_ATTRIBUTE_STATIC = 0x10;

export const METHOD_SEMANTIC = {
  SETTER: 0x01,
  GETTER: 0x02
} as const;

/** The element type codes a signature blob uses (ECMA-335 II.23.1.16). */
export const ELEMENT_TYPE = {
  VOID: 0x01,
  BOOLEAN: 0x02,
  CHAR: 0x03,
  SBYTE: 0x04,
  BYTE: 0x05,
  INT16: 0x06,
  UINT16: 0x07,
  INT32: 0x08,
  UINT32: 0x09,
  INT64: 0x0a,
  UINT64: 0x0b,
  SINGLE: 0x0c,
  DOUBLE: 0x0d,
  STRING: 0x0e,
  BY_REFERENCE: 0x10,
  VALUE_TYPE: 0x11,
  CLASS: 0x12,
  VARIABLE: 0x13,
  GENERIC_INSTANCE: 0x15,
  INT_PTR: 0x18,
  UINT_PTR: 0x19,
  OBJECT: 0x1c,
  SZ_ARRAY: 0x1d,
  METHOD_VARIABLE: 0x1e,
  REQUIRED_MODIFIER: 0x1f,
  OPTIONAL_MODIFIER: 0x20
} as const;

/** The type tags before a custom attribute's named argument. */
export const SERIALIZATION_TAG = {
  BOOLEAN: 0x02,
  STRING: 0x0e,
  SYSTEM_TYPE: 0x50,
  ENUM: 0x55
} as const;

export const PRIMITIVE_NAMES = new Map<number, string>([
  [ELEMENT_TYPE.VOID, "Void"],
  [ELEMENT_TYPE.BOOLEAN, "Boolean"],
  [ELEMENT_TYPE.CHAR, "Char"],
  [ELEMENT_TYPE.SBYTE, "SByte"],
  [ELEMENT_TYPE.BYTE, "Byte"],
  [ELEMENT_TYPE.INT16, "Int16"],
  [ELEMENT_TYPE.UINT16, "UInt16"],
  [ELEMENT_TYPE.INT32, "Int32"],
  [ELEMENT_TYPE.UINT32, "UInt32"],
  [ELEMENT_TYPE.INT64, "Int64"],
  [ELEMENT_TYPE.UINT64, "UInt64"],
  [ELEMENT_TYPE.SINGLE, "Single"],
  [ELEMENT_TYPE.DOUBLE, "Double"],
  [ELEMENT_TYPE.STRING, "String"],
  [ELEMENT_TYPE.INT_PTR, "IntPtr"],
  [ELEMENT_TYPE.UINT_PTR, "UIntPtr"],
  [ELEMENT_TYPE.OBJECT, "Object"]
]);

export const PRIMITIVE_WIDTHS = new Map<string, number>([
  ["Boolean", BYTES_PER_INT8],
  ["Byte", BYTES_PER_INT8],
  ["SByte", BYTES_PER_INT8],
  ["Int16", BYTES_PER_INT16],
  ["UInt16", BYTES_PER_INT16],
  ["Int32", BYTES_PER_INT32],
  ["UInt32", BYTES_PER_INT32],
  ["Int64", BYTES_PER_INT64],
  ["UInt64", BYTES_PER_INT64]
]);
