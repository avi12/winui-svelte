import { documentationAround, loadDocumentation, loadFallback } from "#scripts/codegen/documentation/documentation.ts";
import { bindingsAfterWinapp, COMPONENT_WINMD, componentWinmds, coreClasses, createdCollections, featureClasses, nonConstructible, referenceWinmds, supportClasses, supportEnums } from "#scripts/codegen/tables.ts";
import type { TypeInfo, TypeName } from "./winmd.ts";
import { fullName, TypeAttribute, TypeIndex, WinMdFile } from "./winmd.ts";
import { kebabCase } from "#src/renderer/tree/markup.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ClassModel, Model } from "#scripts/codegen/metadata/model/types.ts";
import { folderOf, isEnumType } from "#scripts/codegen/metadata/model/attributes.ts";
import { SlotBuilder } from "#scripts/codegen/metadata/model/slot-builder.ts";

export { SlotKind } from "#scripts/codegen/metadata/model/types.ts";
export type { AttachedModel, BindableModel, ClassModel, DocumentedType, EventModel, Model, ObservedModel, PropertyModel, SlotModel } from "#scripts/codegen/metadata/model/types.ts";

const FALLBACK_DOCUMENTATION = path.join(import.meta.dirname, "..", "documentation", "documentation-fallback.json");

const lockFileSchema = z.object({
  packages: z.array(z.object({ winmds: z.array(z.string()) }))
});

// The index of the metadata `winapp restore` locked, the file the WinUI
// components are in and the files of the extra packages' (componentWinmds).
export function loadMetadata(lockPath: string) {
  const parsedLock = lockFileSchema.safeParse(JSON.parse(readFileSync(lockPath, "utf8")));
  if (!parsedLock.success) {
    throw new Error(`${lockPath} is not a winapp lock file`);
  }

  const files = parsedLock.data.packages.flatMap(entry => entry.winmds);
  function find(name: string) {
    const found = files.find(file => path.basename(file).toLowerCase() === name.toLowerCase());
    const isFound = found !== undefined;
    if (!isFound) {
      throw new Error(`${name} is not among the winmds in ${lockPath}`);
    }

    return found;
  }
  const index = new TypeIndex();
  const components = new WinMdFile(find(COMPONENT_WINMD));
  index.add(components);
  for (const name of referenceWinmds) {
    index.add(new WinMdFile(find(name)));
  }

  const documented = [COMPONENT_WINMD, ...referenceWinmds, ...componentWinmds.map(extra => extra.winmd)]
    .flatMap(name => documentationAround(find(name)));
  const documentation = loadDocumentation({
    files: documented,
    fallback: loadFallback(FALLBACK_DOCUMENTATION)
  });

  const extras = componentWinmds.map(extra => {
    const file = new WinMdFile(find(extra.winmd));
    index.add(file);
    return {
      extra,
      file
    };
  });
  return {
    index,
    components,
    extras,
    documentation
  };
}

class Builder extends SlotBuilder {
  private readonly classes = new Map<string, ClassModel>();

  readonly excluded: Model["excluded"] = [];

  private levelOf(type: TypeInfo) {
    const key = fullName(type);
    const known = this.classes.get(key);
    const isKnown = known !== undefined;
    if (isKnown) {
      return known;
    }

    const parentType = type.base === null ? undefined : this.index.find(type.base);
    const isTopLevel = this.isRoot(type) || parentType === undefined;
    const parent = isTopLevel ? null : this.levelOf(parentType);
    const declared = this.contentPropertyOf(type);
    const model: ClassModel = {
      type: {
        namespace: type.namespace,
        name: type.name
      },
      tag: kebabCase(type.name),
      parent,
      isComponent: false,
      contentProperty: declared ?? parent?.contentProperty ?? null,
      declaresContent: declared !== null,
      properties: [],
      events: [],
      attached: this.attachedByTarget.get(type.name) ?? [],
      bindables: [],
      observed: [],
      slots: [],
      holdsItems: false,
      registers: [],
      folder: folderOf(type.namespace)
    };
    const documentation = this.documentation.get(key);
    const isDocumented = documentation !== undefined;
    if (isDocumented) {
      model.documentation = documentation;
    }

    this.classes.set(key, model);
    this.fillMembers({
      model,
      type
    });
    return model;
  }

  // `wanted` limits the components to the classes it names (an extra package's).
  build({ components, wanted }: {
    components: WinMdFile;
    wanted?: Set<string>;
  }) {
    this.collectAttached();
    function isWanted(type: TypeInfo) {
      return wanted === undefined || wanted.has(fullName(type));
    }

    const candidates = components.types.filter(type => isWanted(type) && this.isCandidate(type));
    for (const type of candidates) {
      const reason = nonConstructible.get(fullName(type));
      const isExcluded = reason !== undefined;
      if (isExcluded) {
        this.excluded.push({
          name: fullName(type),
          reason
        });
      } else {
        this.levelOf(type).isComponent = true;
      }
    }

    const classes = [...this.classes.values()].sort((left, right) => left.type.name.localeCompare(right.type.name));
    for (const model of classes) {
      this.deriveBindables(model);
      this.deriveObserved(model);
      this.noteInterfaces(model);
    }

    for (const model of classes) {
      this.deriveSlots(model);
      this.deriveHoldsItems(model);
      this.deriveRegisters(model);
    }

    this.checkNames(classes);
    return {
      folder: "",
      classes,
      enums: [...this.enums.values()].sort((left, right) => fullName(left).localeCompare(fullName(right))),
      owners: [...this.owners.values()],
      excluded: this.excluded
    };
  }

  // A class that is a component: not an interface or a static class, below a
  // root, and made by a default constructor.
  private isCandidate(type: TypeInfo) {
    const isInterface = (type.flags & TypeAttribute.INTERFACE) !== 0;
    const isStaticClass = (type.flags & TypeAttribute.ABSTRACT) !== 0 && (type.flags & TypeAttribute.SEALED) !== 0;
    const isClass = !isInterface && !isStaticClass && type.base !== null && !isEnumType(type);
    const hasValueBase = type.base?.name === "ValueType" || type.base?.name === "MulticastDelegate";
    const isInHierarchy = this.ancestry(type).some(ancestor => this.isRoot(ancestor));
    return isClass && !hasValueBase && isInHierarchy && this.isActivatable(type);
  }

  // Two classes of one name in different namespaces cannot share the one
  // import site of the bindings.
  private checkNames(classes: ClassModel[]) {
    const names = new Map<string, string>();
    for (const model of classes) {
      const other = names.get(model.type.name);
      const isDuplicate = other !== undefined;
      if (isDuplicate) {
        throw new Error(`${other} and ${fullName(model.type)} share a name; give one an alias in tables.ts`);
      }

      names.set(model.type.name, fullName(model.type));
    }
  }
}

export function buildModel(lockPath: string) {
  const { index, components, documentation } = loadMetadata(lockPath);
  return new Builder({
    index,
    documentation
  }).build({ components });
}

// The components of each extra package (componentWinmds) as a model of their
// own: only the levels of the package's namespace, whose parents are the
// WinUI levels they derive from.
export function buildExtraModels(lockPath: string) {
  const { index, extras, documentation } = loadMetadata(lockPath);
  return extras.map(({ extra, file }) => {
    const model = new Builder({
      index,
      documentation
    }).build({
      components: file,
      wanted: new Set(extra.classes)
    });
    return {
      ...model,
      folder: extra.folder,
      classes: model.classes.filter(level => level.folder === extra.folder)
    };
  });
}

/** The enums the props take and the hand-written conversions use, by name. */
export function enumsOf(model: Model) {
  const all = new Map([...model.enums, ...supportEnums].map(type => [fullName(type), type]));
  return [...all.values()].sort((left, right) => left.name.localeCompare(right.name));
}

// Every class the bindings must hold for the model: the hierarchy, the
// enums, the owners of the attached properties and what conversions use.
export function bindingClasses(model: Model) {
  const all = new Map<string, TypeName>();
  for (const level of model.classes) {
    all.set(fullName(level.type), level.type);
  }

  const isExtra = model.folder !== "";
  if (isExtra) {
    return [...all.values(), ...model.enums.filter(type => folderOf(type.namespace) === model.folder)]
      .sort((left, right) => fullName(left).localeCompare(fullName(right)));
  }

  const created = createdCollections.values();
  for (const type of [...model.enums, ...model.owners, ...supportClasses, ...supportEnums, ...created]) {
    all.set(fullName(type), type);
  }

  return [...all.values()].sort((left, right) => fullName(left).localeCompare(fullName(right)));
}

// What `winapp restore` is asked to generate: the same classes without the
// enums, which the generator pulls in as the dependencies of the classes that
// use them (asked for by name as well, it generates them twice and stops).
export function requestedClasses(model: Model) {
  const enums = new Set([...model.enums, ...supportEnums].map(fullName));
  const classes = new Map<string, TypeName>();
  for (const type of [...bindingClasses(model), ...coreClasses, ...featureClasses]) {
    classes.set(fullName(type), type);
  }

  return [...classes.values()].filter(type => !enums.has(fullName(type)) && !bindingsAfterWinapp.has(fullName(type)));
}
