import { TypeSignatureKind } from "#scripts/codegen/metadata/winmd/types.ts";
import { createdCollections, madeFromProps, reservedKeys, unslottedProperties, unslottedSuffixes } from "#scripts/codegen/tables.ts";
import type { PropertyInfo, TypeSignature } from "#scripts/codegen/metadata/winmd.ts";
import { fullName } from "#scripts/codegen/metadata/winmd.ts";
import { camelCase, kebabCase } from "#src/renderer/tree/markup.js";
import { SlotKind } from "#scripts/codegen/metadata/model/types.ts";
import type { ClassModel } from "#scripts/codegen/metadata/model/types.ts";
import { MemberBuilder } from "#scripts/codegen/metadata/model/member-builder.ts";

const ATTACHED_SEPARATOR = ".";

const OBJECT_NAME = "Object";

// Image.Source is a snippet slot like ImageBrush.ImageSource, though "Source" names state elsewhere.
const IMAGE_SOURCE_NAME = "Microsoft.UI.Xaml.Media.ImageSource";

// The collections whose items markup can fill.
const vectorNames = new Set(["IVector`1", "IObservableVector`1"]);

interface SlotCandidate {
  model: ClassModel;
  member: PropertyInfo;
}

/** A class's child slots. */
export class SlotBuilder extends MemberBuilder {
  private readonly controlInterfaces = new Set<string>();

  // The interfaces the classes of the hierarchy implement: a collection of
  // ICommandBarElement takes the controls that implement it.
  protected noteInterfaces(model: ClassModel) {
    const references = this.index.find(model.type)?.interfaces ?? [];
    for (const name of references.flatMap(reference => reference.type === null ? [] : [fullName(reference.type)])) {
      this.controlInterfaces.add(name);
    }
  }

  // A type a control can be: Object, a class of the hierarchy, or an
  // interface one implements.
  private takesControl(signature: TypeSignature) {
    const isObject = signature.kind === TypeSignatureKind.PRIMITIVE && signature.name === OBJECT_NAME;
    if (isObject) {
      return true;
    }

    const isClassReference = signature.kind === TypeSignatureKind.NAMED && !signature.isValueType;
    if (!isClassReference) {
      return false;
    }

    const type = this.index.find(signature.type);
    const isInHierarchy = type !== undefined && this.ancestry(type).some(ancestor => this.isRoot(ancestor));
    return isInHierarchy || this.controlInterfaces.has(fullName(signature.type));
  }

  // The item type of a collection: an IVector<T> property, or a class that
  // implements one (a panel's UIElementCollection).
  private itemTypeOf(signature: TypeSignature) {
    const isNamed = signature.kind === TypeSignatureKind.NAMED;
    const declared = isNamed ? this.index.find(signature.type) : undefined;
    const implemented = isNamed ? declared?.interfaces.map(reference => reference.signature) : [signature];
    const vector = implemented?.find(candidate => candidate?.kind === TypeSignatureKind.GENERIC && vectorNames.has(candidate.type.name));
    return vector?.kind === TypeSignatureKind.GENERIC ? vector.args[0] ?? null : null;
  }

  private isSlotted({ name, type }: {
    name: string;
    type: TypeSignature;
  }) {
    const isImageSource = type.kind === TypeSignatureKind.NAMED && fullName(type.type) === IMAGE_SOURCE_NAME;
    const isUnslottedName = !isImageSource && unslottedProperties.has(name);
    const isUnslotted = isUnslottedName || unslottedSuffixes.some(suffix => name.endsWith(suffix));
    return !isUnslotted && !reservedKeys.has(camelCase(name));
  }

  // A settable property typed as a control or Object, or as a collection of
  // controls (MapControl.Layers): a snippet of controls fills it, in the
  // collection it holds.
  private valueSlotOf({ model, member }: SlotCandidate) {
    const property = model.properties.find(candidate => candidate.winName === member.name);
    const item = member.type.kind === TypeSignatureKind.GENERIC ? this.itemTypeOf(member.type) : null;
    const isControlCollection = item !== null && this.takesControl(item);
    const isValueSlot = property !== undefined && (this.takesControl(member.type) || isControlCollection);
    if (!isValueSlot) {
      return null;
    }

    return {
      key: property.key,
      winName: member.name,
      kind: SlotKind.VALUE,
      elementName: property.key,
      collection: null
    };
  }

  // The collection classes a component registers: the renderer makes them
  // from the registry, and only a component that can be one of their items
  // needs them there.
  protected deriveRegisters(model: ClassModel) {
    model.registers.push(...madeFromProps.get(model.type.name) ?? []);
    const levels: string[] = [];
    for (let level: ClassModel | null = model; level !== null; level = level.parent) {
      levels.push(fullName(level.type));
    }

    const collections = new Map([...createdCollections.values()].map(type => [fullName(type), type]));
    for (const collection of collections.values()) {
      const item = this.itemTypeOf({
        kind: TypeSignatureKind.NAMED,
        type: collection,
        isValueType: false
      });
      const isItem = item?.kind === TypeSignatureKind.NAMED && levels.includes(fullName(item.type));
      const isRegistered = isItem && model.isComponent;
      if (isRegistered) {
        model.registers.push(collection);
      }
    }
  }

  // A collection of controls the class holds, but not the one its children
  // fill.
  private collectionSlotOf({ model, member }: SlotCandidate) {
    // A settable property is a value, unless the renderer makes its collection;
    // the content is the children.
    const collection = createdCollections.get(member.name) ?? null;
    const isValue = member.hasSetter && collection === null;
    const isFilledElsewhere = isValue || member.name === model.contentProperty;
    if (isFilledElsewhere) {
      return null;
    }

    const item = this.itemTypeOf(member.type);
    const isCollectionSlot = item !== null && this.takesControl(item);
    if (!isCollectionSlot) {
      return null;
    }

    return {
      key: camelCase(member.name),
      winName: member.name,
      kind: SlotKind.COLLECTION,
      elementName: camelCase(member.name),
      collection
    };
  }

  // The properties of a level markup fills with controls.
  protected deriveSlots(model: ClassModel) {
    const type = this.index.find(model.type);
    const members = type === undefined ? [] : this.instanceInterfaces(type).flatMap(entry => entry.properties);
    const seen = new Set<string>();
    for (const member of members.filter(entry => this.isSlotted(entry))) {
      const candidate = {
        model,
        member
      };
      const slot = this.valueSlotOf(candidate) ?? this.collectionSlotOf(candidate);
      const isNew = slot !== null && !seen.has(slot.winName);
      if (isNew) {
        seen.add(slot.winName);
        model.slots.push(slot);
      }
    }

    for (const attached of model.attached.filter(entry => entry.isSlot)) {
      model.slots.push({
        key: attached.key,
        winName: attached.name,
        kind: SlotKind.VALUE,
        elementName: `${kebabCase(attached.owner.name)}${ATTACHED_SEPARATOR}${kebabCase(attached.name)}`,
        collection: null
      });
    }
  }

  // A class that is a vector of controls itself, below a root: SwipeItems.
  protected deriveHoldsItems(model: ClassModel) {
    const type = this.index.find(model.type);
    const item = type === undefined ? null : this.itemTypeOf({
      kind: TypeSignatureKind.NAMED,
      type: model.type,
      isValueType: false
    });
    model.holdsItems = item !== null && this.takesControl(item);
  }
}
