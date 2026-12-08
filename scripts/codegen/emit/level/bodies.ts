import { MemberDocKind } from "#scripts/codegen/documentation/member-doc-kind.ts";
import type { ClassModel, SlotModel } from "#scripts/codegen/metadata/model.ts";
import { SlotKind } from "#scripts/codegen/metadata/model.ts";
import type { TypeName } from "#scripts/codegen/metadata/winmd.ts";
import { camelCase, kebabCase } from "#src/renderer/tree/markup.js";
import { chain } from "#scripts/codegen/emit/shared/constants.ts";
import { eventType, memberType, slotKeysOf } from "#scripts/codegen/emit/shared/types.ts";
import type { LevelImports } from "#scripts/codegen/emit/shared/imports.ts";
import { ATTACHED_PROP_DOC, childrenDocLines, memberDocLines } from "#scripts/codegen/emit/shared/docs.ts";
import { attachedBody, emitAttached, emitBindable, emitEvents, emitObserved, emitProperty, holdsItems } from "#scripts/codegen/emit/level/members.ts";

// The <property> element a snippet fills its property through, rendered
// while the prop holds one.
// A property whose collection the renderer makes names its class's tag.
function propertyBlock({ key, snippet, isSnippetTested, collection }: {
  key: string;
  snippet: string;
  isSnippetTested: boolean;
  collection: TypeName | null;
}) {
  const condition = isSnippetTested ? `isSnippet(${snippet})` : snippet;
  const attribute = collection === null ? "" : ` collection="${kebabCase(collection.name)}"`;
  return [`{#if ${condition}}`, `  <property name="${key}"${attribute}>{@render ${snippet}()}</property>`, "{/if}"];
}

// What the component renders inside its element: its children in the
// property they fill, and each slot prop that holds a snippet in its own.
// The content property also takes a snippet prop when it is a value
// (`content`), which the children win over.
export function slotMarkup({ level, bindables, isHosted, owned }: {
  level: ClassModel;
  bindables: string[];
  isHosted: boolean;
  owned: string[];
}) {
  const contentKey = level.contentProperty === null ? null : camelCase(level.contentProperty);
  const slots = chain(level).flatMap(entry => entry.slots).filter(slot => !owned.includes(slot.key));
  function sourceOf(slot: SlotModel) {
    return bindables.includes(slot.key) ? slot.key : `rest.${slot.key}`;
  }

  const contentSlot = slots.find(slot => slot.key === contentKey);
  const hasContent = contentKey !== null && !isHosted;
  const content = hasContent ? [
    "{#if children}",
    `  <property name="${contentKey}">{@render children()}</property>`,
    ...contentSlot === undefined ? [] : [
      `{:else if isSnippet(${sourceOf(contentSlot)})}`,
      `  <property name="${contentKey}">{@render ${sourceOf(contentSlot)}()}</property>`
    ],
    "{/if}"
  ] : [];
  const isItemsRendered = holdsItems(level) && !isHosted;
  const items = isItemsRendered ? ["{#if children}", "  {@render children()}", "{/if}"] : [];
  const others = slots.filter(slot => slot.key !== contentKey).flatMap(slot => propertyBlock({
    key: slot.elementName,
    snippet: sourceOf(slot),
    isSnippetTested: slot.kind === SlotKind.VALUE,
    collection: slot.collection
  }));
  return [...content, ...items, ...others];
}

function emitPropertyBody({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const bindableKeys = new Set(level.bindables.map(bindable => bindable.key));
  const slotKeys = slotKeysOf({
    level,
    kind: SlotKind.VALUE
  });
  const attached = level.attached.map(entry => emitAttached({
    attached: entry,
    imports,
    isSlot: slotKeys.has(entry.key)
  }));
  const properties = level.properties
    .filter(property => !bindableKeys.has(property.key))
    .map(property => emitProperty({
      property,
      level,
      imports,
      isSlot: slotKeys.has(property.key)
    }));
  const plainKeys = properties.flatMap(entry => entry.plainKey === null ? [] : [entry.plainKey]);
  const hasPlain = plainKeys.length > 0;
  const plain = hasPlain ? [
    "  link.plain({",
    "    props,",
    "    control,",
    `    keys: [${plainKeys.map(key => `"${key}"`).join(", ")}]`,
    "  });"
  ] : [];
  const enumTables = properties.flatMap(entry => entry.enumTable === null ? [] : [entry.enumTable]);
  const hasEnums = enumTables.length > 0;
  const enums = hasEnums ? [
    "  link.enums({",
    "    props,",
    "    control,",
    `    tables: { ${enumTables.join(", ")} }`,
    "  });"
  ] : [];
  const converters = properties.flatMap(entry => entry.converterEntry === null ? [] : [entry.converterEntry]);
  const hasConverters = converters.length > 0;
  const converted = hasConverters ? [
    "  link.converted({",
    "    props,",
    "    control,",
    `    converters: { ${converters.join(", ")} }`,
    "  });"
  ] : [];
  return {
    members: [...attached, ...properties].map(entry => entry.member),
    body: [...plain, ...enums, ...converted, ...attachedBody(attached), ...properties.flatMap(entry => entry.body)]
  };
}

function emitBindableBody({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const className = level.type.name;
  const slotKeys = slotKeysOf({
    level,
    kind: SlotKind.VALUE
  });
  const members: string[] = [];
  const body: string[] = [];
  for (const bindable of level.bindables) {
    const property = level.properties.find(candidate => candidate.key === bindable.key);
    const isProperty = property !== undefined;
    if (!isProperty) {
      throw new Error(`${className}.${bindable.key} is bindable but not a property`);
    }

    // A binding that was never set reads as undefined, and exactOptionalPropertyTypes
    // keeps an optional prop from holding it unless it says so.
    members.unshift(
      [
        ...memberDocLines({
          level,
          kind: MemberDocKind.PROPERTY,
          winName: property.winName
        }),
        `  ${property.key}?: ${memberType({
          property,
          className,
          isSlot: slotKeys.has(property.key)
        })} | undefined;`
      ].join("\n")
    );
    body.push(
      ...emitBindable({
        bindable,
        property,
        imports
      })
    );
  }

  return {
    members,
    body
  };
}

function emitEventBody({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const className = level.type.name;
  return {
    members: level.events.map(event => [
      ...memberDocLines({
        level: event.declarer ?? level,
        kind: MemberDocKind.EVENT,
        winName: event.winName
      }),
      `  ${event.key}?: ${eventType({
        event,
        className,
        imports
      })};`
    ].join("\n")),
    body: emitEvents(level.events)
  };
}

// Only the root of the hierarchy declares `attached`, once for every control.
function emitAttachedBody(level: ClassModel) {
  const hasEvents = level.events.length > 0;
  return {
    members: [`${ATTACHED_PROP_DOC}\n  attached?: AttachedInput;`],
    body: [
      ...hasEvents ? [""] : [],
      "  link.property({",
      "    props,",
      "    key: \"attached\",",
      "    apply(value) {",
      "      setAttached({ control, input: value });",
      "    }",
      "  });"
    ]
  };
}

export function emitLevelBody({ level, imports }: {
  level: ClassModel;
  imports: LevelImports;
}) {
  const isRoot = level.parent === null;
  const properties = emitPropertyBody({
    level,
    imports
  });
  const bindables = emitBindableBody({
    level,
    imports
  });
  const observed = level.observed.map(entry => emitObserved({
    observed: entry,
    level,
    imports
  }));
  const events = emitEventBody({
    level,
    imports
  });
  const attached = isRoot ? [emitAttachedBody(level)] : [];
  const hasChildren = level.declaresContent || level.holdsItems;
  const children = hasChildren ? [[...childrenDocLines(level), "  children?: Snippet;"].join("\n")] : [];
  const collections = level.slots.filter(slot => slot.kind === SlotKind.COLLECTION).map(slot => [
    ...memberDocLines({
      level,
      kind: MemberDocKind.PROPERTY,
      winName: slot.winName
    }),
    `  ${slot.key}?: Snippet;`
  ].join("\n"));
  const body = [
    ...properties.body,
    ...bindables.body,
    ...observed.flatMap(part => part.body),
    ...events.body,
    ...attached.flatMap(part => part.body)
  ];
  // The enum props are set through one table call; the converter stays only
  // where an expression still calls it.
  const isEnumValueUsed = body.some(line => line.includes("enumValue("));
  if (!isEnumValueUsed) {
    imports.convert.delete("enumValue");
  }

  return {
    // The bindables come first among the members, as they do in the component.
    members: [
      ...children,
      ...collections,
      ...bindables.members,
      ...observed.map(part => part.member),
      ...properties.members,
      ...events.members,
      ...attached.flatMap(part => part.members)
    ],
    body
  };
}
