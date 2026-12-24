import { type GroupInput, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";

// `view-transition-name`: the name `document.startViewTransition` pairs an
// element by, the element named alike before the update flying to the one
// named alike after it as a WinUI connected animation. The name is kept on the
// control (src/renderer/host/transition/view-transition-names.ts); no Style sets it.

const VIEW_TRANSITION_NAME = "view-transition-name";
const NAME_TARGET = "view-transition-name";
const NO_NAME = "none";
const CUSTOM_IDENT = /^-?[a-z_][\w-]*$/iu;
const AUTO = "auto";
const MATCH_ELEMENT = "match-element";
// The keywords no name may be.
const RESERVED = new Set(["initial", "inherit", "unset", "revert", "revert-layer", "default"]);

// The names made up for elements that match themselves alone, before the update and after it.
const ownNames = new WeakMap<object, string>();
const counter = { last: 0 };

function ownNameOf(control: object) {
  const known = ownNames.get(control);
  const isNamed = known !== undefined;
  if (isNamed) {
    return known;
  }

  counter.last++;
  const name = `-winui-${MATCH_ELEMENT}-${counter.last}`;
  ownNames.set(control, name);
  return name;
}

// `match-element` is a name no other element has, and `auto` the element's own `name` where it has one.
function nameFor({ native, control, value }: WriteContext) {
  const isMatched = value === AUTO || value === MATCH_ELEMENT;
  if (!isMatched) {
    return value;
  }

  const given = value === AUTO ? native.read({
    control,
    property: "name"
  }) : "";
  const hasName = typeof given === "string" && given !== "";
  return hasName ? given : ownNameOf(control);
}

/** What a window does with a name: the seam of the write handler, so it runs under `node --test`. */
export interface ViewTransitionHost {
  /** Names the control; returns what takes the name away. */
  name(input: {
    control: object;
    name: string;
  }): () => void;
}

function lowerName(input: GroupInput) {
  const reader = input.reading(VIEW_TRANSITION_NAME);
  const word = reader.single();
  const isNone = word === null || word.toLowerCase() === NO_NAME;
  if (isNone) {
    return [];
  }

  const isReserved = RESERVED.has(word.toLowerCase());
  if (isReserved) {
    reader.error(`${VIEW_TRANSITION_NAME}: "${word}" is no name; write none, auto, match-element or a name such as hero`);
    return [];
  }

  const isName = CUSTOM_IDENT.test(word);
  if (!isName) {
    reader.expected("none or a name such as hero");
    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: NAME_TARGET,
    value: [AUTO, MATCH_ELEMENT].includes(word.toLowerCase()) ? word.toLowerCase() : word
  } as const];
}

/** The members the view transition group is lowered from. */
export const VIEW_TRANSITION_MEMBERS = [VIEW_TRANSITION_NAME];

/**
 * The property group of `view-transition-name`. `host` is what keeps the
 * name: the window's is `winui-svelte/css/view-transition`'s; the build needs none.
 */
export function viewTransitionGroups(host?: ViewTransitionHost) {
  return [{
    members: VIEW_TRANSITION_MEMBERS,
    lower: lowerName,
    writes: {
      [NAME_TARGET]: context => host === undefined ? null : host.name({
        control: context.control,
        name: nameFor(context)
      })
    }
  }] satisfies PropertyGroup[];
}
