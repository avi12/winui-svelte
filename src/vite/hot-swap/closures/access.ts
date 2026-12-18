import type { Analysis } from "./analysis.ts";
import { ENCLOSING, NO_SCOPE, OUTER, scopeLocal } from "./emit.ts";
import type { Plan } from "./plan.ts";
import { ScopeKind } from "./scope-types.ts";
import type { Scope } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

function contains({ outer, inner }: {
  outer: SyntaxNode;
  inner: SyntaxNode;
}) {
  return outer.start <= inner.start && inner.end <= outer.end;
}

/**
 * Where the scope objects are, seen from a place in the code: by their own
 * local inside the function that made them, and by `OUTER` and the chain of
 * `ENCLOSING` from the body of a hoisted function.
 */
export class Access {
  private readonly analysis: Analysis;
  private readonly plan: Plan;
  private readonly reifiedScopes: ReadonlySet<Scope>;

  constructor({ analysis, plan }: {
    analysis: Analysis;
    plan: Plan;
  }) {
    this.analysis = analysis;
    this.plan = plan;
    this.reifiedScopes = new Set(plan.scopes);
  }

  /** The scope objects around `at` that exist, the innermost first, starting from the scope `from`. */
  chain({ from, at }: {
    from: Scope | null;
    at: SyntaxNode;
  }) {
    const found: Scope[] = [];
    for (let scope = from; scope !== null; scope = scope.parent) {
      const { body } = scope;
      const isLoopOutside = scope.kind === ScopeKind.LOOP && (body === undefined || !contains({
        outer: body,
        inner: at
      }));
      const isReachable = this.reifiedScopes.has(scope) && !isLoopOutside;
      if (isReachable) {
        found.push(scope);
      }
    }

    return found;
  }

  /** The scope around a node, which is where the code at it is. */
  // fallow-ignore-next-line unused-class-member
  scopeAround(node: SyntaxNode) {
    for (let parent = this.analysis.parents.get(node); parent !== undefined; parent = this.analysis.parents.get(parent)) {
      const scope = this.analysis.scopeOf.get(parent);
      if (scope !== undefined) {
        return scope;
      }
    }

    return null;
  }

  private unitOfScope(scope: Scope) {
    return this.plan.unitOf({ node: scope.node });
  }

  /** How code at `at`, in scope `from`, reaches the scope object of `target`. */
  reach({ target, from, at }: {
    target: Scope;
    from: Scope | null;
    at: SyntaxNode;
  }) {
    const chain = this.chain({
      from,
      at
    });
    const unit = this.plan.unitOf({ node: at });
    const index = chain.indexOf(target);
    if (this.unitOfScope(target) === unit) {
      return {
        expression: scopeLocal(target.id),
        hops: undefined
      };
    }

    const firstOuter = chain.findIndex(scope => this.unitOfScope(scope) !== unit);
    const hops = Math.max(index - firstOuter, 0);
    return {
      expression: `${OUTER}${`.${ENCLOSING}`.repeat(hops)}`,
      hops
    };
  }

  /** The innermost scope object around `at` as seen from the code there, or `undefined`. */
  // fallow-ignore-next-line unused-class-member
  nearest({ from, at, isOuter }: {
    from: Scope | null;
    at: SyntaxNode;
    isOuter: boolean;
  }) {
    const [first] = this.chain({
      from,
      at
    });
    if (first === undefined) {
      return NO_SCOPE;
    }

    const unit = this.plan.unitOf({
      node: at,
      isOuter
    });
    return this.unitOfScope(first) === unit ? scopeLocal(first.id) : OUTER;
  }
}
