import { TypeSignatureKind } from "#scripts/codegen/metadata/winmd/types.ts";
import type { TypeDocumentation } from "#scripts/codegen/documentation/documentation.ts";
import { kindOfType, nullableKindOfType, numericPrimitives, PropertyKind, rootClasses, subclassInterfaceSuffixes } from "#scripts/codegen/tables.ts";
import type { TypeIndex, TypeInfo, TypeName , TypeSignature } from "#scripts/codegen/metadata/winmd.ts";
import { fullName } from "#scripts/codegen/metadata/winmd.ts";
import { findAttribute, isEnumType, nameOfString } from "#scripts/codegen/metadata/model/attributes.ts";

// The components, read from WinUI's metadata: every activatable class below
// UIElement or TextElement, with the properties, events and attached
// properties each level of the hierarchy adds.

const CONTENT_PROPERTY_ATTRIBUTE = "Microsoft.UI.Xaml.Markup.ContentPropertyAttribute";

const ACTIVATABLE_ATTRIBUTE = "Windows.Foundation.Metadata.ActivatableAttribute";

const COMPOSABLE_ATTRIBUTE = "Windows.Foundation.Metadata.ComposableAttribute";

const PUBLIC_COMPOSITION = 2;

const FACTORY_PARAMETERS = 2;

const FLAGS_ATTRIBUTE = "System.FlagsAttribute";

const NULLABLE_NAME = "IReference`1";

const nullablePrimitiveKinds = new Map<string, PropertyKind>([
  ["Boolean", PropertyKind.NULLABLE_BOOLEAN],
  ["Double", PropertyKind.NULLABLE_DOUBLE]
]);

// The kind of an IReference<T>: a primitive the bindings box badly, or a value
// type with a converter of its own. Undefined for any other.
function nullableKindOf(signature: TypeSignature) {
  const isNullable = signature.kind === TypeSignatureKind.GENERIC && signature.type.name === NULLABLE_NAME;
  const argument = isNullable ? signature.args[0] : undefined;
  const isPrimitive = argument?.kind === TypeSignatureKind.PRIMITIVE;
  if (isPrimitive) {
    return nullablePrimitiveKinds.get(argument.name);
  }

  const isNamed = argument?.kind === TypeSignatureKind.NAMED;
  return isNamed ? nullableKindOfType.get(fullName(argument.type)) : undefined;
}

function sameType({ left, right }: {
  left: TypeName;
  right: TypeName;
}) {
  return fullName(left) === fullName(right);
}

/** What each type of the metadata is. */
export class TypeClassifier {
  protected readonly index: TypeIndex;

  protected readonly enums = new Map<string, TypeName>();

  protected readonly documentation: ReadonlyMap<string, TypeDocumentation>;

  constructor({ index, documentation }: {
    index: TypeIndex;
    documentation: ReadonlyMap<string, TypeDocumentation>;
  }) {
    this.index = index;
    this.documentation = documentation;
  }

  classify(signature: TypeSignature) {
    const isPrimitive = signature.kind === TypeSignatureKind.PRIMITIVE;
    if (isPrimitive) {
      return {
        kind: this.classifyPrimitive(signature.name),
        enumType: null
      };
    }

    const isNamed = signature.kind === TypeSignatureKind.NAMED;
    if (isNamed) {
      const special = kindOfType.get(fullName(signature.type));
      const isSpecial = special !== undefined;
      if (isSpecial) {
        return {
          kind: special,
          enumType: null
        };
      }

      const found = this.index.find(signature.type);
      const isEnum = signature.isValueType && isEnumType(found);
      if (isEnum) {
        this.enums.set(fullName(signature.type), signature.type);
        const isFlags = findAttribute({
          attributes: found?.attributes ?? [],
          name: FLAGS_ATTRIBUTE
        }).length > 0;
        return {
          kind: isFlags ? PropertyKind.FLAGS : PropertyKind.ENUM,
          enumType: signature.type
        };
      }
    }

    // dynwinrt boxes a JavaScript boolean or number for IReference<bool> and
    // IReference<double> badly: the call fails, so the value is boxed here.
    const nullableKind = nullableKindOf(signature);
    const isNullablePrimitive = nullableKind !== undefined;
    if (isNullablePrimitive) {
      return {
        kind: nullableKind,
        enumType: null
      };
    }

    return {
      kind: PropertyKind.PASSTHROUGH,
      enumType: null
    };
  }

  private classifyPrimitive(name: string) {
    const isBoolean = name === "Boolean";
    if (isBoolean) {
      return PropertyKind.BOOLEAN;
    }

    const isString = name === "String";
    if (isString) {
      return PropertyKind.STRING;
    }

    const isObject = name === "Object";
    if (isObject) {
      return PropertyKind.OBJECT;
    }

    return numericPrimitives.has(name) ? PropertyKind.NUMBER : PropertyKind.PASSTHROUGH;
  }

  protected instanceInterfaces(type: TypeInfo) {
    const found: TypeInfo[] = [];
    for (const reference of type.interfaces) {
      const interfaceType = reference.type === null ? undefined : this.index.find(reference.type);
      const isForSubclasses = subclassInterfaceSuffixes.some(suffix => interfaceType?.name.endsWith(suffix));
      const isRequired = interfaceType !== undefined && !isForSubclasses;
      if (isRequired) {
        found.push(interfaceType);
      }
    }

    return found;
  }

  protected isActivatable(type: TypeInfo) {
    const isDefaultActivation = findAttribute({
      attributes: type.attributes,
      name: ACTIVATABLE_ATTRIBUTE
    }).some(attribute => typeof attribute.fixed[0] === "number");
    if (isDefaultActivation) {
      return true;
    }

    return findAttribute({
      attributes: type.attributes,
      name: COMPOSABLE_ATTRIBUTE
    }).some(attribute => {
      const factoryName = nameOfString(attribute.fixed[0]);
      const factory = factoryName === null ? undefined : this.index.find(factoryName);
      const isPublic = attribute.fixed[1] === PUBLIC_COMPOSITION;
      const hasDefaultFactory = factory?.methods
        .some(method => method.parameters.length === FACTORY_PARAMETERS) === true;
      return isPublic && hasDefaultFactory;
    });
  }

  protected contentPropertyOf(type: TypeInfo) {
    const [attribute] = findAttribute({
      attributes: type.attributes,
      name: CONTENT_PROPERTY_ATTRIBUTE
    });
    const name = attribute?.named.get("Name");
    return typeof name === "string" ? name : null;
  }

  protected ancestry(type: TypeInfo) {
    const chain: TypeInfo[] = [];
    for (let current: TypeInfo | undefined = type; current !== undefined;) {
      chain.push(current);
      current = current.base === null ? undefined : this.index.find(current.base);
    }

    return chain;
  }

  protected isRoot(type: TypeInfo) {
    return rootClasses.some(root => sameType({
      left: root,
      right: type
    }));
  }
}
