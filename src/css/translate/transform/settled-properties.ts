import type { ExpansionInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";

// Properties that say what WinUI does already: a value it draws by is read by
// the build and leaves nothing for the window. The values it does not draw by are
// refused with their reason (unsupported/motion-reasons.ts).

const DASHED_NAMES = /^(?:none|all|--[\w-]+(?:\s*,\s*--[\w-]+)*)$/iu;
const SETTLED = new Map([
  ["transform-style", ["preserve-3d"]],
  ["transform-box", ["border-box", "stroke-box", "view-box"]]
]);

function settle({ declaration, reader }: ExpansionInput) {
  const kept = SETTLED.get(declaration.property) ?? [];
  const isKept = kept.includes(declaration.value.trim().toLowerCase());
  if (!isKept) {
    reader.expected(kept.join(", "));
  }

  return [];
}

// An animation finds a named timeline anywhere below the elements around it, which is what a scope opens it to
function settleTimelineScope({ declaration, reader }: ExpansionInput) {
  const isReadable = DASHED_NAMES.test(declaration.value.trim());
  if (!isReadable) {
    reader.expected("none, all or the names of timelines (--page)");
  }

  return [];
}

/** The build's group of `transform-style`, `transform-box` and `timeline-scope`: checked, and nothing for the window. */
export function settledGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: new Map([
      ...[...SETTLED.keys()].map(property => [property, settle] as const),
      ["timeline-scope", settleTimelineScope] as const
    ])
  }] satisfies PropertyGroup[];
}
