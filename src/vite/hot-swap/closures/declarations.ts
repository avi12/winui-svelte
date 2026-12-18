import { childOf, declaredIdentifiers, identifierName, isClassNode, isFunctionNode, listOf, stringOf } from "./nodes.ts";
import { BindingKind, DeclarationKind } from "./scope-types.ts";
import type { Binding, Declaration, Scope } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import { childrenOf } from "#src/vite/hot-swap/syntax.js";

/**
 * Declares the names a statement list makes: the `var`s of its nested
 * statements to the function's scope, and its own lexical declarations,
 * functions and classes to the scope that holds it.
 */
export class Declarations {
  addBinding({ scope, identifier, kind, declaration }: {
    scope: Scope;
    identifier: SyntaxNode;
    kind: BindingKind;
    declaration: Declaration | undefined;
  }) {
    const name = identifierName(identifier);
    if (name === undefined) {
      return;
    }

    const existing = scope.bindings.get(name);
    const isShadowing = existing !== undefined && existing.kind !== BindingKind.FUNCTION_NAME;
    const binding: Binding = isShadowing ? existing : {
      name,
      kind,
      scope,
      references: [],
      declarations: [],
      alias: undefined,
      isPinned: false
    };
    if (declaration !== undefined) {
      binding.declarations.push(declaration);
    }

    scope.bindings.set(name, binding);
  }

  // fallow-ignore-next-line unused-class-member
  declareBody({ scope, statements }: {
    scope: Scope;
    statements: readonly SyntaxNode[];
  }) {
    for (const statement of statements) {
      this.declareVars({
        node: statement,
        scope,
        parent: undefined
      });
    }

    this.declareLexical({
      scope,
      statements
    });
  }

  private declareVars({ node, scope, parent }: {
    node: SyntaxNode;
    scope: Scope;
    parent: SyntaxNode | undefined;
  }) {
    if (isFunctionNode(node) || isClassNode(node)) {
      return;
    }

    if (node.type === "VariableDeclaration" && stringOf({
      node,
      key: "kind"
    }) === "var") {
      this.declareDeclarators({
        declaration: node,
        scope,
        kind: BindingKind.VAR,
        isLoopHead: parent !== undefined && (parent.type === "ForStatement" || parent.type === "ForInStatement" || parent.type === "ForOfStatement")
      });
    }

    for (const child of childrenOf(node)) {
      this.declareVars({
        node: child,
        scope,
        parent: node
      });
    }
  }

  declareDeclarators({ declaration, scope, kind, isLoopHead }: {
    declaration: SyntaxNode;
    scope: Scope;
    kind: BindingKind;
    isLoopHead: boolean;
  }) {
    for (const declarator of listOf({
      node: declaration,
      key: "declarations"
    })) {
      const id = childOf({
        node: declarator,
        key: "id"
      });
      for (const identifier of id === undefined ? [] : declaredIdentifiers(id)) {
        this.addBinding({
          scope,
          identifier,
          kind,
          declaration: {
            kind: DeclarationKind.DECLARATOR,
            node: declarator,
            statement: declaration,
            isLoopHead
          }
        });
      }
    }
  }

  declareLexical({ scope, statements }: {
    scope: Scope;
    statements: readonly SyntaxNode[];
  }) {
    for (const statement of statements) {
      const node = statement.type.startsWith("Export") ? childOf({
        node: statement,
        key: "declaration"
      }) ?? statement : statement;
      this.declareStatement({
        node,
        scope
      });
    }
  }

  private declareStatement({ node, scope }: {
    node: SyntaxNode;
    scope: Scope;
  }) {
    const isLexical = node.type === "VariableDeclaration" && stringOf({
      node,
      key: "kind"
    }) !== "var";
    if (isLexical) {
      this.declareDeclarators({
        declaration: node,
        scope,
        kind: BindingKind.LEXICAL,
        isLoopHead: false
      });
      return;
    }

    const isNamed = node.type === "FunctionDeclaration" || node.type === "ClassDeclaration";
    const id = isNamed ? childOf({
      node,
      key: "id"
    }) : undefined;
    if (id !== undefined) {
      this.addBinding({
        scope,
        identifier: id,
        kind: node.type === "FunctionDeclaration" ? BindingKind.FUNCTION : BindingKind.CLASS,
        declaration: {
          kind: node.type === "FunctionDeclaration" ? DeclarationKind.FUNCTION : DeclarationKind.CLASS,
          node,
          statement: undefined,
          isLoopHead: false
        }
      });
      return;
    }

    if (node.type === "ImportDeclaration") {
      for (const specifier of listOf({
        node,
        key: "specifiers"
      })) {
        this.addBinding({
          scope,
          identifier: childOf({
            node: specifier,
            key: "local"
          }) ?? specifier,
          kind: BindingKind.IMPORT,
          declaration: undefined
        });
      }
    }
  }
}
