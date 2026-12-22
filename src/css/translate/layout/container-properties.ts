import { type ExpansionInput, type GroupInput, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { splitSlash, splitWords } from "#src/css/parse/math/values.js";
import { ContainerKind, registerContainer } from "#src/css/runtime/queries/containers.js";

const TYPE = "container-type";
const NAME = "container-name";
const SHORTHAND = "container";
const CONTAINER_TARGET = "container";
const MAX_SHORTHAND_PARTS = 2;
// The write's value: the kinds, then the names, each space separated.
const WRITE_SEPARATOR = "/";
const SIZE_TYPES: ReadonlySet<string> = new Set(["size", "inline-size"]);

/** The members `container-type` and `container-name` are lowered from, and their shorthand. */
export const CONTAINER_MEMBERS = [TYPE, NAME, SHORTHAND];

// `container: name / type`, the type optional.
function expandContainer({ declaration, reader }: ExpansionInput) {
  const [names = "", type] = splitSlash(declaration.value);
  const parts = splitSlash(declaration.value);
  const isReadable = names !== "" && parts.length <= MAX_SHORTHAND_PARTS;
  if (!isReadable) {
    reader.expected("name / type, such as card / inline-size");
    return [];
  }

  const typeDeclarations = type === undefined ? [] : [longhand({
    declaration,
    property: TYPE,
    value: type
  })];
  return [
    longhand({
      declaration,
      property: NAME,
      value: names
    }),
    ...typeDeclarations
  ];
}

function isContainerKind(word: string): word is ContainerKind {
  return word === ContainerKind.SIZE || word === ContainerKind.SCROLL_STATE;
}

// The kinds a `container-type` makes: `size` or `inline-size`, `scroll-state`, or
// both (`inline-size scroll-state`); null for anything else, an empty set for `normal`.
function kindsOf(typeValue: string) {
  const words = splitWords(typeValue.toLowerCase());
  const kinds = new Set<ContainerKind>();
  for (const word of words) {
    const isSize = SIZE_TYPES.has(word) && !kinds.has(ContainerKind.SIZE);
    const isScrollState = word === ContainerKind.SCROLL_STATE && !kinds.has(ContainerKind.SCROLL_STATE);
    const isNormal = word === "normal" && words.length === 1;
    if (isSize) {
      kinds.add(ContainerKind.SIZE);
    } else if (isScrollState) {
      kinds.add(ContainerKind.SCROLL_STATE);
    } else if (!isNormal) {
      return null;
    }
  }

  return kinds;
}

// A container is an element with a type: it is registered, with its names and kinds,
// for the `@container` rules of the elements under it.
function container(input: GroupInput) {
  const type = input.readers.get(TYPE);
  const names = input.readers.get(NAME);
  const kinds = type === undefined ? new Set<ContainerKind>() : kindsOf(type.declaration.value);
  if (kinds === null) {
    type?.expected("size, inline-size, scroll-state or normal (a style container query has no WinUI meaning)");
    return [];
  }

  const isContainer = kinds.size > 0;
  if (!isContainer) {
    const isNameAlone = names !== undefined && type === undefined;
    if (isNameAlone) {
      names.warn("container-name does nothing without a container-type");
    }

    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: CONTAINER_TARGET,
    value: [[...kinds].join(" "), splitWords(names?.declaration.value ?? "").join(" ")].join(WRITE_SEPARATOR)
  } as const];
}

/** `container-type`, `container-name` and `container`: the element is a container for what it holds. */
export function containerGroups() {
  return [{
    members: [TYPE, NAME],
    lower: container,
    shorthands: new Map([[SHORTHAND, expandContainer]]),
    writes: {
      [CONTAINER_TARGET]({ control, value }) {
        const [kinds = "", names = ""] = value.split(WRITE_SEPARATOR);
        return registerContainer({
          control,
          names,
          kinds: new Set(splitWords(kinds).filter(isContainerKind))
        });
      }
    }
  } satisfies PropertyGroup];
}
