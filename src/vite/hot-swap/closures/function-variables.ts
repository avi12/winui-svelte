import { childOf, stringOf } from "./nodes.ts";
import type { Plan } from "./plan.ts";
import type { FunctionVariables } from "./replaced-variables.ts";
import { BindingKind, ScopeKind } from "./scope-types.ts";
import type { Binding } from "./scope-types.ts";

const STATELESS_KINDS: ReadonlySet<BindingKind> = new Set([BindingKind.FUNCTION, BindingKind.CLASS]);
const STATELESS_VALUES: ReadonlySet<string | undefined> = new Set([
  "Literal",
  "ArrowFunctionExpression",
  "FunctionExpression",
  "ClassExpression"
]);

// Whether the variable may hold what only the run that made it has: not a function, nor a constant the code spells out
function isHolding({ kind, declarations: [declaration] }: Binding) {
  if (STATELESS_KINDS.has(kind)) {
    return false;
  }

  const isConstant = declaration?.statement !== undefined && stringOf({
    node: declaration.statement,
    key: "kind"
  }) === "const";
  return !isConstant || !STATELESS_VALUES.has(
                           childOf({
    node: declaration.node,
    key: "init"
  })?.type
                         );
}

/**
 * The variables of each function whose closures a swap can reach, for the
 * runtime to tell a variable a save added from one that took another's place
 * (`replaced-variables.ts`).
 */
export function functionVariables(plan: Plan) {
  return plan.scopes.filter(({ kind }) => kind === ScopeKind.FUNCTION).map(({ node, bindings }) => {
    const variables: FunctionVariables = {
      owner: plan.names.idOf(node),
      names: [...bindings.keys()],
      held: [...bindings.values()].filter(binding => plan.reified.has(binding) && isHolding(binding)).map(({ name }) => name)
    };
    return variables;
  });
}
