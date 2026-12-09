import { MemberDocKind } from "#scripts/codegen/documentation/member-doc-kind.ts";
import type { AttachedModel, BindableModel, ClassModel, EventModel, ObservedModel, PropertyModel } from "#scripts/codegen/metadata/model.ts";
import { chain } from "#scripts/codegen/emit/shared/constants.ts";
import type { Converter } from "#scripts/codegen/emit/shared/converters.ts";
import { attachedType, converterOf, enumInputTypes, enumName, inputTypeOf, isPlainProperty, memberType, plainConverterOf, propertyType, valueExpression } from "#scripts/codegen/emit/shared/types.ts";
import type { LevelImports } from "#scripts/codegen/emit/shared/imports.ts";
import { attachedDocLines, memberDocLines } from "#scripts/codegen/emit/shared/docs.ts";

export function emitProperty({ property, level, imports, isSlot }: {
  property: PropertyModel;
  level: ClassModel;
  imports: LevelImports;
  isSlot: boolean;
}) {
  const className = level.type.name;
  imports.note(property);
  const method = property.isContent ? "contentProperty" : "property";
  const isPlain = isPlainProperty(property);
  const isEnum = enumInputTypes.has(property.kind) && !property.isContent;
  const converter = plainConverterOf(property);
  const isGrouped = isPlain || isEnum || converter !== null;
  return {
    member: [
      ...memberDocLines({
        level,
        kind: MemberDocKind.PROPERTY,
        winName: property.winName,
        inputType: inputTypeOf(property)
      }),
      `  ${property.key}?: ${memberType({
        property,
        className,
        isSlot
      })};`
    ].join("\n"),
    plainKey: isPlain ? property.key : null,
    enumTable: isEnum ? `${property.key}: ${enumName(property)}` : null,
    converterEntry: converter === null ? null : `${property.key}: ${converter}`,
    body: isGrouped ? [] : [
      `  link.${method}({`,
      "    props,",
      `    key: "${property.key}",`,
      "    apply(value) {",
      `      control.${property.key} = ${valueExpression(property)};`,
      "    }",
      "  });"
    ]
  };
}

// What a setter's apply reads from its owner's module: the owner, and the
// enum its value is converted through.
function attachedOwnerExports(attached: AttachedModel) {
  const isEnum = enumInputTypes.has(attached.kind);
  return isEnum ? [attached.owner.name, enumName(attached)] : [attached.owner.name];
}

export function emitAttached({ attached, imports, isSlot }: {
  attached: AttachedModel;
  imports: LevelImports;
  isSlot: boolean;
}) {
  imports.noteLazy(attached);
  const type = attachedType(attached);
  const isOwnerTyped = type.includes(`typeof ${attached.owner.name}.`);
  if (isOwnerTyped) {
    imports.bindingTypes.add(attached.owner.name);
  }

  const enumNames = attachedOwnerExports(attached);
  const write = `${attached.owner.name}.${attached.setter}(control, ${valueExpression(attached)});`;
  const { aliasOf } = attached;
  const body = aliasOf === undefined
    ? [`        ${write}`]
    : [`        if (props.${aliasOf} === undefined) {`, `          ${write}`, "        }"];
  return {
    member: [
      ...attachedDocLines(attached),
      `  ${attached.key}?: ${isSlot ? `${type} | Snippet` : type} | undefined;`
    ].join("\n"),
    owner: attached.owner.name,
    setter: [
      `      ${attached.key}({ ${enumNames.join(", ")} }, value) {`,
        ...body,
      "      }"
    ]
  };
}

// One link per owner: each prop's setter runs on the owner's module, which
// the app has loaded under the owner's name.
export function attachedBody(entries: ReturnType<typeof emitAttached>[]) {
  const owners = new Set(entries.map(entry => entry.owner));
  return [...owners].flatMap(owner => [
    "  link.attached({",
    "    props,",
    `    owner: "${owner}",`,
    "    setters: {",
    entries.filter(entry => entry.owner === owner).map(entry => entry.setter.join("\n")).join(",\n"),
    "    }",
    "  });"
  ]);
}

// What a bindable prop reads the control's value through: the bindings read an
// Object property back as unknown, and a date as a struct.
function readExpression({ converter, imports, access }: {
  converter: Converter | undefined;
  imports: LevelImports;
  access: string;
}) {
  const hasConverter = converter !== undefined;
  if (!hasConverter) {
    return access;
  }

  const { readBack } = converter;
  const isRead = readBack !== undefined;
  if (!isRead) {
    return access;
  }

  imports.convert.add(readBack);
  return `${readBack}(${access})`;
}

export function emitBindable({ bindable, property, imports }: {
  bindable: BindableModel;
  property: PropertyModel;
  imports: LevelImports;
}) {
  imports.note(property);
  const subscribers = bindable.events.map(name => `      handler => control.on${name}(handler)`);
  const read = readExpression({
    converter: converterOf(property),
    imports,
    access: `control.${bindable.key}`
  });
  return [
    "  link.bindable({",
    "    bound,",
    `    key: "${bindable.key}",`,
    "    access: {",
    `      read: () => ${read},`,
    "      write(value) {",
    `        control.${bindable.key} = ${valueExpression(property)};`,
    "      }",
    "    },",
    "    subscribers: [",
    subscribers.join(",\n"),
    "    ]",
    "  });"
  ];
}

export function emitObserved({ observed, level, imports }: {
  observed: ObservedModel;
  level: ClassModel;
  imports: LevelImports;
}) {
  const className = level.type.name;
  imports.noteReadOnly(observed);
  const read = readExpression({
    converter: converterOf(observed),
    imports,
    access: `control.${observed.key}`
  });
  const type = propertyType({
    property: {
      ...observed,
      isContent: false
    },
    className
  });
  return {
    member: [
      ...memberDocLines({
        level,
        kind: MemberDocKind.PROPERTY,
        winName: observed.winName
      }),
      `  ${observed.key}?: ${type} | undefined;`
    ].join("\n"),
    body: [
      "  observe({",
      "    link,",
      "    bound,",
      `    key: "${observed.key}",`,
      `    read: () => ${read},`,
      "    subscribers: [",
      observed.events.map(name => `      handler => control.on${name}(handler)`).join(",\n"),
      "    ]",
      "  });"
    ]
  };
}

function eventNames({ title, events }: {
  title: string;
  events: readonly EventModel[];
}) {
  const hasEvents = events.length > 0;
  if (!hasEvents) {
    return [];
  }

  return [`    ${title}: [\n${events.map(event => `      "${event.winName}"`).join(",\n")}\n    ]`];
}

// One call per level: the names of its events, those whose delegate takes
// (sender, arguments) apart from the others.
export function emitEvents(events: readonly EventModel[]) {
  const hasEvents = events.length > 0;
  if (!hasEvents) {
    return [];
  }

  const lists = [
    ...eventNames({
      title: "names",
      events: events.filter(event => event.isPair === true)
    }),
    ...eventNames({
      title: "raw",
      events: events.filter(event => event.isPair !== true)
    })
  ];
  return ["", "  link.events({", "    props,", "    control,", lists.join(",\n"), "  });"];
}

// The props the control gives back, bindables and observed state, of the
// level and everything it inherits, in the order the component destructures
// them.
export function allBindables(level: ClassModel) {
  return chain(level).flatMap(entry => [...entry.bindables, ...entry.observed]);
}

// Whether the level or one it inherits is a collection of controls itself.
export function holdsItems(level: ClassModel) {
  return chain(level).some(entry => entry.holdsItems);
}
