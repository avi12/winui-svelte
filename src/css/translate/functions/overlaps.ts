// Which properties can set the same thing, so that the later of two in a rule
// must still win once one of them moves to a rule of its own.

const WORD_END = "-";
const ALL = "all";
const VENDOR_PREFIX = /^-(?:webkit|winui)-/u;

/** Shorthands whose longhands do not start with their first word. */
const FAMILIES: readonly ReadonlySet<string>[] = [
  new Set(["inset", "top", "right", "bottom", "left", "position"]),
  new Set(["font", "line"]),
  new Set(["gap", "row", "column", "grid", "columns"]),
  new Set(["place", "align", "justify"]),
  new Set(["translate", "scale", "rotate", "transform"]),
  new Set(["width", "inline"]),
  new Set(["height", "block"])
];

function firstWord(property: string) {
  return property.replace(VENDOR_PREFIX, "").split(WORD_END)[0] ?? "";
}

/** Whether two properties may set the same thing: one name starts as the other does, or they are of one family. */
export function mayOverlap({ first, second }: {
  first: string;
  second: string;
}) {
  const [firstOf, secondOf] = [firstWord(first), firstWord(second)];
  const isEverything = first === ALL || second === ALL;
  return isEverything || firstOf === secondOf || FAMILIES.some(family => family.has(firstOf) && family.has(secondOf));
}
