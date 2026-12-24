import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

/** What opens a scope. */
export const ScopeKind = {
  PROGRAM: "program",
  FUNCTION: "function",
  BLOCK: "block",
  LOOP: "loop",
  SWITCH: "switch",
  CLASS: "class",
  STATIC: "static"
} as const;
/** The values of `ScopeKind`. */
export type ScopeKind = typeof ScopeKind[keyof typeof ScopeKind];

/** How a name was declared. */
export const BindingKind = {
  VAR: "var",
  LEXICAL: "lexical",
  PARAM: "param",
  FUNCTION: "function",
  CLASS: "class",
  CATCH: "catch",
  FUNCTION_NAME: "function-name",
  CLASS_NAME: "class-name",
  IMPORT: "import"
} as const;
/** The values of `BindingKind`. */
export type BindingKind = typeof BindingKind[keyof typeof BindingKind];

/** What runs a piece of code: the module, a function, an arrow, a field initialiser or a static block. */
export const ContextKind = {
  PROGRAM: "program",
  FUNCTION: "function",
  ARROW: "arrow",
  FIELD: "field",
  STATIC: "static"
} as const;
/** The values of `ContextKind`. */
export type ContextKind = typeof ContextKind[keyof typeof ContextKind];

/** Where a binding is written when it is declared. */
export const DeclarationKind = {
  DECLARATOR: "declarator",
  PARAM: "param",
  FUNCTION: "function",
  CLASS: "class",
  CATCH: "catch"
} as const;
/** The values of `DeclarationKind`. */
export type DeclarationKind = typeof DeclarationKind[keyof typeof DeclarationKind];

/** One place that declares a binding. */
export interface Declaration {
  kind: DeclarationKind;
  /** The declarator, the function, the class or the catch clause. */
  node: SyntaxNode;
  /** The `var`/`let`/`const` statement or the loop it heads, for a declarator. */
  statement: SyntaxNode | undefined;
  /** Whether the declaration is the head of a `for` loop. */
  isLoopHead: boolean;
}

/** One use of a name, resolved to its binding. */
export interface Reference {
  node: SyntaxNode;
  binding: Binding;
  scope: Scope;
  context: Context;
  /** The function whose parameter list holds the reference, if any. */
  paramOwner: Context | null;
  isCallee: boolean;
  isShorthand: boolean;
}

/** One use of a name the module declares at its top level. */
export type ModuleRead = Pick<Reference, "node" | "binding">;

/** A name and everything that declares or uses it. */
export interface Binding {
  name: string;
  kind: BindingKind;
  scope: Scope;
  references: Reference[];
  declarations: Declaration[];
  /** For the inner name of a class declaration: the name it declares outside. */
  alias: Binding | undefined;
  /** Closed over by a function in the parameter list, which reads the parameter itself. */
  isPinned: boolean;
}

/** A region of code in which names are declared. */
export interface Scope {
  id: number;
  kind: ScopeKind;
  node: SyntaxNode;
  parent: Scope | null;
  bindings: Map<string, Binding>;
  /** For a loop: the statement run for each iteration. */
  body: SyntaxNode | undefined;
}

/** A piece of code that runs as one unit: the module, a function, a field initialiser or a static block. */
export interface Context {
  kind: ContextKind;
  node: SyntaxNode;
  parent: Context | null;
  /** The function whose parameter list holds this code, if any. */
  paramOwner: Context | null;
  /** `this` read in this arrow or in the arrows nested in it, that this arrow's owner supplies. */
  thisNodes: SyntaxNode[];
  /** What an arrow takes from its function that a copy of it could not (`arguments`, `super`, `new.target`). */
  outerUses: Set<string>;
  usesSuper: boolean;
  hasParamClosure: boolean;
}
