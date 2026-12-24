import { childOf, fieldOf, findToken, listOf, stringOf } from "./nodes.ts";
import { copyDeclarator, scopeCreation, scopeLocal } from "./emit.ts";
import { EditsBase } from "./edits-base.ts";
import { BindingKind, DeclarationKind, ScopeKind } from "./scope-types.ts";
import type { Binding, Declaration, Scope } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

const ARROW = "=>";
const OPEN_BRACE = "{";

function isDirective(statement: SyntaxNode) {
  return statement.type === "ExpressionStatement" && typeof fieldOf({
    node: statement,
    key: "directive"
  }) === "string";
}

function isLoopOf({ node, types }: {
  node: SyntaxNode | undefined;
  types: readonly string[];
}) {
  return node !== undefined && types.includes(node.type);
}

const FOR_EACH_LOOPS = ["ForInStatement", "ForOfStatement"];

interface Inserted {
  readonly position: number;
  readonly text: string;
  readonly owner?: number;
}

interface LoopWork {
  scope: Scope | undefined;
  copies: string[];
}

/**
 * The edits that make scope objects: the object each reified scope creates
 * where the scope begins, and the copies that put a name's value into it when
 * the name is declared.
 */
export class ScopeEdits extends EditsBase {
  private copies = 0;

  run() {
    this.copyDeclarations();
    const loops = new Map<SyntaxNode, LoopWork>(this.plan.scopes.filter(({ kind }) => kind === ScopeKind.LOOP).map(scope => [scope.node, {
      scope,
      copies: []
    }]));
    this.collectEachLoopCopies(loops);
    // A loop's body begins where the scope of its block does, and the block's is inside the loop's: the loop
    // opens first and closes last
    const closings = [...loops].sort(([first], [second]) => second.start - first.start).flatMap(([loop, work]) => this.wrapLoopBody({
      loop,
      work
    }));
    for (const scope of this.plan.scopes) {
      if (scope.kind !== ScopeKind.LOOP) {
        this.createScope(scope);
      }
    }

    for (const closing of closings) {
      this.insert(closing);
    }
  }

  private reified(scope: Scope) {
    return [...scope.bindings.values()].filter(binding => this.plan.reified.has(binding));
  }

  private creation(scope: Scope) {
    const isLoopWithBody = scope.kind === ScopeKind.LOOP && scope.body !== undefined;
    const enclosing = this.access.nearest({
      from: scope.parent,
      at: isLoopWithBody && scope.body !== undefined ? scope.body : scope.node,
      isOuter: false
    });
    return scopeCreation({
      id: scope.id,
      enclosing
    });
  }

  private assignment({ scope, binding }: {
    scope: Scope;
    binding: Binding;
  }) {
    return `${scopeLocal(scope.id)}.${binding.name} = ${binding.name};`;
  }

  // The names copied in when the scope begins: parameters, hoisted functions and catch parameters.
  private startCopies(scope: Scope) {
    const kinds: readonly BindingKind[] = [BindingKind.PARAM, BindingKind.FUNCTION, BindingKind.CATCH];
    return this.reified(scope)
      .filter(binding => kinds.includes(binding.kind))
      .map(binding => this.assignment({
        scope,
        binding
      }));
  }

  private createScope(scope: Scope) {
    const text = [this.creation(scope), ...this.startCopies(scope)].join(" ");
    switch (scope.kind) {
      case ScopeKind.FUNCTION:
        this.createInFunction({
          scope,
          text
        });
        return;
      case ScopeKind.STATIC: {
        const brace = findToken({
          code: this.code,
          from: scope.node.start,
          token: OPEN_BRACE
        });
        this.insert({
          position: brace + 1,
          text: ` ${text}`
        });
        return;
      }

      case ScopeKind.SWITCH:
        this.insert({
          position: scope.node.start,
          text: `{ ${text} `
        });
        this.insert({
          position: scope.node.end,
          text: " }",
          owner: scope.node.start
        });
        return;
      default:
        this.insert({
          position: scope.node.start + 1,
          text: ` ${text}`
        });
    }
  }

  private insert({ position, text, owner }: Inserted) {
    this.output.appendLeft({
      position,
      text,
      isPersistent: true,
      owner
    });
  }

  private createInFunction({ scope, text }: {
    scope: Scope;
    text: string;
  }) {
    const body = childOf({
      node: scope.node,
      key: "body"
    });
    if (body === undefined) {
      return;
    }

    if (body.type === "BlockStatement") {
      const statements = listOf({
        node: body,
        key: "body"
      });
      const directives = statements.filter(isDirective);
      const position = directives.at(-1)?.end ?? body.start + 1;
      this.insert({
        position,
        text: ` ${text}`
      });
      return;
    }

    // An expression body becomes a block that returns it; its parentheses stay around the value.
    const params = listOf({
      node: scope.node,
      key: "params"
    });
    const arrow = findToken({
      code: this.code,
      from: params.at(-1)?.end ?? scope.node.start,
      token: ARROW
    });
    const opening = this.code.slice(arrow + ARROW.length, body.start);
    const parentheses = opening.split("").filter(character => character === "(").length;
    let closing = body.end;
    for (let found = 0; found < parentheses; found += 1) {
      closing = findToken({
        code: this.code,
        from: closing,
        token: ")"
      }) + 1;
    }

    this.insert({
      position: arrow + ARROW.length,
      // In parentheses, since a body on the next line would end the `return` before it
      text: ` { ${text} return (`
    });
    this.insert({
      position: closing,
      text: "); }",
      owner: scope.node.start
    });
  }

  private copyDeclarations() {
    const byDeclarator = new Map<SyntaxNode, string[]>();
    for (const binding of this.plan.reified) {
      for (const declaration of binding.declarations) {
        this.copyDeclaration({
          binding,
          declaration,
          byDeclarator
        });
      }
    }

    for (const [declarator, assignments] of byDeclarator) {
      this.insert({
        position: declarator.end,
        text: copyDeclarator({
          index: this.copies,
          assignments
        })
      });
      this.copies += 1;
    }
  }

  private copyDeclaration({ binding, declaration, byDeclarator }: {
    binding: Binding;
    declaration: Declaration;
    byDeclarator: Map<SyntaxNode, string[]>;
  }) {
    if (declaration.kind === DeclarationKind.CLASS) {
      const reach = this.access.reach({
        target: binding.scope,
        from: this.access.scopeAround(declaration.node),
        at: declaration.node
      });
      this.insert({
        position: declaration.node.end,
        text: `\n${reach.expression}.${binding.name} = ${binding.name};`
      });
      return;
    }

    if (declaration.kind !== DeclarationKind.DECLARATOR) {
      return;
    }

    const loop = declaration.isLoopHead && declaration.statement !== undefined ? this.analysis.parents.get(declaration.statement) : undefined;
    const isCopiedIn = binding.scope.kind === ScopeKind.LOOP || isLoopOf({
      node: loop,
      types: FOR_EACH_LOOPS
    });
    const id = childOf({
      node: declaration.node,
      key: "id"
    });
    const isBareVar = binding.kind === BindingKind.VAR && declaration.node.type === "VariableDeclarator" && id?.type === "Identifier" && childOf({
      node: declaration.node,
      key: "init"
    }) === undefined;
    if (isCopiedIn || isBareVar) {
      return;
    }

    const reach = this.access.reach({
      target: binding.scope,
      from: this.access.scopeAround(declaration.node),
      at: declaration.node
    });
    const assignments = byDeclarator.get(declaration.node) ?? [];
    assignments.push(`${reach.expression}.${binding.name} = ${binding.name}`);
    byDeclarator.set(declaration.node, assignments);
  }

  // `for (var x of xs)` assigns the variable of the function's scope at each iteration.
  private collectEachLoopCopies(loops: Map<SyntaxNode, LoopWork>) {
    for (const binding of this.plan.reified) {
      for (const declaration of binding.declarations) {
        const loop = declaration.isLoopHead && declaration.statement !== undefined ? this.analysis.parents.get(declaration.statement) : undefined;
        const isEach = loop !== undefined && isLoopOf({
          node: loop,
          types: FOR_EACH_LOOPS
        }) && binding.kind === BindingKind.VAR;
        if (!isEach) {
          continue;
        }

        const body = childOf({
          node: loop,
          key: "body"
        });
        const reach = this.access.reach({
          target: binding.scope,
          from: this.analysis.scopeOf.get(loop) ?? null,
          at: body ?? loop
        });
        const work = loops.get(loop) ?? {
          scope: undefined,
          copies: []
        };
        work.copies.push(`${reach.expression}.${binding.name} = ${binding.name};`);
        loops.set(loop, work);
      }
    }
  }

  // Each iteration gets a scope object of its own, holding the loop's `let`s as the iteration began. Returns what closes it.
  private wrapLoopBody({ loop, work }: {
    loop: SyntaxNode;
    work: LoopWork;
  }) {
    const body = childOf({
      node: loop,
      key: "body"
    });
    if (body === undefined) {
      return [];
    }

    const { scope } = work;
    const names = scope === undefined ? [] : this.reified(scope);
    const isClassic = loop.type === "ForStatement";
    const copyBack = scope === undefined || !isClassic ? [] : names
      .filter(binding => binding.declarations.some(declaration => declaration.statement !== undefined && stringOf({
        node: declaration.statement,
        key: "kind"
      }) === "let"))
      .map(binding => `${binding.name} = ${scopeLocal(scope.id)}.${binding.name};`);
    const start = [
      ...scope === undefined ? [] : [this.creation(scope), ...names.map(binding => this.assignment({
        scope,
        binding
      }))],
      ...work.copies
    ].join(" ");
    const [open, close] = copyBack.length === 0 ? ["", ""] : [" try {", ` } finally { ${copyBack.join(" ")} }`];
    if (body.type === "BlockStatement") {
      this.insert({
        position: body.start + 1,
        text: ` ${start}${open}`
      });
      return [{
        position: body.end - 1,
        text: close
      }];
    }

    this.insert({
      position: body.start,
      text: `{ ${start}${open} `
    });
    return [{
      position: body.end,
      text: `${close} }`,
      owner: body.start
    }];
  }
}
