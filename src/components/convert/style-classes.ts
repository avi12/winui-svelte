
/** The Style prop, the object that holds it, and the element type and class names its Style is made for. */
export interface StyleClassInput {
  holder: object;
  property: string;
  elementType: string;
  classNames: string;
}

/** What turns the class names written for a Style prop into the Style their rules make. */
export type StyleClassResolver = (input: StyleClassInput) => object | null;

// Set by `enableElementStyling`: a Style prop given class names needs the CSS engine, and an app that styles nothing
// does not bundle it
let resolver: StyleClassResolver | null = null;

/**
 * Plugs the CSS engine into the Style props; `enableElementStyling` calls it.
 *
 * @param factory - What makes a Style from the element type and the class names, and puts it on the holder again
 * when a changed stylesheet makes another.
 */
export function installStyleClasses(factory: StyleClassResolver) {
  resolver = factory;
}

/**
 * The Style the rules of the class names make for an element type.
 *
 * @throws {Error} When no CSS engine is installed.
 */
export function styleOfClassNames(input: StyleClassInput) {
  if (resolver === null) {
    throw new Error(`Class names reached a Style prop from a component that never writes a \`class\`, a \`style\` or a <style> block: write one in that component's file, or call enableElementStyling() from "winui-svelte/element-styling" yourself`);
  }

  return resolver(input);
}
