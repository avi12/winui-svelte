import { identifierName } from "./nodes.ts";
import { ContextKind, ScopeKind } from "./scope-types.ts";
import type { Context, ModuleRead, Reference, Scope } from "./scope-types.ts";
import { Declarations } from "./declarations.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

/** Where the walk is: the scope and the context of the code being visited. */
export interface State {
  scope: Scope;
  context: Context;
  paramOwner: Context | null;
}

const ARGUMENTS = "arguments";
export const NEW_TARGET = "new.target";
export const SUPER = "super";

/** What the walk of a module collects: scopes, contexts and the references between them. */
export class AnalyzerBase {
  readonly scopes: Scope[] = [];
  readonly references: Reference[] = [];
  readonly moduleReads: ModuleRead[] = [];
  // fallow-ignore-next-line unused-class-member
  readonly parents = new Map<SyntaxNode, SyntaxNode>();
  readonly contexts = new Map<SyntaxNode, Context>();
  readonly scopeOf = new Map<SyntaxNode, Scope>();
  hasDynamicScope = false;
  protected readonly declarations = new Declarations();

  // fallow-ignore-next-line unused-class-member
  openScope({ kind, node, parent }: {
    kind: ScopeKind;
    node: SyntaxNode;
    parent: Scope | null;
  }) {
    const scope: Scope = {
      id: this.scopes.length,
      kind,
      node,
      parent,
      bindings: new Map(),
      body: undefined
    };
    this.scopes.push(scope);
    this.scopeOf.set(node, scope);
    return scope;
  }

  // fallow-ignore-next-line unused-class-member
  openContext({ kind, node, parent, paramOwner }: {
    kind: ContextKind;
    node: SyntaxNode;
    parent: Context | null;
    paramOwner: Context | null;
  }) {
    const context: Context = {
      kind,
      node,
      parent,
      paramOwner,
      thisNodes: [],
      outerUses: new Set(),
      usesSuper: false,
      hasParamClosure: false
    };
    this.contexts.set(node, context);
    return context;
  }

  lookup({ name, scope }: {
    name: string;
    scope: Scope;
  }) {
    for (let current: Scope | null = scope; current !== null; current = current.parent) {
      const binding = current.bindings.get(name);
      if (binding !== undefined) {
        return binding;
      }
    }

    return undefined;
  }

  // fallow-ignore-next-line unused-class-member
  visitIdentifier({ node, state, isCallee, isShorthand }: {
    node: SyntaxNode;
    state: State;
    isCallee: boolean;
    isShorthand: boolean;
  }) {
    const name = identifierName(node);
    if (name === undefined) {
      return;
    }

    if (name === "eval" && isCallee) {
      this.hasDynamicScope = true;
    }

    const binding = this.lookup({
      name,
      scope: state.scope
    });
    if (binding === undefined) {
      if (name === ARGUMENTS) {
        this.useOuter({
          state,
          what: ARGUMENTS,
          node
        });
      }

      return;
    }

    if (binding.scope.kind === ScopeKind.PROGRAM) {
      this.moduleReads.push({
        node,
        binding
      });
      return;
    }

    const reference: Reference = {
      node,
      binding,
      scope: state.scope,
      context: state.context,
      paramOwner: state.paramOwner,
      isCallee,
      isShorthand
    };
    binding.references.push(reference);
    this.references.push(reference);
  }

  useOuter({ state, what, node }: {
    state: State;
    what: string | undefined;
    node: SyntaxNode;
  }) {
    let context: Context | null = state.context;
    while (context !== null && context.kind === ContextKind.ARROW) {
      if (what === undefined) {
        context.thisNodes.push(node);
      } else {
        context.outerUses.add(what);
      }

      context = context.parent;
    }

    if (context === null) {
      return;
    }

    if (what === SUPER) {
      context.usesSuper = true;
    }
  }
}
