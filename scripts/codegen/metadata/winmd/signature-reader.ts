import { TypeSignatureKind } from "./types.ts";
import type { MethodInfo, TypeSignature } from "#scripts/codegen/metadata/winmd/types.ts";
import { ELEMENT_TYPE, METHOD_ATTRIBUTE_STATIC, PRIMITIVE_NAMES, TABLE_ID } from "#scripts/codegen/metadata/winmd/format.ts";
import type { BlobReader } from "#scripts/codegen/metadata/winmd/blob-reader.ts";
import { METHOD_NAME_COLUMN } from "#scripts/codegen/metadata/winmd/columns.ts";
import { MetadataTables } from "#scripts/codegen/metadata/winmd/metadata-tables.ts";

const METHOD_GENERIC_CONVENTION = 0x10;

const HEX_RADIX = 16;

const UNKNOWN_TYPE_NAME = "?";

/** Types, properties and methods decoded from their signatures. */
export class SignatureReader extends MetadataTables {
  /** The name a TypeDefOrRef coded index points at, or null when it is none. */
  typeNameOf(coded: number) {
    const { table, row } = this.decode({
      coded: "TypeDefOrRef",
      value: coded
    });
    const isNone = row === 0;
    if (isNone) {
      return null;
    }

    const isTypeDefinition = table === TABLE_ID.TYPE_DEF;
    if (isTypeDefinition) {
      return {
        namespace: this.string(
          this.cell({
            table: TABLE_ID.TYPE_DEF,
            row,
            column: 2
          })
        ),
        name: this.string(
          this.cell({
            table: TABLE_ID.TYPE_DEF,
            row,
            column: 1
          })
        )
      };
    }

    const isTypeReference = table === TABLE_ID.TYPE_REF;
    if (isTypeReference) {
      return {
        namespace: this.string(
          this.cell({
            table: TABLE_ID.TYPE_REF,
            row,
            column: 2
          })
        ),
        name: this.string(
          this.cell({
            table: TABLE_ID.TYPE_REF,
            row,
            column: 1
          })
        )
      };
    }

    return null;
  }

  /** The type a TypeDefOrRef coded index points at, a generic instance included. */
  typeSignatureOf(coded: number) {
    const { table, row } = this.decode({
      coded: "TypeDefOrRef",
      value: coded
    });
    const isSpecification = table === TABLE_ID.TYPE_SPEC && row !== 0;
    if (isSpecification) {
      return this.readType(
        this.blob(
          this.cell({
            table: TABLE_ID.TYPE_SPEC,
            row,
            column: 0
          })
        )
      );
    }

    const type = this.typeNameOf(coded);
    return type === null ? null : {
      kind: TypeSignatureKind.NAMED,
      type,
      isValueType: false
    };
  }

  protected readType(reader: BlobReader): TypeSignature {
    const element = reader.byte();
    const primitive = PRIMITIVE_NAMES.get(element);
    const isPrimitive = primitive !== undefined;
    if (isPrimitive) {
      return {
        kind: TypeSignatureKind.PRIMITIVE,
        name: primitive
      };
    }

    const isValueType = element === ELEMENT_TYPE.VALUE_TYPE;
    const isClass = element === ELEMENT_TYPE.CLASS;
    const isNamedType = isValueType || isClass;
    if (isNamedType) {
      const type = this.typeNameOf(reader.compressed());
      return {
        kind: TypeSignatureKind.NAMED,
        type: type ?? {
          namespace: "",
          name: UNKNOWN_TYPE_NAME
        },
        isValueType
      };
    }

    const isGenericInstance = element === ELEMENT_TYPE.GENERIC_INSTANCE;
    if (isGenericInstance) {
      reader.byte();
      const type = this.typeNameOf(reader.compressed()) ?? {
        namespace: "",
        name: UNKNOWN_TYPE_NAME
      };
      const count = reader.compressed();
      const args: TypeSignature[] = [];
      for (let index = 0; index < count; index++) {
        args.push(this.readType(reader));
      }

      return {
        kind: TypeSignatureKind.GENERIC,
        type,
        args
      };
    }

    const isArray = element === ELEMENT_TYPE.SZ_ARRAY;
    if (isArray) {
      return {
        kind: TypeSignatureKind.ARRAY,
        element: this.readType(reader)
      };
    }

    const isParameter = element === ELEMENT_TYPE.VARIABLE || element === ELEMENT_TYPE.METHOD_VARIABLE;
    if (isParameter) {
      return {
        kind: TypeSignatureKind.PARAMETER,
        index: reader.compressed()
      };
    }

    const isByReference = element === ELEMENT_TYPE.BY_REFERENCE;
    if (isByReference) {
      return this.readType(reader);
    }

    const isModifier = element === ELEMENT_TYPE.REQUIRED_MODIFIER || element === ELEMENT_TYPE.OPTIONAL_MODIFIER;
    if (isModifier) {
      reader.compressed();
      return this.readType(reader);
    }

    throw new Error(`signature element 0x${element.toString(HEX_RADIX)} is not supported`);
  }

  protected readProperty(row: number) {
    const reader = this.blob(
      this.cell({
        table: TABLE_ID.PROPERTY,
        row,
        column: 2
      })
    );
    reader.byte();
    const parameterCount = reader.compressed();
    const type = this.readType(reader);
    for (let index = 0; index < parameterCount; index++) {
      this.readType(reader);
    }

    return {
      name: this.string(
        this.cell({
          table: TABLE_ID.PROPERTY,
          row,
          column: 1
        })
      ),
      type,
      hasGetter: false,
      hasSetter: false
    };
  }

  protected readMethod(row: number) {
    const reader = this.blob(
      this.cell({
        table: TABLE_ID.METHOD_DEF,
        row,
        column: 4
      })
    );
    const convention = reader.byte();
    const hasGenericParameters = (convention & METHOD_GENERIC_CONVENTION) !== 0;
    if (hasGenericParameters) {
      reader.compressed();
    }

    const parameterCount = reader.compressed();
    const returns = this.readType(reader);
    const firstParameter = this.cell({
      table: TABLE_ID.METHOD_DEF,
      row,
      column: 5
    });
    const parameters: MethodInfo["parameters"] = [];
    for (let index = 0; index < parameterCount; index++) {
      const type = this.readType(reader);
      const parameterRow = firstParameter + index;
      const isDescribed = parameterRow <= this.rowCount(TABLE_ID.PARAM);
      const name = isDescribed
        ? this.string(
          this.cell({
            table: TABLE_ID.PARAM,
            row: parameterRow,
            column: 2
          })
        )
        : "";
      parameters.push({
        name,
        type
      });
    }

    const flags = this.cell({
      table: TABLE_ID.METHOD_DEF,
      row,
      column: 2
    });
    return {
      name: this.string(
        this.cell({
          table: TABLE_ID.METHOD_DEF,
          row,
          column: METHOD_NAME_COLUMN
        })
      ),
      isStatic: (flags & METHOD_ATTRIBUTE_STATIC) !== 0,
      parameters,
      returns
    };
  }
}
