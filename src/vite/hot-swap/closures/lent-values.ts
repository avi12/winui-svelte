import { ENCLOSING, lentDefinition, OUTER, scopeLocal } from "./emit.ts";
import { EditsBase } from "./edits-base.ts";
import { stringOf } from "./nodes.ts";
import type { Site } from "./plan.ts";
import { BindingKind, DeclarationKind, ScopeKind } from "./scope-types.ts";
import type { Binding, Scope } from "./scope-types.ts";
import { nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

// What a copy of a declaration made later, outside its function, cannot do or would mean something else by.
const UNREPEATABLE: ReadonlySet<string> = new Set(["ThisExpression", "Super", "MetaProperty", "AwaitExpression", "YieldExpression"]);
const ARGUMENTS = "arguments";
const PLAIN_KINDS: ReadonlySet<string | undefined> = new Set(["let", "const"]);
const SHAPE_SEPARATOR = ",";
const HOP_SEPARATOR = ":";

function isInside({ inner, outer }: {
  inner: SyntaxNode;
  outer: SyntaxNode;
}) {
  return outer.start <= inner.start && inner.end <= outer.end;
}

/** A declaration copied to where a scope that lacks its variables can make them. */
interface LentDeclaration {
  readonly declarator: SyntaxNode;
  readonly owner: string;
  readonly names: readonly string[];
  readonly shape: string;
  readonly scopes: readonly string[];
  /** Variables no closure reads, which the copy still names as they are, by the scope object that would hold each. */
  readonly bare: ReadonlyMap<string, string>;
}

/** What a declaration reads: a variable and how many scope objects out it is. */
interface Access {
  readonly binding: Binding;
  readonly hops: number;
  readonly isReified: boolean;
}

/**
 * Registers how a function's variables begin, for the closures an older
 * version of the function made: one whose new code reads a variable the new
 * version added finds none in the scope it was made in, and the variable is
 * then made there as the new code would have made it, from the variables that
 * scope has. One whose beginning needs what is gone (`this`, a parameter no
 * closure held) is not made, and the closures that read it keep the code they
 * had.
 */
export class LentValues extends EditsBase {
  private declarations: readonly LentDeclaration[] | undefined;

  /** What goes at the top of the module for the variables of the functions directly in `unit`. */
  pieces(unit: Site | undefined) {
    this.declarations ??= this.collect();
    return this.declarations.filter(({ declarator }) => this.plan.unitOf({ node: declarator }) === unit).flatMap(({ declarator, ...lent }) => {
      const { before, after } = lentDefinition(lent);
      return [before, this.output.copy({
        start: declarator.start,
        end: declarator.end
      }), after];
    });
  }

  // The variables closures read, and those that these begin with
  private collect() {
    const found = new Map<SyntaxNode, LentDeclaration>();
    const pending = [...this.plan.reified];
    const seen = new Set(pending);
    for (let binding = pending.pop(); binding !== undefined; binding = pending.pop()) {
      const declarator = this.declaratorOf(binding);
      const known = declarator === null ? undefined : found.get(declarator);
      if (declarator === null || known !== undefined) {
        this.addName({
          found,
          known,
          binding
        });
        continue;
      }

      const chain = this.access.chain({
        from: binding.scope,
        at: declarator
      });
      const accesses = this.accessesOf({
        declarator,
        chain
      });
      if (accesses === null) {
        continue;
      }

      const scopes = this.localsOf(chain);
      const bare = accesses.filter(({ isReified }) => !isReified);
      found.set(declarator, {
        declarator,
        owner: this.plan.names.idOf(binding.scope.node),
        names: [binding.name],
        shape: [...new Set(accesses.map(access => `${access.hops}${HOP_SEPARATOR}${access.binding.name}`))].sort().join(SHAPE_SEPARATOR),
        scopes,
        bare: new Map(bare.map(access => [access.binding.name, `${scopes[0]}${`.${ENCLOSING}`.repeat(access.hops)}`]))
      });
      const added = bare.map(access => access.binding).filter(candidate => !seen.has(candidate));
      for (const candidate of added) {
        seen.add(candidate);
        pending.push(candidate);
      }
    }

    return [...found.values()];
  }

  private addName({ found, known, binding }: {
    found: Map<SyntaxNode, LentDeclaration>;
    known: LentDeclaration | undefined;
    binding: Binding;
  }) {
    if (known !== undefined) {
      found.set(known.declarator, {
        ...known,
        names: [...known.names, binding.name]
      });
    }
  }

  // The one declaration of a `let` or `const` directly in a function's body
  private declaratorOf(binding: Binding) {
    const [declaration, second] = binding.declarations;
    const isOnce = declaration?.kind === DeclarationKind.DECLARATOR && second === undefined && !declaration.isLoopHead;
    // A resource (`using`) is disposed by the scope that declares it, which is over
    const isPlain = isOnce && PLAIN_KINDS.has(
                                stringOf({
      node: declaration.statement ?? declaration.node,
      key: "kind"
    })
                              );
    const isOwn = isPlain && binding.kind === BindingKind.LEXICAL && binding.scope.kind === ScopeKind.FUNCTION;
    return isOwn ? declaration.node : null;
  }

  // The locals the copied code names its scope objects by, from the variable's own outwards
  private localsOf(chain: readonly Scope[]) {
    const [own] = chain;
    const unit = own === undefined ? undefined : this.plan.unitOf({ node: own.node });
    const iOuter = chain.findIndex(scope => this.plan.unitOf({ node: scope.node }) !== unit);
    const inner = chain.slice(0, iOuter === -1 ? chain.length : iOuter).map(({ id }) => scopeLocal(id));
    return iOuter === -1 ? inner : [...inner, OUTER];
  }

  // Null when the declaration cannot be repeated, or reads what is in no scope object
  private accessesOf({ declarator, chain }: {
    declarator: SyntaxNode;
    chain: readonly Scope[];
  }) {
    const isUnrepeatable = nodesOf(declarator).some(node => UNREPEATABLE.has(node.type) || (node.type === "Identifier" && node.name === ARGUMENTS));
    if (isUnrepeatable) {
      return null;
    }

    const unit = this.plan.unitOf({ node: declarator });
    const accesses: Access[] = [];
    for (const reference of this.plan.references()) {
      const isRead = isInside({
        inner: reference.node,
        outer: declarator
      }) && this.plan.unitOf({
         node: reference.node 
      }) === unit;
      if (!isRead) {
        continue;
      }

      const reified = this.plan.reifiedBinding(reference);
      const binding = reified ?? reference.binding;
      const isShared = binding.scope.kind === ScopeKind.PROGRAM || isInside({
        inner: binding.scope.node,
        outer: declarator
      });
      if (isShared) {
        continue;
      }

      const hops = chain.indexOf(binding.scope);
      if (hops === -1) {
        return null;
      }

      accesses.push({
        binding,
        hops,
        isReified: reified !== undefined
      });
    }

    return accesses;
  }
}
