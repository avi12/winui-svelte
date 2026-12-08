import type { TypeDocumentation } from "#scripts/codegen/documentation/documentation.ts";
import type { PropertyKind } from "#scripts/codegen/tables.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";

export interface PropertyModel {
  winName: string;
  key: string;
  kind: PropertyKind;
  enumType: TypeName | null;
  // The property the markup's content stands for: a child writes it.
  isContent: boolean;
}

/** How a <property> element fills a property: with one value, or a collection's items. */
export const SlotKind = {
  VALUE: "value",
  COLLECTION: "collection"
} as const;

export type SlotKind = (typeof SlotKind)[keyof typeof SlotKind];

// A property markup fills with controls, through a <property> element the
// component renders a snippet prop in: a value (Pane, Header, Flyout) or the
// items of a collection the class holds (MenuItems, PrimaryCommands).
export interface SlotModel {
  key: string;
  winName: string;
  kind: SlotKind;
  // The name of the <property> element that carries the snippet: the prop's
  // own, or for an attached property `owner.property` in kebab case, which
  // the renderer sets through the owner.
  elementName: string;
  // The class of the collection the renderer makes when the property holds
  // none (createdCollections in tables.ts), or null.
  collection: TypeName | null;
}

export interface EventModel {
  winName: string;
  key: string;
  /** Whether the delegate takes (sender, arguments), as every XAML event's does. */
  isPair?: boolean;
  /** The runtime class of the arguments; absent when they are an object or not a class the bindings hold. */
  argsType?: TypeName;
  /** The class that declares the event and documents it, where the level only implements it. */
  declarer?: DocumentedType;
}

export interface DocumentedType {
  type: TypeName;
  documentation?: TypeDocumentation | undefined;
}

export interface BindableModel {
  key: string;
  winName: string;
  events: string[];
}

export interface AttachedModel {
  key: string;
  owner: TypeName;
  // The attached property's name as WinUI has it (ToolTip, AttachedFlyout).
  name: string;
  setter: string;
  // Whether a snippet fills it (attachedOwners in tables.ts).
  isSlot: boolean;
  // What the owner's documentation says about the property, absent where it
  // says nothing.
  documentation?: string;
  kind: PropertyKind;
  enumType: TypeName | null;
  // The class whose level holds it: the narrowest type the setter takes.
  target: string;
  // The prop this one is another name for, which wins when both are given (attachedAliases in tables.ts).
  aliasOf?: string;
  // Whether an enum prop takes its member names in lowercase too.
  isLowercase?: boolean;
}

// Read-only state the control exposes one-way (observedProperties in tables.ts):
// the prop is bindable, written by the control and never to it.
export interface ObservedModel {
  key: string;
  winName: string;
  kind: PropertyKind;
  enumType: TypeName | null;
  events: string[];
}

export interface ClassModel {
  type: TypeName;
  tag: string;
  parent: ClassModel | null;
  isComponent: boolean;
  // The property the class's children are, own or inherited.
  contentProperty: string | null;
  declaresContent: boolean;
  properties: PropertyModel[];
  events: EventModel[];
  attached: AttachedModel[];
  bindables: BindableModel[];
  observed: ObservedModel[];
  slots: SlotModel[];
  // The class is itself a collection of controls (SwipeItems): its children
  // are its items.
  holdsItems: boolean;
  // The collection classes the component registers beside its own: those
  // whose items it can be.
  registers: TypeName[];
  // The folder of src/components/generated the level is written to: empty for
  // WinUI, the component winmd's own for an extra package (Win2D).
  folder: string;
  // What WinUI's documentation says about the class and its properties and
  // events; absent where the package ships none (Win2D).
  documentation?: TypeDocumentation;
}

export interface Model {
  // Empty for the WinUI components, else the folder of the extra package they are for.
  folder: string;
  classes: ClassModel[];
  // Every enum the properties name, for the bindings.
  enums: TypeName[];
  // Statics-only classes the attached properties are set through.
  owners: TypeName[];
  // Components the metadata activates but the generator leaves out.
  excluded: {
    name: string;
    reason: string;
  }[];
}
