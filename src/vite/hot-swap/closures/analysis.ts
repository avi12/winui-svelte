import { childOf, declaredIdentifiers, identifierName, isFlagged, listOf, stringOf } from "./nodes.ts";
import { AnalyzerBase, NEW_TARGET, SUPER } from "./analyzer-base.ts";
import type { State } from "./analyzer-base.ts";
import { BindingKind, ContextKind, DeclarationKind, ScopeKind } from "./scope-types.ts";
import type { Context, ModuleRead, Reference, Scope } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import { childrenOf } from "#src/vite/hot-swap/syntax.js";
import type { ESTree } from "vite";

/** The scopes, bindings and references of a module, and what each function reads from outside itself. */
export interface Analysis {
  readonly scopes: readonly Scope[];
  readonly references: readonly Reference[];
  /** The uses of the module's own top level names, which `references` leaves out. */
  readonly moduleReads: readonly ModuleRead[];
  readonly parents: ReadonlyMap<SyntaxNode, SyntaxNode>;
  /** The context each function node (or field, or static block) runs as. */
  readonly contexts: ReadonlyMap<SyntaxNode, Context>;
  /** The scope each scope-opening node opens. */
  readonly scopeOf: ReadonlyMap<SyntaxNode, Scope>;
  /** Whether the module has a direct `eval` or a `with`, which can reach any name. */
  readonly hasDynamicScope: boolean;
}




type Visitor = "visitThis" | "visitSuper" | "visitMeta" | "visitMember" | "visitCall" | "visitTag" | "visitProperty" | "visitLabeled" | "skip" | "visitWith" | "visitDeclaration" | "visitBlock" | "visitLoop" | "visitSwitch" | "visitTry" | "visitExport";

// What visits a node of each type that needs more than a walk through its children.
const VISITORS = new Map<string, Visitor>([
  ["ThisExpression", "visitThis"],
  ["Super", "visitSuper"],
  ["MetaProperty", "visitMeta"],
  ["MemberExpression", "visitMember"],
  ["CallExpression", "visitCall"],
  ["NewExpression", "visitCall"],
  ["TaggedTemplateExpression", "visitTag"],
  ["Property", "visitProperty"],
  ["LabeledStatement", "visitLabeled"],
  ["BreakStatement", "skip"],
  ["ContinueStatement", "skip"],
  ["PrivateIdentifier", "skip"],
  ["ImportDeclaration", "skip"],
  ["ExportAllDeclaration", "skip"],
  ["WithStatement", "visitWith"],
  ["VariableDeclaration", "visitDeclaration"],
  ["BlockStatement", "visitBlock"],
  ["ForStatement", "visitLoop"],
  ["ForInStatement", "visitLoop"],
  ["ForOfStatement", "visitLoop"],
  ["SwitchStatement", "visitSwitch"],
  ["TryStatement", "visitTry"],
  ["ExportNamedDeclaration", "visitExport"],
  ["ExportDefaultDeclaration", "visitExport"]
]);

// noinspection JSUnusedLocalSymbols: each visitor is called by the name a table gives its node
class Analyzer extends AnalyzerBase {

  run(program: ESTree.Program) {
    const scope = this.openScope({
      kind: ScopeKind.PROGRAM,
      node: program,
      parent: null
    });
    const context = this.openContext({
      kind: ContextKind.PROGRAM,
      node: program,
      parent: null,
      paramOwner: null
    });
    this.declarations.declareBody({
      scope,
      statements: program.body
    });
    const state = {
      scope,
      context,
      paramOwner: null
    };
    for (const statement of program.body) {
      this.visit({
        node: statement,
        state,
        parent: program
      });
    }
  }




  // The `var`s of a statement list's nested statements (to the function's scope), then its own lexical declarations.






  private visitAll({ nodes, state, parent }: {
    nodes: readonly SyntaxNode[];
    state: State;
    parent: SyntaxNode;
  }) {
    for (const node of nodes) {
      this.visit({
        node,
        state,
        parent
      });
    }
  }

  private visit({ node, state, parent }: {
    node: SyntaxNode;
    state: State;
    parent: SyntaxNode;
  }) {
    this.parents.set(node, parent);
    switch (node.type) {
      case "Identifier":
        this.visitIdentifier({
          node,
          state,
          isCallee: false,
          isShorthand: false
        });
        return;
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        this.visitFunction({
          node,
          state
        });
        return;
      case "ClassDeclaration":
      case "ClassExpression":
        this.visitClass({
          node,
          state
        });
        return;
      default:
        this.visitOther({
          node,
          state
        });
    }
  }

  private visitOther({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const method = VISITORS.get(node.type);
    if (method === undefined) {
      this.descend({
        node,
        state
      });
      return;
    }

    this[method]({
      node,
      state
    });
  }

  private skip(_input: { node: SyntaxNode; state: State }) {
    // Labels, imports and the like name nothing the code reads.
  }

  private visitThis({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.useOuter({
      state,
      what: undefined,
      node
    });
  }

  private visitSuper({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.useOuter({
      state,
      what: SUPER,
      node
    });
  }

  private visitMeta({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const meta = childOf({
      node,
      key: "meta"
    });
    if (identifierName(meta) === "new") {
      this.useOuter({
        state,
        what: NEW_TARGET,
        node
      });
    }
  }

  private visitTag({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitCallee({
      node,
      state,
      key: "tag"
    });
  }

  private visitLabeled({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitChild({
      node,
      state,
      key: "body"
    });
  }

  private visitWith({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.hasDynamicScope = true;
    this.descend({
      node,
      state
    });
  }

  private visitExport({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitChild({
      node,
      state,
      key: "declaration"
    });
  }

  private descend({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitAll({
      nodes: childrenOf(node),
      state,
      parent: node
    });
  }

  private visitChild({ node, state, key }: {
    node: SyntaxNode;
    state: State;
    key: string;
  }) {
    const child = childOf({
      node,
      key
    });
    if (child !== undefined) {
      this.visit({
        node: child,
        state,
        parent: node
      });
    }
  }


  // `this`, `arguments`, `super` and `new.target` belong to the nearest function that is not an arrow.

  private visitMember({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitChild({
      node,
      state,
      key: "object"
    });

    if (isFlagged({
      node,
      key: "computed"
    })) {
      this.visitChild({
        node,
        state,
        key: "property"
      });
    }
  }

  private visitCallee({ node, state, key }: {
    node: SyntaxNode;
    state: State;
    key: string;
  }) {
    const callee = childOf({
      node,
      key
    });
    if (callee !== undefined) {
      this.parents.set(callee, node);

      if (callee.type === "Identifier") {
        this.visitIdentifier({
          node: callee,
          state,
          isCallee: true,
          isShorthand: false
        });
      } else {
        this.visit({
          node: callee,
          state,
          parent: node
        });
      }
    }

    for (const other of childrenOf(node).filter(child => child !== callee)) {
      this.visit({
        node: other,
        state,
        parent: node
      });
    }
  }

  private visitCall({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitCallee({
      node,
      state,
      key: "callee"
    });
  }

  private visitProperty({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const key = childOf({
      node,
      key: "key"
    });
    if (key !== undefined && isFlagged({
      node,
      key: "computed"
    })) {
      this.visit({
        node: key,
        state,
        parent: node
      });
    }

    const value = childOf({
      node,
      key: "value"
    });
    if (value === undefined) {
      return;
    }

    this.parents.set(value, node);
    const isShorthand = isFlagged({
      node,
      key: "shorthand"
    });
    const target = value.type === "AssignmentPattern" ? childOf({
      node: value,
      key: "left"
    }) : value;
    if (isShorthand && target?.type === "Identifier") {
      this.visitIdentifier({
        node: target,
        state,
        isCallee: false,
        isShorthand: true
      });
      const fallback = childOf({
        node: value,
        key: "right"
      });
      const hasFallback = value !== target && fallback !== undefined;
      if (hasFallback) {
        this.visit({
          node: fallback,
          state,
          parent: value
        });
      }

      return;
    }

    this.visit({
      node: value,
      state,
      parent: node
    });
  }

  // A declaration pattern's names are not references; its defaults and computed keys are code.
  private visitPattern({ pattern, state, parent }: {
    pattern: SyntaxNode;
    state: State;
    parent: SyntaxNode;
  }) {
    this.parents.set(pattern, parent);
    switch (pattern.type) {
      case "Identifier":
        return;
      case "ObjectPattern":
        for (const property of listOf({
          node: pattern,
          key: "properties"
        })) {
          this.visitPatternProperty({
            property,
            state,
            parent: pattern
          });
        }

        return;
      case "ArrayPattern":
        for (const element of listOf({
          node: pattern,
          key: "elements"
        })) {
          this.visitPattern({
            pattern: element,
            state,
            parent: pattern
          });
        }

        return;
      case "AssignmentPattern":
        this.visitPatternPart({
          pattern,
          state,
          key: "left"
        });
        this.visitChild({
          node: pattern,
          state,
          key: "right"
        });
        return;
      case "RestElement":
        this.visitPatternPart({
          pattern,
          state,
          key: "argument"
        });
        return;
      default:
        this.visit({
          node: pattern,
          state,
          parent
        });
    }
  }

  private visitPatternPart({ pattern, state, key }: {
    pattern: SyntaxNode;
    state: State;
    key: string;
  }) {
    const part = childOf({
      node: pattern,
      key
    });
    if (part !== undefined) {
      this.visitPattern({
        pattern: part,
        state,
        parent: pattern
      });
    }
  }

  private visitPatternProperty({ property, state, parent }: {
    property: SyntaxNode;
    state: State;
    parent: SyntaxNode;
  }) {
    if (property.type !== "Property") {
      this.visitPattern({
        pattern: property,
        state,
        parent
      });
      return;
    }

    this.parents.set(property, parent);
    const key = childOf({
      node: property,
      key: "key"
    });
    if (key !== undefined && isFlagged({
      node: property,
      key: "computed"
    })) {
      this.visit({
        node: key,
        state,
        parent: property
      });
    }

    this.visitPatternPart({
      pattern: property,
      state,
      key: "value"
    });
  }

  private visitDeclaration({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    for (const declarator of listOf({
      node,
      key: "declarations"
    })) {
      this.parents.set(declarator, node);
      this.visitPatternPart({
        pattern: declarator,
        state,
        key: "id"
      });
      this.visitChild({
        node: declarator,
        state,
        key: "init"
      });
    }
  }

  private visitBlock({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const scope = this.openScope({
      kind: ScopeKind.BLOCK,
      node,
      parent: state.scope
    });
    const statements = listOf({
      node,
      key: "body"
    });
    this.declarations.declareLexical({
      scope,
      statements
    });
    this.visitAll({
      nodes: statements,
      state: {
        ...state,
        scope
      },
      parent: node
    });
  }

  private visitLoop({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const scope = this.openScope({
      kind: ScopeKind.LOOP,
      node,
      parent: state.scope
    });
    scope.body = childOf({
      node,
      key: "body"
    });
    const head = childOf({
      node,
      key: node.type === "ForStatement" ? "init" : "left"
    });
    if (head?.type === "VariableDeclaration" && stringOf({
      node: head,
      key: "kind"
    }) !== "var") {
      this.declarations.declareDeclarators({
        declaration: head,
        scope,
        kind: BindingKind.LEXICAL,
        isLoopHead: true
      });
    }

    this.descend({
      node,
      state: {
        ...state,
        scope
      }
    });
  }

  private visitSwitch({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitChild({
      node,
      state,
      key: "discriminant"
    });
    const scope = this.openScope({
      kind: ScopeKind.SWITCH,
      node,
      parent: state.scope
    });
    const cases = listOf({
      node,
      key: "cases"
    });
    this.declarations.declareLexical({
      scope,
      statements: cases.flatMap(entry => listOf({
        node: entry,
        key: "consequent"
      }))
    });
    this.visitAll({
      nodes: cases,
      state: {
        ...state,
        scope
      },
      parent: node
    });
  }

  private visitTry({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    this.visitChild({
      node,
      state,
      key: "block"
    });
    this.visitChild({
      node,
      state,
      key: "finalizer"
    });
    const handler = childOf({
      node,
      key: "handler"
    });
    if (handler === undefined) {
      return;
    }

    this.parents.set(handler, node);
    const body = childOf({
      node: handler,
      key: "body"
    });
    if (body === undefined) {
      return;
    }

    const scope = this.openScope({
      kind: ScopeKind.BLOCK,
      node: body,
      parent: state.scope
    });
    const param = childOf({
      node: handler,
      key: "param"
    });
    for (const identifier of param === undefined ? [] : declaredIdentifiers(param)) {
      this.declarations.addBinding({
        scope,
        identifier,
        kind: BindingKind.CATCH,
        declaration: {
          kind: DeclarationKind.CATCH,
          node: handler,
          statement: undefined,
          isLoopHead: false
        }
      });
    }

    const statements = listOf({
      node: body,
      key: "body"
    });
    this.declarations.declareLexical({
      scope,
      statements
    });
    const inner = {
      ...state,
      scope
    };
    if (param !== undefined) {
      this.visitPattern({
        pattern: param,
        state: inner,
        parent: handler
      });
    }

    this.parents.set(body, handler);
    this.visitAll({
      nodes: statements,
      state: inner,
      parent: body
    });
  }

  private visitFunction({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    if (state.paramOwner !== null) {
      state.paramOwner.hasParamClosure = true;
    }

    const context = this.openContext({
      kind: node.type === "ArrowFunctionExpression" ? ContextKind.ARROW : ContextKind.FUNCTION,
      node,
      parent: state.context,
      paramOwner: state.paramOwner
    });
    const scope = this.openScope({
      kind: ScopeKind.FUNCTION,
      node,
      parent: state.scope
    });
    const id = childOf({
      node,
      key: "id"
    });
    if (node.type === "FunctionExpression" && id !== undefined) {
      this.declarations.addBinding({
        scope,
        identifier: id,
        kind: BindingKind.FUNCTION_NAME,
        declaration: undefined
      });
    }

    const params = listOf({
      node,
      key: "params"
    });
    for (const param of params) {
      for (const identifier of declaredIdentifiers(param)) {
        this.declarations.addBinding({
          scope,
          identifier,
          kind: BindingKind.PARAM,
          declaration: {
            kind: DeclarationKind.PARAM,
            node,
            statement: undefined,
            isLoopHead: false
          }
        });
      }
    }

    const body = childOf({
      node,
      key: "body"
    });
    const statements = body?.type === "BlockStatement" ? listOf({
      node: body,
      key: "body"
    }) : [];
    this.declarations.declareBody({
      scope,
      statements
    });
    const inner = {
      scope,
      context,
      paramOwner: state.paramOwner
    };
    for (const param of params) {
      this.visitPattern({
        pattern: param,
        state: {
          ...inner,
          paramOwner: context
        },
        parent: node
      });
    }

    if (body === undefined) {
      return;
    }

    this.parents.set(body, node);

    if (body.type === "BlockStatement") {
      this.visitAll({
        nodes: statements,
        state: inner,
        parent: body
      });
      return;
    }

    this.visit({
      node: body,
      state: inner,
      parent: node
    });
  }

  private visitClass({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    if (state.paramOwner !== null) {
      state.paramOwner.hasParamClosure = true;
    }

    const scope = this.openScope({
      kind: ScopeKind.CLASS,
      node,
      parent: state.scope
    });
    const id = childOf({
      node,
      key: "id"
    });
    const name = identifierName(id);
    if (id !== undefined && name !== undefined) {
      this.declarations.addBinding({
        scope,
        identifier: id,
        kind: BindingKind.CLASS_NAME,
        declaration: undefined
      });
      const inner = scope.bindings.get(name);
      if (inner !== undefined && node.type === "ClassDeclaration") {
        inner.alias = this.lookup({
          name,
          scope: state.scope
        });
      }
    }

    const inner = {
      ...state,
      scope
    };
    this.visitChild({
      node,
      state: inner,
      key: "superClass"
    });
    const body = childOf({
      node,
      key: "body"
    });
    if (body !== undefined) {
      this.parents.set(body, node);
    }

    if (body === undefined) {
      return;
    }

    for (const member of listOf({
      node: body,
      key: "body"
    })) {
      this.visitClassMember({
        member,
        state: inner,
        parent: body
      });
    }
  }

  private visitClassMember({ member, state, parent }: {
    member: SyntaxNode;
    state: State;
    parent: SyntaxNode;
  }) {
    this.parents.set(member, parent);

    if (member.type === "StaticBlock") {
      this.visitStaticBlock({
        node: member,
        state
      });
      return;
    }

    const key = childOf({
      node: member,
      key: "key"
    });
    if (key !== undefined && isFlagged({
      node: member,
      key: "computed"
    })) {
      this.visit({
        node: key,
        state,
        parent: member
      });
    }

    const value = childOf({
      node: member,
      key: "value"
    });
    if (value === undefined) {
      return;
    }

    if (member.type === "MethodDefinition") {
      this.visit({
        node: value,
        state,
        parent: member
      });
      return;
    }

    const context = this.openContext({
      kind: ContextKind.FIELD,
      node: member,
      parent: state.context,
      paramOwner: state.paramOwner
    });
    this.visit({
      node: value,
      state: {
        ...state,
        context
      },
      parent: member
    });
  }

  private visitStaticBlock({ node, state }: {
    node: SyntaxNode;
    state: State;
  }) {
    const context = this.openContext({
      kind: ContextKind.STATIC,
      node,
      parent: state.context,
      paramOwner: state.paramOwner
    });
    const scope = this.openScope({
      kind: ScopeKind.STATIC,
      node,
      parent: state.scope
    });
    const statements = listOf({
      node,
      key: "body"
    });
    this.declarations.declareBody({
      scope,
      statements
    });
    this.visitAll({
      nodes: statements,
      state: {
        scope,
        context,
        paramOwner: state.paramOwner
      },
      parent: node
    });
  }
}

/** Resolves every name of a module to the scope that declares it. */
export function analyse(program: ESTree.Program) {
  const analyzer = new Analyzer();
  analyzer.run(program);
  return analyzer;
}
