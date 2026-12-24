import type { SheetScope } from "#src/css/conditions/scope/sheet-scope.js";
import type { Variable } from "#src/css/translate/engine/variables.js";
import type { CustomFunction } from "#src/css/translate/functions/calls/custom-functions.js";

// The custom functions and the custom properties of `:root` that a stylesheet
// declares, for the components that import it: their values are written in
// there as the component's own are.

/** What a stylesheet declares for the ones that import it, besides its resources. */
interface SharedDeclarations {
  readonly functions: ReadonlyMap<string, CustomFunction>;
  readonly variables: readonly Variable[];
}

const declaredBy = new WeakMap<SheetScope, SharedDeclarations>();

/** Records what the stylesheet of a scope declares. */
export function shareDeclarations({ scope, declarations }: {
  scope: SheetScope;
  declarations: SharedDeclarations;
}) {
  declaredBy.set(scope, declarations);
}

/** What the stylesheets of the scopes declare, a later one winning. */
export function declarationsOf(scopes: readonly SheetScope[] = []) {
  const all = scopes.flatMap(scope => declaredBy.get(scope) ?? []);
  return {
    functions: new Map(all.flatMap(({ functions }) => [...functions])),
    variables: all.flatMap(({ variables }) => variables)
  } satisfies SharedDeclarations;
}
