import { BYTES_PER_INT16, BYTES_PER_INT32, TABLE_ID } from "#scripts/codegen/metadata/winmd/format.ts";

export const TABLE_PREFIX = "t:";

export const CODED_PREFIX = "c:";

export type ColumnKind = string;

// A column is a fixed width in bytes, a heap index, a plain index into
// another table (`t:<id>`) or a coded index (`c:<name>`).
const WORD = String(BYTES_PER_INT16);

const DWORD = String(BYTES_PER_INT32);

export const STRING_HEAP = "str";

export const GUID_HEAP = "guid";

export const BLOB_HEAP = "blob";

function tableIndex(table: number) {
  return `${TABLE_PREFIX}${table}`;
}

function codedIndex(name: string) {
  return `${CODED_PREFIX}${name}`;
}

export const METHOD_NAME_COLUMN = 3;

export const TABLE_COLUMNS = new Map<number, ColumnKind[]>([
  [TABLE_ID.MODULE, [WORD, STRING_HEAP, GUID_HEAP, GUID_HEAP, GUID_HEAP]],
  [TABLE_ID.TYPE_REF, [codedIndex("ResolutionScope"), STRING_HEAP, STRING_HEAP]],
  [TABLE_ID.TYPE_DEF, [DWORD, STRING_HEAP, STRING_HEAP, codedIndex("TypeDefOrRef"), tableIndex(TABLE_ID.FIELD), tableIndex(TABLE_ID.METHOD_DEF)]],
  [TABLE_ID.FIELD_PTR, [tableIndex(TABLE_ID.FIELD)]],
  [TABLE_ID.FIELD, [WORD, STRING_HEAP, BLOB_HEAP]],
  [TABLE_ID.METHOD_PTR, [tableIndex(TABLE_ID.METHOD_DEF)]],
  [TABLE_ID.METHOD_DEF, [DWORD, WORD, WORD, STRING_HEAP, BLOB_HEAP, tableIndex(TABLE_ID.PARAM)]],
  [TABLE_ID.PARAM_PTR, [tableIndex(TABLE_ID.PARAM)]],
  [TABLE_ID.PARAM, [WORD, WORD, STRING_HEAP]],
  [TABLE_ID.INTERFACE_IMPL, [tableIndex(TABLE_ID.TYPE_DEF), codedIndex("TypeDefOrRef")]],
  [TABLE_ID.MEMBER_REF, [codedIndex("MemberRefParent"), STRING_HEAP, BLOB_HEAP]],
  [TABLE_ID.CONSTANT, [WORD, codedIndex("HasConstant"), BLOB_HEAP]],
  [TABLE_ID.CUSTOM_ATTRIBUTE, [codedIndex("HasCustomAttribute"), codedIndex("CustomAttributeType"), BLOB_HEAP]],
  [TABLE_ID.FIELD_MARSHAL, [codedIndex("HasFieldMarshal"), BLOB_HEAP]],
  [TABLE_ID.DECL_SECURITY, [WORD, codedIndex("HasDeclSecurity"), BLOB_HEAP]],
  [TABLE_ID.CLASS_LAYOUT, [WORD, DWORD, tableIndex(TABLE_ID.TYPE_DEF)]],
  [TABLE_ID.FIELD_LAYOUT, [DWORD, tableIndex(TABLE_ID.FIELD)]],
  [TABLE_ID.STAND_ALONE_SIG, [BLOB_HEAP]],
  [TABLE_ID.EVENT_MAP, [tableIndex(TABLE_ID.TYPE_DEF), tableIndex(TABLE_ID.EVENT)]],
  [TABLE_ID.EVENT_PTR, [tableIndex(TABLE_ID.EVENT)]],
  [TABLE_ID.EVENT, [WORD, STRING_HEAP, codedIndex("TypeDefOrRef")]],
  [TABLE_ID.PROPERTY_MAP, [tableIndex(TABLE_ID.TYPE_DEF), tableIndex(TABLE_ID.PROPERTY)]],
  [TABLE_ID.PROPERTY_PTR, [tableIndex(TABLE_ID.PROPERTY)]],
  [TABLE_ID.PROPERTY, [WORD, STRING_HEAP, BLOB_HEAP]],
  [TABLE_ID.METHOD_SEMANTICS, [WORD, tableIndex(TABLE_ID.METHOD_DEF), codedIndex("HasSemantics")]],
  [TABLE_ID.METHOD_IMPL, [tableIndex(TABLE_ID.TYPE_DEF), codedIndex("MethodDefOrRef"), codedIndex("MethodDefOrRef")]],
  [TABLE_ID.MODULE_REF, [STRING_HEAP]],
  [TABLE_ID.TYPE_SPEC, [BLOB_HEAP]],
  [TABLE_ID.IMPL_MAP, [WORD, codedIndex("MemberForwarded"), STRING_HEAP, tableIndex(TABLE_ID.MODULE_REF)]],
  [TABLE_ID.FIELD_RVA, [DWORD, tableIndex(TABLE_ID.FIELD)]],
  [TABLE_ID.ENC_LOG, [DWORD, DWORD]],
  [TABLE_ID.ENC_MAP, [DWORD]],
  [TABLE_ID.ASSEMBLY, [DWORD, WORD, WORD, WORD, WORD, DWORD, BLOB_HEAP, STRING_HEAP, STRING_HEAP]],
  [TABLE_ID.ASSEMBLY_PROCESSOR, [DWORD]],
  [TABLE_ID.ASSEMBLY_OS, [DWORD, DWORD, DWORD]],
  [TABLE_ID.ASSEMBLY_REF, [WORD, WORD, WORD, WORD, DWORD, BLOB_HEAP, STRING_HEAP, STRING_HEAP, BLOB_HEAP]],
  [TABLE_ID.ASSEMBLY_REF_PROCESSOR, [DWORD, tableIndex(TABLE_ID.ASSEMBLY_REF)]],
  [TABLE_ID.ASSEMBLY_REF_OS, [DWORD, DWORD, DWORD, tableIndex(TABLE_ID.ASSEMBLY_REF)]],
  [TABLE_ID.FILE, [DWORD, STRING_HEAP, BLOB_HEAP]],
  [TABLE_ID.EXPORTED_TYPE, [DWORD, DWORD, STRING_HEAP, STRING_HEAP, codedIndex("Implementation")]],
  [TABLE_ID.MANIFEST_RESOURCE, [DWORD, DWORD, STRING_HEAP, codedIndex("Implementation")]],
  [TABLE_ID.NESTED_CLASS, [tableIndex(TABLE_ID.TYPE_DEF), tableIndex(TABLE_ID.TYPE_DEF)]],
  [TABLE_ID.GENERIC_PARAM, [WORD, WORD, codedIndex("TypeOrMethodDef"), STRING_HEAP]],
  [TABLE_ID.METHOD_SPEC, [codedIndex("MethodDefOrRef"), BLOB_HEAP]],
  [TABLE_ID.GENERIC_PARAM_CONSTRAINT, [tableIndex(TABLE_ID.GENERIC_PARAM), codedIndex("TypeDefOrRef")]]
]);

// The tables a coded index can point into, in tag order (ECMA-335 II.24.2.6).
export const CODED_INDEX_TABLES = new Map<string, (number | null)[]>([
  ["TypeDefOrRef", [TABLE_ID.TYPE_DEF, TABLE_ID.TYPE_REF, TABLE_ID.TYPE_SPEC]],
  ["HasConstant", [TABLE_ID.FIELD, TABLE_ID.PARAM, TABLE_ID.PROPERTY]],
  ["HasCustomAttribute", [
    TABLE_ID.METHOD_DEF,
    TABLE_ID.FIELD,
    TABLE_ID.TYPE_REF,
    TABLE_ID.TYPE_DEF,
    TABLE_ID.PARAM,
    TABLE_ID.INTERFACE_IMPL,
    TABLE_ID.MEMBER_REF,
    TABLE_ID.MODULE,
    TABLE_ID.DECL_SECURITY,
    TABLE_ID.PROPERTY,
    TABLE_ID.EVENT,
    TABLE_ID.STAND_ALONE_SIG,
    TABLE_ID.MODULE_REF,
    TABLE_ID.TYPE_SPEC,
    TABLE_ID.ASSEMBLY,
    TABLE_ID.ASSEMBLY_REF,
    TABLE_ID.FILE,
    TABLE_ID.EXPORTED_TYPE,
    TABLE_ID.MANIFEST_RESOURCE,
    TABLE_ID.GENERIC_PARAM,
    TABLE_ID.GENERIC_PARAM_CONSTRAINT,
    TABLE_ID.METHOD_SPEC
  ]],
  ["HasFieldMarshal", [TABLE_ID.FIELD, TABLE_ID.PARAM]],
  ["HasDeclSecurity", [TABLE_ID.TYPE_DEF, TABLE_ID.METHOD_DEF, TABLE_ID.ASSEMBLY]],
  ["MemberRefParent", [TABLE_ID.TYPE_DEF, TABLE_ID.TYPE_REF, TABLE_ID.MODULE_REF, TABLE_ID.METHOD_DEF, TABLE_ID.TYPE_SPEC]],
  ["HasSemantics", [TABLE_ID.EVENT, TABLE_ID.PROPERTY]],
  ["MethodDefOrRef", [TABLE_ID.METHOD_DEF, TABLE_ID.MEMBER_REF]],
  ["MemberForwarded", [TABLE_ID.FIELD, TABLE_ID.METHOD_DEF]],
  ["Implementation", [TABLE_ID.FILE, TABLE_ID.ASSEMBLY_REF, TABLE_ID.EXPORTED_TYPE]],
  ["CustomAttributeType", [null, null, TABLE_ID.METHOD_DEF, TABLE_ID.MEMBER_REF, null]],
  ["ResolutionScope", [TABLE_ID.MODULE, TABLE_ID.MODULE_REF, TABLE_ID.ASSEMBLY_REF, TABLE_ID.TYPE_REF]],
  ["TypeOrMethodDef", [TABLE_ID.TYPE_DEF, TABLE_ID.METHOD_DEF]]
]);
