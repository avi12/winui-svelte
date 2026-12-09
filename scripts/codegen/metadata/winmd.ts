import { fullName } from "#scripts/codegen/metadata/winmd/types.ts";
import type { AttributeInfo, EventInfo, InterfaceReference, MethodInfo, PropertyInfo, TypeInfo, TypeName } from "#scripts/codegen/metadata/winmd/types.ts";
import { BYTES_PER_INT64, METHOD_SEMANTIC, TABLE_ID } from "#scripts/codegen/metadata/winmd/format.ts";
import { AttributeReader } from "#scripts/codegen/metadata/winmd/attribute-reader.ts";

export { fullName } from "#scripts/codegen/metadata/winmd/types.ts";
export type { AttributeInfo, AttributeValue, PropertyInfo, TypeInfo, TypeName, TypeSignature } from "#scripts/codegen/metadata/winmd/types.ts";
export { TypeAttribute } from "#scripts/codegen/metadata/winmd/format.ts";

const FIELD_LITERAL = 0x40;

// What the type definitions of one file are read through.
interface TypeLookups {
  byParent: Map<string, AttributeInfo[]>;
  propertyRanges: Map<number, [number, number]>;
  eventRanges: Map<number, [number, number]>;
  semantics: Map<string, number>;
  interfaces: Map<number, InterfaceReference[]>;
}

/** A .winmd read into its types. */
export class WinMdFile extends AttributeReader {
  readonly types: TypeInfo[] = [];
  private fieldConstants: Map<number, number> | null = null;

  constructor(filePath: string) {
    super(filePath);
    this.readTypes();
  }

  private rangeEnd({ table, row, column, ownerTable }: {
    table: number;
    row: number;
    column: number;
    ownerTable: number;
  }) {
    const nextRow = row + 1;
    const total = this.rowCount(ownerTable);
    const hasNextRow = nextRow <= this.rowCount(table);
    return hasNextRow
      ? this.cell({
        table,
        row: nextRow,
        column
      })
      : total + 1;
  }

  // Each map row's owner row to the first and one past the last row it owns.
  private rangesOf({ mapTable, ownerTable }: {
    mapTable: number;
    ownerTable: number;
  }) {
    const ranges = new Map<number, [number, number]>();
    for (let row = 1; row <= this.rowCount(mapTable); row++) {
      ranges.set(
        this.cell({
          table: mapTable,
          row,
          column: 0
        }), [
          this.cell({
            table: mapTable,
            row,
            column: 1
          }),
          this.rangeEnd({
            table: mapTable,
            row,
            column: 1,
            ownerTable
          })
        ]
      );
    }

    return ranges;
  }

  protected readTypes() {
    const byParent = this.groupAttributes();
    const propertyRanges = this.rangesOf({
      mapTable: TABLE_ID.PROPERTY_MAP,
      ownerTable: TABLE_ID.PROPERTY
    });
    const eventRanges = this.rangesOf({
      mapTable: TABLE_ID.EVENT_MAP,
      ownerTable: TABLE_ID.EVENT
    });
    const semantics = new Map<string, number>();
    for (let row = 1; row <= this.rowCount(TABLE_ID.METHOD_SEMANTICS); row++) {
      const association = this.decode({
        coded: "HasSemantics",
        value: this.cell({
          table: TABLE_ID.METHOD_SEMANTICS,
          row,
          column: 2
        })
      });
      const key = `${association.table}:${association.row}`;
      const flags = this.cell({
        table: TABLE_ID.METHOD_SEMANTICS,
        row,
        column: 0
      });
      semantics.set(key, (semantics.get(key) ?? 0) | flags);
    }

    const interfaces = new Map<number, InterfaceReference[]>();
    for (let row = 1; row <= this.rowCount(TABLE_ID.INTERFACE_IMPL); row++) {
      const owner = this.cell({
        table: TABLE_ID.INTERFACE_IMPL,
        row,
        column: 0
      });
      const list = interfaces.get(owner) ?? [];
      const implemented = this.cell({
        table: TABLE_ID.INTERFACE_IMPL,
        row,
        column: 1
      });
      list.push({
        type: this.typeNameOf(implemented),
        signature: this.typeSignatureOf(implemented),
        attributes: this.attributesOf({
          table: TABLE_ID.INTERFACE_IMPL,
          row,
          byParent
        })
      });
      interfaces.set(owner, list);
    }

    const lookups: TypeLookups = {
      byParent,
      propertyRanges,
      eventRanges,
      semantics,
      interfaces
    };
    for (let row = 1; row <= this.rowCount(TABLE_ID.TYPE_DEF); row++) {
      this.types.push(
        this.readTypeDefinition({
          row,
          lookups
        })
      );
    }
  }

  private readTypeDefinition({ row, lookups }: {
    row: number;
    lookups: TypeLookups;
  }) {
    const properties: PropertyInfo[] = [];
    const [firstProperty, endProperty] = lookups.propertyRanges.get(row) ?? [1, 1];
    for (let property = firstProperty; property < endProperty; property++) {
      const info = this.readProperty(property);
      const flags = lookups.semantics.get(`${TABLE_ID.PROPERTY}:${property}`) ?? 0;
      info.hasGetter = (flags & METHOD_SEMANTIC.GETTER) !== 0;
      info.hasSetter = (flags & METHOD_SEMANTIC.SETTER) !== 0;
      properties.push(info);
    }

    const events: EventInfo[] = [];
    const [firstEvent, endEvent] = lookups.eventRanges.get(row) ?? [1, 1];
    for (let event = firstEvent; event < endEvent; event++) {
      events.push({
        name: this.string(
          this.cell({
            table: TABLE_ID.EVENT,
            row: event,
            column: 1
          })
        ),
        handler: this.typeSignatureOf(
          this.cell({
            table: TABLE_ID.EVENT,
            row: event,
            column: 2
          })
        )
      });
    }

    const methods: MethodInfo[] = [];
    const firstMethod = this.cell({
      table: TABLE_ID.TYPE_DEF,
      row,
      column: 5
    });
    const endMethod = this.rangeEnd({
      table: TABLE_ID.TYPE_DEF,
      row,
      column: 5,
      ownerTable: TABLE_ID.METHOD_DEF
    });
    for (let method = firstMethod; method < endMethod; method++) {
      methods.push(this.readMethod(method));
    }

    const flags = this.cell({
      table: TABLE_ID.TYPE_DEF,
      row,
      column: 0
    });
    const base = this.typeNameOf(
      this.cell({
        table: TABLE_ID.TYPE_DEF,
        row,
        column: 3
      })
    );
    const isEnum = base?.name === "Enum";
    const enumMembers: TypeInfo["enumMembers"] = [];
    if (isEnum) {
      const firstField = this.cell({
        table: TABLE_ID.TYPE_DEF,
        row,
        column: 4
      });
      const endField = this.rangeEnd({
        table: TABLE_ID.TYPE_DEF,
        row,
        column: 4,
        ownerTable: TABLE_ID.FIELD
      });
      for (let field = firstField; field < endField; field++) {
        const fieldFlags = this.cell({
          table: TABLE_ID.FIELD,
          row: field,
          column: 0
        });
        const isLiteral = (fieldFlags & FIELD_LITERAL) !== 0;
        if (isLiteral) {
          enumMembers.push({
            name: this.string(
              this.cell({
                table: TABLE_ID.FIELD,
                row: field,
                column: 1
              })
            ),
            value: this.constantOf(field)
          });
        }
      }
    }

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
      ),
      flags,
      base,
      interfaces: lookups.interfaces.get(row) ?? [],
      properties,
      events,
      methods,
      enumMembers,
      attributes: this.attributesOf({
        table: TABLE_ID.TYPE_DEF,
        row,
        byParent: lookups.byParent
      })
    };
  }

  private constantOf(field: number) {
    const hasConstants = this.fieldConstants !== null;
    if (!hasConstants) {
      this.fieldConstants = new Map();
      for (let row = 1; row <= this.rowCount(TABLE_ID.CONSTANT); row++) {
        const parent = this.decode({
          coded: "HasConstant",
          value: this.cell({
            table: TABLE_ID.CONSTANT,
            row,
            column: 1
          })
        });
        const isField = parent.table === TABLE_ID.FIELD;
        if (isField) {
          const bytes = Buffer.from(
            this.blob(
              this.cell({
                table: TABLE_ID.CONSTANT,
                row,
                column: 2
              })
            ).bytes
          );
          const is64Bit = bytes.length === BYTES_PER_INT64;
          this.fieldConstants.set(parent.row, is64Bit ? Number(bytes.readBigInt64LE(0)) : bytes.readInt32LE(0));
        }
      }
    }

    return this.fieldConstants?.get(field) ?? 0;
  }
}

/** Every type of a set of .winmd files, found by namespace and name. */
export class TypeIndex {
  private readonly byName = new Map<string, TypeInfo>();

  /** Adds the types of one file. */
  add(file: WinMdFile) {
    for (const type of file.types) {
      this.byName.set(`${type.namespace}.${type.name}`, type);
    }
  }

  /** The type with that namespace and name, if a file added it. */
  find(type: TypeName) {
    return this.byName.get(fullName(type));
  }
}
