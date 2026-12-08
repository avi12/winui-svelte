import { TypeSignatureKind } from "#scripts/codegen/metadata/winmd/types.ts";
import { attachedText } from "#scripts/codegen/documentation/documentation.ts";
import { attachedAliases, attachedOwners, bindableEvents, createdCollections, hostOwnedBindables, implementingSubclasses, kindOfProperty, neverBindable, observedProperties, PropertyKind, reservedKeys, skippedProperties, unimplementedEvents } from "#scripts/codegen/tables.ts";
import type { TypeInfo, TypeName, TypeSignature } from "#scripts/codegen/metadata/winmd.ts";
import { fullName, TypeAttribute } from "#scripts/codegen/metadata/winmd.ts";
import { hasStyleTarget } from "#src/components/elements/style-targets.js";
import { camelCase, eventPropName } from "#src/renderer/tree/markup.js";
import type { AttachedModel, ClassModel } from "#scripts/codegen/metadata/model/types.ts";
import { findAttribute, folderOf, nameOfString } from "#scripts/codegen/metadata/model/attributes.ts";
import { TypeClassifier } from "#scripts/codegen/metadata/model/type-classifier.ts";

const STATIC_ATTRIBUTE = "Windows.Foundation.Metadata.StaticAttribute";

const ATTACHED_SETTER_PREFIX = "Set";

const ATTACHED_SETTER_PARAMETERS = 2;

const CHANGED_SUFFIX = "Changed";

const EVENT_PARAMETER_COUNT = 2;

const targetTypes = new Set(["DependencyObject", "UIElement", "FrameworkElement", "Timeline"]);

/** A class's properties, events, bindables and attached properties. */
export class MemberBuilder extends TypeClassifier {
  protected readonly owners = new Map<string, TypeName>();

  protected readonly attachedByTarget = new Map<string, AttachedModel[]>();

  protected fillMembers({ model, type }: {
    model: ClassModel;
    type: TypeInfo;
  }) {
    const interfaces = this.instanceInterfaces(type);
    const seenProperties = new Set<string>();
    for (const member of interfaces.flatMap(entry => entry.properties)) {
      const key = camelCase(member.name);
      const isFilled = createdCollections.has(member.name);
      const isSkippedByName = skippedProperties.has(member.name)
        || skippedProperties.has(`${model.type.name}.${member.name}`);
      const isSkipped = isSkippedByName || reservedKeys.has(key) || isFilled;
      const isNew = !seenProperties.has(member.name);
      const isWritableProperty = member.hasSetter && !isSkipped && isNew;
      if (isWritableProperty) {
        seenProperties.add(member.name);
        const { kind: classified, enumType } = this.classify(member.type);
        const overriddenKind = kindOfProperty.get(`${model.type.name}.${member.name}`);
        const isOverridden = overriddenKind !== undefined && classified === PropertyKind.STRING;
        const kind = isOverridden ? overriddenKind : classified;
        const isStyleWithoutElement = kind === PropertyKind.STYLE && !hasStyleTarget(key);
        if (isStyleWithoutElement) {
          throw new Error(`${model.type.name}.${key} takes a Style: add the element it styles to src/components/elements/style-targets.ts`);
        }

        model.properties.push({
          winName: member.name,
          key,
          kind,
          enumType,
          isContent: member.name === model.contentProperty && model.contentProperty !== null
        });
      }
    }

    this.fillObserved({
      model,
      type,
      seenProperties
    });

    this.fillEvents({
      model,
      type
    });

    model.properties.sort((left, right) => left.key.localeCompare(right.key));
    model.events.sort((left, right) => left.key.localeCompare(right.key));
  }

  private fillEvents({ model, type }: {
    model: ClassModel;
    type: TypeInfo;
  }) {
    const seenEvents = new Set<string>(unimplementedEvents.get(fullName(model.type)));
    const declared = this.instanceInterfaces(type).flatMap(entry => entry.events);
    const { declarer, events } = this.implementedHere(model);
    for (const member of [...declared, ...events]) {
      if (!seenEvents.has(member.name)) {
        seenEvents.add(member.name);
        const key = eventPropName(member.name);
        const clash = model.events.find(event => event.key === key);
        if (clash) {
          throw new Error(`${model.type.name} has events ${clash.winName} and ${member.name}, which are both ${key} in lowercase`);
        }

        const delegate = this.delegateOf(member.handler);
        model.events.push({
          winName: member.name,
          key,
          ...declarer !== undefined && events.includes(member) && {
            declarer
          },
          ...delegate.isPair && {
            isPair: true
          },
          ...delegate.argsType !== undefined && {
            argsType: delegate.argsType
          }
        });
      }
    }
  }

  // The events a base class leaves unimplemented that this class implements
  // (implementingSubclasses in tables.ts).
  private implementedHere(model: ClassModel) {
    const base = implementingSubclasses.get(fullName(model.type));
    const type = base === undefined ? undefined : this.index.find(base);
    if (type === undefined) {
      return {
        declarer: undefined,
        events: []
      };
    }

    const names = new Set(unimplementedEvents.get(fullName(type)));
    return {
      declarer: {
        type,
        documentation: this.documentation.get(fullName(type))
      },
      events: this.instanceInterfaces(type).flatMap(entry => entry.events).filter(event => names.has(event.name))
    };
  }

  // What a named delegate (RoutedEventHandler, PointerEventHandler...) takes:
  // (sender, arguments) when its Invoke has two parameters, with the arguments'
  // class when it is one of the core bindings. The bindings hand both over as
  // bare objects. A `TypedEventHandler<S, A>` is not here: its binding makes
  // the classes of both and types the callback itself.
  private delegateOf(handler: TypeSignature | null) {
    const parameters = this.delegateParameters(handler);
    const isPair = parameters.length === EVENT_PARAMETER_COUNT;
    const argument = parameters[1];
    const hasArgument = isPair && argument !== undefined;
    return {
      isPair,
      argsType: hasArgument ? this.argumentClass(argument) : undefined
    };
  }

  private delegateParameters(handler: TypeSignature | null) {
    const isNamed = handler?.kind === TypeSignatureKind.NAMED;
    if (!isNamed) {
      return [];
    }

    const invoke = this.index.find(handler.type)?.methods.find(method => method.name === "Invoke");
    return invoke?.parameters.map(parameter => parameter.type) ?? [];
  }

  private argumentClass(signature: TypeSignature) {
    const isNamed = signature.kind === TypeSignatureKind.NAMED;
    if (!isNamed) {
      return undefined;
    }

    const found = this.index.find(signature.type);
    const isInterface = found === undefined || (found.flags & TypeAttribute.INTERFACE) !== 0;
    const isClass = !isInterface && found.base !== null;
    const isCore = folderOf(signature.type.namespace) === "";
    const isReferenceType = !signature.isValueType;
    const isUsable = isClass && isCore && isReferenceType;
    return isUsable ? signature.type : undefined;
  }

  // The read-only properties the control reports changes of
  // (observedProperties in tables.ts).
  private fillObserved({ model, type, seenProperties }: {
    model: ClassModel;
    type: TypeInfo;
    seenProperties: Set<string>;
  }) {
    for (const member of this.instanceInterfaces(type).flatMap(entry => entry.properties)) {
      const events = observedProperties.get(`${type.name}.${member.name}`);
      const isObserved = !member.hasSetter && events !== undefined && !seenProperties.has(member.name);
      if (isObserved) {
        seenProperties.add(member.name);
        const { kind, enumType } = this.classify(member.type);
        model.observed.push({
          winName: member.name,
          key: camelCase(member.name),
          kind,
          enumType,
          events
        });
      }
    }
  }

  private eventsAvailable(model: ClassModel) {
    const names = new Set<string>();
    for (let level: ClassModel | null = model; level !== null; level = level.parent) {
      for (const event of level.events) {
        names.add(event.winName);
      }
    }

    return names;
  }

  protected deriveBindables(model: ClassModel) {
    const available = this.eventsAvailable(model);
    const hostOwned = hostOwnedBindables.get(model.type.name) ?? [];
    const candidatesOf = model.properties
      .filter(entry => !neverBindable.has(entry.winName))
      .filter(entry => !hostOwned.includes(entry.winName));
    for (const property of candidatesOf) {
      const candidates = [...bindableEvents.get(property.winName) ?? [], `${property.winName}${CHANGED_SUFFIX}`];
      const events = candidates.filter(name => available.has(name));
      const hasEvents = events.length > 0;
      if (hasEvents) {
        model.bindables.push({
          key: property.key,
          winName: property.winName,
          events
        });
      }
    }
  }

  // The events of an observed property that the class has, and none of the
  // property's when it has none to say it changed.
  protected deriveObserved(model: ClassModel) {
    const available = this.eventsAvailable(model);
    const observed = model.observed.map(property => ({
      ...property,
      events: property.events.filter(name => available.has(name))
    }));
    model.observed = observed.filter(property => property.events.length > 0);
  }

  // The attached properties, grouped by the level that takes them.
  collectAttached() {
    for (const { owner, prefix, slots = [] } of attachedOwners) {
      const type = this.index.find(owner);
      const isInMetadata = type !== undefined;
      if (!isInMetadata) {
        throw new Error(`${fullName(owner)} is not in the metadata`);
      }

      this.owners.set(fullName(owner), owner);
      for (const attribute of findAttribute({
        attributes: type.attributes,
        name: STATIC_ATTRIBUTE
      })) {
        const statics = nameOfString(attribute.fixed[0]);
        const staticsType = statics === null ? undefined : this.index.find(statics);
        for (const method of staticsType?.methods ?? []) {
          this.collectSetter({
            owner,
            prefix,
            slots,
            method
          });
        }
      }
    }
  }

  private collectSetter({ owner, prefix, slots, method }: {
    owner: TypeName;
    prefix: string;
    slots: string[];
    method: TypeInfo["methods"][number];
  }) {
    const target = method.parameters[0]?.type;
    const value = method.parameters[1]?.type;
    const isSetter = method.name.startsWith(ATTACHED_SETTER_PREFIX)
      && method.parameters.length === ATTACHED_SETTER_PARAMETERS;
    const targetName = target?.kind === TypeSignatureKind.NAMED ? target.type.name : "";
    const isAttachedSetter = isSetter && value !== undefined && targetTypes.has(targetName);
    if (!isAttachedSetter) {
      return;
    }

    const name = method.name.slice(ATTACHED_SETTER_PREFIX.length);
    const isPrefixed = name.toLowerCase().startsWith(prefix.toLowerCase());
    const key = isPrefixed ? camelCase(name) : `${prefix}${name}`;
    const { kind, enumType } = this.classify(value);
    const documentation = attachedText({
      documentation: this.documentation.get(fullName(owner)),
      name
    });
    const model: AttachedModel = {
      key,
      owner,
      name,
      setter: `set${name}`,
      isSlot: slots.includes(name),
      kind,
      enumType,
      target: targetName,
      ...documentation === undefined ? {} : { documentation }
    };
    // A DependencyObject target is every element's; a text element is not one
    // of the automation tree's, so it is left to UIElement.
    const level = targetName === "DependencyObject" ? "UIElement" : targetName;
    const list = this.attachedByTarget.get(level) ?? [];
    list.push(model);
    const alias = attachedAliases.get(key);
    if (alias !== undefined) {
      list.push({
        ...model,
        key: alias.alias,
        aliasOf: key,
        documentation: alias.documentation,
        ...alias.isLowercase === true ? { isLowercase: true } : {}
      });
    }

    this.attachedByTarget.set(level, list);
  }
}
