import { TypeSignatureKind } from "./types.ts";
import type { AttributeInfo, AttributeValue, TypeSignature } from "#scripts/codegen/metadata/winmd/types.ts";
import { BYTES_PER_INT16, BYTES_PER_INT32, PRIMITIVE_WIDTHS, SERIALIZATION_TAG, TABLE_ID } from "#scripts/codegen/metadata/winmd/format.ts";
import type { BlobReader } from "#scripts/codegen/metadata/winmd/blob-reader.ts";
import { CODED_INDEX_TABLES } from "#scripts/codegen/metadata/winmd/columns.ts";
import { SignatureReader } from "#scripts/codegen/metadata/winmd/signature-reader.ts";

const TYPE_DEF_OR_REF_TAG_BITS = 2;

const TYPE_REF_TAG = 1;

const ATTRIBUTE_PROLOG = 1;

/** Custom attributes decoded from the metadata. */
export class AttributeReader extends SignatureReader {
  private attributeValue({ reader, type }: {
    reader: BlobReader;
    type: TypeSignature;
  }) {
    const isPrimitive = type.kind === TypeSignatureKind.PRIMITIVE;
    if (isPrimitive) {
      const isString = type.name === "String";
      if (isString) {
        return reader.text();
      }

      const width = PRIMITIVE_WIDTHS.get(type.name);
      const hasWidth = width !== undefined;
      if (hasWidth) {
        return reader.integer(width);
      }
    }

    const isNamed = type.kind === TypeSignatureKind.NAMED;
    const isSystemType = isNamed && type.type.name === "Type";
    if (isSystemType) {
      return reader.text();
    }

    if (isNamed) {
      return reader.integer(BYTES_PER_INT32);
    }

    throw new Error("an attribute argument of this type is not supported");
  }

  // The attribute's class and the blob of its constructor's signature; null
  // for an attribute whose constructor is in this file or whose class is not
  // among the types read.
  private attributeConstructor(row: number) {
    const { table, row: constructorRow } = this.decode({
      coded: "CustomAttributeType",
      value: this.cell({
        table: TABLE_ID.CUSTOM_ATTRIBUTE,
        row,
        column: 1
      })
    });
    let typeCoded = 0;
    let signatureIndex = 0;
    const isMemberReference = table === TABLE_ID.MEMBER_REF;
    const isMethodDefinition = table === TABLE_ID.METHOD_DEF;
    if (isMemberReference) {
      const parent = this.decode({
        coded: "MemberRefParent",
        value: this.cell({
          table: TABLE_ID.MEMBER_REF,
          row: constructorRow,
          column: 0
        })
      });
      const isTypeReference = parent.table === TABLE_ID.TYPE_REF;
      const parentTag = isTypeReference ? TYPE_REF_TAG : 0;
      typeCoded = (parent.row << TYPE_DEF_OR_REF_TAG_BITS) | parentTag;
      signatureIndex = this.cell({
        table: TABLE_ID.MEMBER_REF,
        row: constructorRow,
        column: 2
      });
    } else if (isMethodDefinition) {
      return null;
    }

    const type = this.typeNameOf(typeCoded);
    const hasType = type !== null;
    if (!hasType) {
      return null;
    }

    return {
      type,
      signatureIndex
    };
  }

  private constructorParameters(signatureIndex: number) {
    const signature = this.blob(signatureIndex);
    signature.byte();
    const parameterCount = signature.compressed();
    signature.compressed();
    const parameterTypes: TypeSignature[] = [];
    for (let index = 0; index < parameterCount; index++) {
      parameterTypes.push(this.readType(signature));
    }

    return parameterTypes;
  }

  // The type of a named argument, from the serialization tag before its name.
  private namedArgumentType(tag: number) {
    const isString = tag === SERIALIZATION_TAG.STRING || tag === SERIALIZATION_TAG.SYSTEM_TYPE;
    const primitive = tag === SERIALIZATION_TAG.BOOLEAN ? "Boolean" : "Int32";
    return {
      kind: TypeSignatureKind.PRIMITIVE,
      name: isString ? "String" : primitive
    };
  }

  private readNamedArguments({ value, named }: {
    value: BlobReader;
    named: Map<string, AttributeValue>;
  }) {
    const namedCount = value.integer(BYTES_PER_INT16);
    for (let index = 0; index < namedCount; index++) {
      value.byte();
      const tag = value.byte();
      const isEnum = tag === SERIALIZATION_TAG.ENUM;
      if (isEnum) {
        value.text();
      }

      const name = value.text() ?? "";
      named.set(
        name, this.attributeValue({
          reader: value,
          type: this.namedArgumentType(tag)
        })
      );
    }
  }

  private readAttribute(row: number) {
    const constructed = this.attributeConstructor(row);
    const hasConstructor = constructed !== null;
    if (!hasConstructor) {
      return null;
    }

    const parameterTypes = this.constructorParameters(constructed.signatureIndex);
    const value = this.blob(
      this.cell({
        table: TABLE_ID.CUSTOM_ATTRIBUTE,
        row,
        column: 2
      })
    );
    const prolog = value.integer(BYTES_PER_INT16);
    const hasProlog = prolog === ATTRIBUTE_PROLOG;
    const fixed: AttributeValue[] = [];
    const named = new Map<string, AttributeValue>();
    if (hasProlog) {
      try {
        for (const parameterType of parameterTypes) {
          fixed.push(
            this.attributeValue({
              reader: value,
              type: parameterType
            })
          );
        }

        this.readNamedArguments({
          value,
          named
        });
      } catch {
        // An argument this reader does not decode: the attributes the generator
        // reads have only strings, types and integers.
      }
    }

    return {
      type: constructed.type,
      fixed,
      named
    };
  }

  protected attributesOf({ table, row, byParent }: {
    table: number;
    row: number;
    byParent: Map<string, AttributeInfo[]>;
  }) {
    return byParent.get(`${table}:${row}`) ?? [];
  }

  protected groupAttributes() {
    const byParent = new Map<string, AttributeInfo[]>();
    const tagged = CODED_INDEX_TABLES.get("HasCustomAttribute") ?? [];
    for (let row = 1; row <= this.rowCount(TABLE_ID.CUSTOM_ATTRIBUTE); row++) {
      const parent = this.decode({
        coded: "HasCustomAttribute",
        value: this.cell({
          table: TABLE_ID.CUSTOM_ATTRIBUTE,
          row,
          column: 0
        })
      });
      const isOfInterest = parent.table === TABLE_ID.TYPE_DEF || parent.table === TABLE_ID.INTERFACE_IMPL;
      const isTagged = isOfInterest && tagged.includes(parent.table);
      if (isTagged) {
        const attribute = this.readAttribute(row);
        const hasAttribute = attribute !== null;
        if (hasAttribute) {
          const key = `${parent.table}:${parent.row}`;
          const list = byParent.get(key) ?? [];
          list.push(attribute);
          byParent.set(key, list);
        }
      }
    }

    return byParent;
  }
}
