import { analyse } from "./closures/analysis.ts";
import { CLOSURE } from "./closures/emit.ts";
import { quoted } from "./emit.ts";
import { childOf, identifierName, isClassNode, isFlagged, isFunctionNode, listOf, stringOf } from "./closures/nodes.ts";
import { BindingKind, DeclarationKind } from "./closures/scope-types.ts";
import type { Binding } from "./closures/scope-types.ts";
import { childrenOf } from "./syntax.ts";
import type { SyntaxNode } from "./syntax.ts";
import type { ESTree } from "vite";

// What the rewrites import for themselves is made again by each evaluation
const REWRITE_PREFIX = "__winui";
const CONSTRUCTOR = "constructor";
const AWAIT = "AwaitExpression";
const NAMESPACE_SPECIFIER = "ImportNamespaceSpecifier";

// Svelte's runtime, as it names it in the code it compiles
const RUNES = "$";

// What calls the functions it is given before it returns
const CALLS_AT_ONCE = new Set(["every", "filter", "find", "findIndex", "findLast", "findLastIndex", "flatMap", "forEach", "from", "groupBy", "map", "Promise", "reduce", "reduceRight", "replace", "replaceAll", "some", "sort", "toSorted"]);

// What calls a function the closure pass moved, once the one left in its place is called
const MOVED_CALL = "call";

// The parts of a node by key; `name` is that of a property or a member, where the source says it
function partsOf(node: SyntaxNode | undefined) {
  return {
    child: (key: string) => node === undefined ? undefined : childOf({
      node,
      key
    }),
    list: (key: string) => node === undefined ? [] : listOf({
      node,
      key
    }),
    name(key: string) {
      const isNamed = node !== undefined && !isFlagged({
        node,
        key: "computed"
      });
      return isNamed ? identifierName(
        childOf({
        node,
        key
      })
      ) : undefined;
    }
  };
}

/** Whether running a node waits for a promise, other than in the functions it makes. */
export function isAwaiting(node: SyntaxNode) {
  const pending = [node];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    if (current.type === AWAIT) {
      return true;
    }

    pending.push(...isFunctionNode(current) ? [] : childrenOf(current));
  }

  return false;
}

// A call of the closure pass, which takes the functions inside functions out of them (`closures/emit.ts`)
function closureCall(node: SyntaxNode | undefined) {
  const callee = partsOf(node).child("callee");
  const isClosureCall = identifierName(partsOf(callee).child("object")) === CLOSURE;
  if (!isClosureCall) {
    return undefined;
  }

  const [options] = partsOf(node).list("arguments");
  function option(name: string) {
    return partsOf(partsOf(options).list("properties").find(property => partsOf(property).name("key") === name)).child("value");
  }

  function text(name: string) {
    const literal = option(name);
    return literal === undefined ? undefined : stringOf({
      node: literal,
      key: "value"
    });
  }

  return {
    method: partsOf(callee).name("property"),
    site: text("site") ?? "",
    name: text("name"),
    factory: option("factory")
  };
}

// The functions the closure pass moved, by the site they are called at
function movedFunctions(program: ESTree.Program) {
  const moved = new Map<string, SyntaxNode>();
  for (const statement of program.body) {
    const definition = closureCall(partsOf(statement).child("expression"));
    const [returned] = partsOf(partsOf(definition?.factory).child("body")).list("body");
    const made = partsOf(returned).child("argument");
    if (definition !== undefined && made !== undefined) {
      moved.set(definition.site, made);
    }
  }

  return moved;
}

function namespacesOf(program: ESTree.Program) {
  const specifiers = program.body.flatMap(statement => statement.type === "ImportDeclaration" ? statement.specifiers : []);
  return new Set(specifiers.filter(({ type }) => type === NAMESPACE_SPECIFIER).map(({ local }) => local.name));
}

function namesOf(program: ESTree.Program) {
  const { moduleReads, references } = analyse(program);
  return {
    bindings: new Map<SyntaxNode, Binding>([...moduleReads, ...references].map(({ node, binding }) => [node, binding])),
    namespaces: namespacesOf(program),
    moved: movedFunctions(program)
  };
}

// What a name was declared with: a function, a class or a variable's initialiser
function valuesOf(binding: Binding | undefined) {
  return (binding?.declarations ?? []).flatMap(({ kind, node }) => {
    const isDeclaredWhole = kind === DeclarationKind.FUNCTION || kind === DeclarationKind.CLASS;
    const value = kind === DeclarationKind.DECLARATOR ? partsOf(node).child("init") : undefined;
    return isDeclaredWhole ? node : value ?? [];
  });
}

/** One initialiser followed as it runs: into the module's own functions and classes it calls, and the variables it reads. */
class Run {
  readonly reads = new Set<string>();
  private readonly names: ReturnType<typeof namesOf>;
  private readonly evaluated = new Set<SyntaxNode>();
  private readonly called = new Set<SyntaxNode>();
  // The functions met by the name of what holds them, and the members called: either may come first
  private readonly functions = new Map<string, SyntaxNode[]>();
  private readonly calledMembers = new Set<string>();

  constructor(names: ReturnType<typeof namesOf>) {
    this.names = names;
  }

  evaluate(node: SyntaxNode | undefined) {
    if (node === undefined || this.evaluated.has(node)) {
      return;
    }

    this.evaluated.add(node);
    const isOnlyMade = isFunctionNode(node) || isClassNode(node);
    if (isOnlyMade) {
      this.meet({
        name: partsOf(node).name("id"),
        node
      });
      return;
    }

    const isImportRead = this.readImport(node);
    if (isImportRead) {
      return;
    }

    const isCall = node.type === "CallExpression" || node.type === "NewExpression";
    if (isCall) {
      this.evaluateCall(node);
      return;
    }

    for (const value of valuesOf(this.names.bindings.get(node))) {
      this.evaluate(value);
    }

    this.evaluateParts(node);
  }

  private evaluateParts(node: SyntaxNode) {
    if (node.type === "Property") {
      this.meet({
        name: partsOf(node).name("key"),
        node: partsOf(node).child("value")
      });
    }

    for (const child of childrenOf(node)) {
      this.evaluate(child);
    }
  }

  // An import, or the members of it that are all the initialiser takes: what else it holds does not matter
  private readImport(node: SyntaxNode) {
    const path: string[] = [];
    let target: SyntaxNode | undefined = node;
    while (target?.type === "MemberExpression") {
      const name = partsOf(target).name("property");
      if (name === undefined) {
        return false;
      }

      path.unshift(name);
      target = partsOf(target).child("object");
    }

    const binding = target === undefined ? undefined : this.names.bindings.get(target);
    const isImport = binding?.kind === BindingKind.IMPORT && !binding.name.startsWith(REWRITE_PREFIX);
    if (!isImport) {
      return false;
    }

    // A namespace is the same object before and after a swap, so it is read by what it exports
    const isNamespace = this.names.namespaces.has(binding.name);
    const [exported, ...members] = path;
    const isWhole = isNamespace && exported === undefined;
    const root = isNamespace ? `${binding.name}.${exported}` : binding.name;
    const names = isNamespace ? members : path;
    this.reads.add(isWhole ? `...Object.values(${binding.name}).map(value => [value])` : `[${[root, ...names.map(quoted)].join(", ")}]`);
    return true;
  }

  private evaluateCall(node: SyntaxNode) {
    const callee = partsOf(node).child("callee");
    const target = partsOf(callee).child("object");
    // What a rune is given is the first value of a state, which goes on from there
    const isRune = identifierName(target) === RUNES && this.names.namespaces.has(RUNES);
    const isMoved = closureCall(node) !== undefined;
    if (isMoved) {
      this.evaluateMoved(node);
    }

    if (isRune || isMoved) {
      return;
    }

    // A method is read off the object it is called on, whose contents it is there for
    const isNamespaceMember = this.names.namespaces.has(identifierName(target) ?? "");
    const isMethod = target !== undefined && node.type === "CallExpression" && !isNamespaceMember;
    this.evaluate(isMethod ? target : callee);
    for (const argument of partsOf(node).list("arguments")) {
      this.evaluate(argument);
    }

    this.call(callee);
    const isAtOnce = CALLS_AT_ONCE.has(identifierName(callee) ?? partsOf(callee).name("property") ?? "");
    for (const argument of isAtOnce ? partsOf(node).list("arguments") : []) {
      this.call(argument);
    }
  }

  private evaluateMoved(node: SyntaxNode) {
    const closure = closureCall(node);
    const moved = this.names.moved.get(closure?.site ?? "");
    this.meet({
      name: closure?.name,
      node: moved
    });

    if (closure?.method === MOVED_CALL) {
      this.call(moved);
    }
  }

  // The function an expression is runs now
  private call(node: SyntaxNode | undefined) {
    if (node === undefined || this.called.has(node)) {
      return;
    }

    this.called.add(node);

    if (isFunctionNode(node)) {
      this.evaluateParts(node);
      return;
    }

    if (isClassNode(node)) {
      this.construct(node);
      return;
    }

    this.callMember(partsOf(node).name("property"));
    this.call(this.names.moved.get(closureCall(node)?.site ?? ""));
    this.call(partsOf(node).child("expression"));
    // `(0, scope.name)()`, as the closure pass calls a function it moved
    this.call(partsOf(node).list("expressions").at(-1));
    for (const value of valuesOf(this.names.bindings.get(node))) {
      this.call(value);
    }
  }

  private construct(node: SyntaxNode) {
    const base = partsOf(node).child("superClass");
    this.evaluate(base);
    this.call(base);
    for (const member of partsOf(partsOf(node).child("body")).list("body")) {
      const name = partsOf(member).name("key");
      const value = partsOf(member).child("value");
      this.evaluate(value);
      this.meet({
        name,
        node: value
      });

      if (name === CONSTRUCTOR) {
        this.call(value);
      }
    }
  }

  private meet({ name, node }: {
    readonly name: string | undefined;
    readonly node: SyntaxNode | undefined;
  }) {
    if (name === undefined || node === undefined) {
      return;
    }

    this.functions.set(name, [...this.functions.get(name) ?? [], node]);

    if (this.calledMembers.has(name)) {
      this.call(node);
    }
  }

  private callMember(name: string | undefined) {
    if (name === undefined) {
      return;
    }

    this.calledMembers.add(name);
    for (const node of this.functions.get(name) ?? []) {
      this.call(node);
    }
  }
}

/**
 * Tells what an initialiser reads of the module's imports while it runs: its
 * value is made again once one of them is another value (`derived-reads.ts`).
 *
 * A function the initialiser only hands over (a connection's handler) counts
 * for nothing: it reads the import when it is called, which is the new one by
 * then. Only what is known to call what it is given counts (`CALLS_AT_ONCE`);
 * the function of another module may or may not, and a connection made again
 * at each save is the worse mistake.
 *
 * @param program - The module's parsed program.
 * @returns What answers the code of each `Reading` of an initialiser.
 */
export function createImportReader(program: ESTree.Program) {
  let names: ReturnType<typeof namesOf> | undefined;
  return (init: SyntaxNode) => {
    names ??= namesOf(program);
    const run = new Run(names);
    run.evaluate(init);
    return [...run.reads];
  };
}
