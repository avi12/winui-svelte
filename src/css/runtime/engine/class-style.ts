import { resourceWrites, rules, versionedId } from "./sheet-registry.ts";
import { builtFor, classSeparator } from "./style-build.ts";
import { matchingRanked } from "#src/css/translate/engine/cascade.js";

/**
 * The Style the rules of these classes make for an element type, and the key
 * of the rules it was built from (the same key while those rules are
 * unchanged). Null when no rule applies.
 *
 * @throws {Error} When a rule sets something only an element can hold.
 */
export function classStyle({ elementType, classNames }: {
  elementType: string;
  classNames: string;
}) {
  const classes = new Set(classNames.split(classSeparator).filter(name => name !== ""));
  const matched = matchingRanked({
    rules,
    facts: {
      elementType,
      classes,
      states: new Set()
    }
  });
  const isUnstyled = matched.length === 0;
  if (isUnstyled) {
    return null;
  }

  const key = [elementType, ...matched.map(({ id }) => versionedId(id)), ""].join("|");
  const built = builtFor({
    key,
    elementType,
    matched,
    inline: []
  });
  const writes = [...built.writes, ...resourceWrites(matched)];
  const hasWrites = writes.length > 0;
  if (hasWrites) {
    throw new Error(
      `"${classNames}" sets ${writes.map(write => write.target).join(", ")}, which an element holds and a Style does not`
    );
  }

  return {
    key,
    style: built.style
  };
}

/**
 * The Style the rules of these classes make for an element type, for a prop
 * that takes a Style (`itemContainerStyle="row"`) rather than an element it
 * styles: the one an element of that type and class would get, without
 * states. Null when no rule applies. The Style is built when this is called,
 * so a sheet registered later does not change it.
 *
 * @throws {Error} When a rule sets something only an element can hold (a
 * grid's columns, the focus ring, a custom property): a Style cannot.
 */
export function styleOfClasses(input: {
  elementType: string;
  classNames: string;
}) {
  return classStyle(input)?.style ?? null;
}
