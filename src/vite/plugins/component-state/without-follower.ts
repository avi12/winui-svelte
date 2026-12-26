const SLOT_MODULE = "component-swap/link-slot";
// What the renderer and the components' runtime ask of the slot, and what each comes to when nothing follows
const HOOKS = [
  {
    pattern: /constructor\(\)\s*\{\s*return followedLinker\(this\);\s*\}/gu,
    plain: ""
  },
  {
    pattern: /followedLink\(\{\s*props,\s*link\s*\}\)/gu,
    plain: "link"
  },
  {
    pattern: /linkFollower\(\)/gu,
    plain: "undefined"
  }
] as const;

/**
 * A module of the package without what a component swap follows
 * (`src/dev/component-swap/link-slot.ts`), for an app that ships: it has no
 * dev server to follow anything, so it carries nothing of it. Every line stays
 * where it was, so the module's source map does too.
 *
 * @param code - The module's code.
 * @returns The code, or null for a module that asks nothing of the slot.
 */
export function withoutFollower(code: string) {
  if (!code.includes(SLOT_MODULE)) {
    return null;
  }

  let shipped = code;
  for (const { pattern, plain } of HOOKS) {
    shipped = shipped.replace(pattern, hook => plain + hook.replaceAll(/[^\n]/gu, ""));
  }

  return shipped;
}
