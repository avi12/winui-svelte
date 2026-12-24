import { levels } from "#src/components/generated/metadata.js";

// Which elements take the text color and the font of the element around them.
// A TextBlock does, and a control does not: WinUI's own style of a Button sets
// both, and a Style that says nothing leaves it to that one.

const CONTROL = "Control";
/** The controls whose own style leaves the text alone: they only hold others. */
const HOLDERS: ReadonlySet<string> = new Set(["content-control", "user-control", "page", "frame", "items-control"]);

function isControl(tag: string) {
  let level = Object.values(levels).find(each => each.isComponent && each.tag === tag);
  let name = "";
  while (level !== undefined && name !== CONTROL) {
    name = level.parent ?? "";
    level = levels[name];
  }

  return name === CONTROL;
}

/** Why `inherit` cannot stand for the text color or the font of an element, or null where it can. */
export function inheritProblem(tag: string) {
  const isStyled = !HOLDERS.has(tag) && isControl(tag);
  return isStyled ? `WinUI's own style of a <${tag}> sets it, so the element around it does not reach it: write the value, or a custom property both elements read` : null;
}
