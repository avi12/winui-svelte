import { disposedNames } from "./disposal.ts";
import { EditBuffer } from "./edit-buffer.ts";
import { BEGIN_PACKAGE_SWAP, BEGIN_SWAP, DEFAULT_KEY, DEFAULT_LOCAL, derivedParts, forwardCall, heldValue, keptCall, namedValue, PATTERN_KEY_PREFIX, quoted, staysCall, SWAP } from "./emit.ts";
import { createImportReader, isAwaiting } from "./eager-reads.ts";
import { fieldsMethod } from "./fields.ts";
import { CLOSURE } from "./closures/emit.ts";
import { declaredIdentifiers, identifierName } from "./closures/nodes.ts";
import type { Declarator, SyntaxNode } from "./syntax.ts";
import { createSigner } from "./signatures.ts";
import { identifierNames, isFunctionLike, isMadeByCall } from "./syntax.ts";
import type { ESTree } from "vite";

/**
 * Rewrites a module so that it swaps in place on a hot update
 * (`runtime.ts` does the work at run time):
 *
 * - it accepts its own updates (`import.meta.hot.accept()`);
 * - its top-level functions and classes (exported or not, declared or held
 *   by a `const`) become stable forwarders to the newest implementation;
 * - its top-level `let` and `var` bindings, and the `const` bindings made by
 *   a call or `new`, keep their value from the previous evaluation, as long
 *   as their initialiser (and the module's own variables it reads) did not
 *   change; literals and everything else evaluate again;
 * - a top-level value made from imports is made again in place once one of
 *   them swaps (`derived-reads.ts`), and nothing else of the module is;
 * - re-exports (`export * from`, `export { x } from`) pass through.
 *
 * A module that handles its own updates (`import.meta.hot.accept`,
 * `acceptExports` or `decline`) is rewritten the same way, and is not made to
 * accept itself: when it updates stays its own business. What a `dispose` or
 * `prune` callback reaches is never kept (`disposal.ts`).
 */
export interface HotSwapSource {
  /** The module's JavaScript, with TypeScript already stripped. */
  code: string;
  /** `code` parsed (the plugin's `this.parse`, or Vite's `parseAst`). */
  program: ESTree.Program;
  /** The module's id, for the source map. */
  id: string;
  /** What the module imports the runtime from. */
  runtimeImport: string;
  /**
   * Whether the module belongs to the package the app is built on rather
   * than to the app: it keeps its object and array literals too (a registry
   * written as `{}`), and a swap that would reset kept state, or a class's
   * static state, ends with a restart reason instead of resetting it.
   */
  isPackage?: boolean;
}

const OWN_HOT_HANDLING = /import\.meta\.hot\.(?:accept|acceptExports|decline)\b/u;

const DeclarationKind = {
  CONST: "const",
  LET: "let",
  VAR: "var"
} as const;

class ModuleRewrite {
  private readonly output: EditBuffer;
  private readonly hoisted: string[] = [];
  private readonly readers: string[] = [];
  private readonly trailer: string[] = [];
  private readonly source: HotSwapSource;
  private readonly disposed: ReadonlySet<string>;
  private readonly signatureOf: ReturnType<typeof createSigner>;
  private readonly readsOf: ReturnType<typeof createImportReader>;

  constructor(source: HotSwapSource) {
    this.source = source;
    this.output = new EditBuffer(source.code);
    this.disposed = disposedNames(source);
    this.signatureOf = createSigner(source);
    this.readsOf = createImportReader(source.program);
  }

  run() {
    for (const statement of this.source.program.body) {
      this.rewriteStatement(statement);
    }

    const isPackage = this.source.isPackage === true;
    const begin = isPackage ? "beginPackageSwap" : "beginSwap";
    const local = isPackage ? BEGIN_PACKAGE_SWAP : BEGIN_SWAP;
    const preamble = [
      `import { ${begin} as ${local} } from ${quoted(this.source.runtimeImport)};`,
      `const ${SWAP} = ${local}(import.meta.hot);`,
      ...this.hoisted
    ];
    this.output.prepend(`${preamble.join("\n")}\n`);
    const ending = [
      ...this.trailer,
      `${SWAP}.commit([${this.readers.join(", ")}]);`
    ];
    if (!OWN_HOT_HANDLING.test(this.source.code)) {
      ending.push("if (import.meta.hot) {", "  import.meta.hot.accept();", "}");
    }

    this.output.append(`\n${ending.join("\n")}\n`);
    return this.output.result(this.source.id);
  }

  private text(node: SyntaxNode) {
    return this.source.code.slice(node.start, node.end);
  }

  // Where a class's body begins, and the method that goes there to say how its fields begin.
  private fieldsOf({ body }: ESTree.Class) {
    return {
      position: body.start + 1,
      text: fieldsMethod({
        members: body.body,
        text: node => this.text(node)
      })
    };
  }

  // A value's code, a class with the beginnings of its fields.
  private valueText(node: SyntaxNode & (ESTree.Expression | ESTree.Declaration)) {
    const code = this.text(node);
    const isClass = node.type === "ClassExpression" || node.type === "ClassDeclaration";
    if (!isClass) {
      return code;
    }

    const { position, text } = this.fieldsOf(node);
    const offset = position - node.start;
    return code.slice(0, offset) + text + code.slice(offset);
  }

  private rewriteStatement(statement: ESTree.Program["body"][number]) {
    switch (statement.type) {
      case "FunctionDeclaration":
      case "ClassDeclaration":
      case "VariableDeclaration":
        this.rewriteDeclaration(statement);
        return;
      case "ExportNamedDeclaration":
        if (statement.declaration !== null) {
          this.rewriteDeclaration(statement.declaration);
        }

        return;
      case "ExportDefaultDeclaration":
        this.rewriteDefault(statement);
        return;
      default:
    }
  }

  private rewriteDeclaration(declaration: ESTree.Declaration) {
    switch (declaration.type) {
      case "FunctionDeclaration":
        if (declaration.id !== null) {
          this.hoistForward(declaration.id.name);
        }

        return;
      case "ClassDeclaration":
        if (declaration.id !== null) {
          this.output.appendLeft(this.fieldsOf(declaration));
          this.forwardClassAfter({
            name: declaration.id.name,
            node: declaration
          });
        }

        return;
      case "VariableDeclaration":
        this.rewriteVariables(declaration);
        return;
      default:
    }
  }

  // A function declaration is hoisted, so its forwarder is in place before
  // any of the module's code runs.
  private hoistForward(name: string) {
    const forward = forwardCall({
      key: name,
      value: name,
      isClass: false
    });
    this.hoisted.push(`${name} = ${forward};`);
  }

  private forwardClassAfter({ name, node }: {
    name: string;
    node: SyntaxNode;
  }) {
    const forward = forwardCall({
      key: name,
      value: name,
      isClass: true
    });
    this.output.appendLeft({
      position: this.statementEnd(node),
      text: `\n${name} = ${forward};`
    });
  }

  // A declaration under `export` ends with its statement.
  private statementEnd(node: SyntaxNode) {
    const statement = this.source.program.body.find(candidate => candidate.start <= node.start && node.end <= candidate.end);
    return statement?.end ?? node.end;
  }

  private rewriteVariables(declaration: ESTree.VariableDeclaration) {
    const isKind = Object.values(DeclarationKind).some(kind => kind === declaration.kind);
    if (!isKind) {
      return;
    }

    for (const declarator of declaration.declarations) {
      this.rewriteDeclarator({
        declarator,
        declaration
      });
    }
  }

  private rewriteDeclarator({ declarator, declaration }: {
    declarator: Declarator;
    declaration: ESTree.VariableDeclaration;
  }) {
    const { id, init } = declarator;
    const isConstant = declaration.kind === DeclarationKind.CONST;
    const isFunction = init !== null && isFunctionLike(init);
    if (isFunction) {
      const isForwarded = isConstant && id.type === "Identifier";
      if (isForwarded) {
        this.forwardInitialiser({
          name: id.name,
          init
        });
      }

      return;
    }

    const isDisposed = [...identifierNames(id)].some(name => this.disposed.has(name));
    const isDerived = init !== null && this.derive({
      init,
      declarator,
      declaration,
      isDisposed
    });
    if (isDisposed || isDerived) {
      return;
    }

    if (id.type !== "Identifier") {
      this.keepPattern({
        declarator,
        init
      });
      return;
    }

    if (isConstant) {
      this.keepConstant({
        name: id.name,
        init
      });
      return;
    }

    this.keepVariable({
      name: id.name,
      declarator
    });
  }

  // A value made from imports is made again in place when one swaps, so its `const` gives way to a `let`. Not one its
  // module disposes of (its effects are the module's to undo), nor one that waits for a promise: the report names those
  private derive({ init, declarator: { id }, declaration, isDisposed }: {
    init: ESTree.Expression;
    declarator: Declarator;
    declaration: ESTree.VariableDeclaration;
    isDisposed: boolean;
  }) {
    const reads = this.source.isPackage === true ? [] : this.readsOf(init);
    if (reads.length === 0) {
      return false;
    }

    const names = declaredIdentifiers(id).flatMap(node => identifierName(node) ?? []);
    const isOutOfReach = isDisposed || isAwaiting(init);
    if (isOutOfReach) {
      this.trailer.push(
        staysCall({
        key: names.join(", "),
        reads
      })
      );
      return false;
    }

    const isPattern = id.type !== "Identifier";
    const isVariable = !isPattern && declaration.kind !== DeclarationKind.CONST;
    const { before, after } = derivedParts({
      key: isPattern ? `${PATTERN_KEY_PREFIX}${names.join(",")}` : id.name,
      signature: this.signatureOf(init),
      reads,
      isKept: isVariable || isMadeByCall(init),
      isPattern,
      target: this.text(id),
      names
    });
    if (declaration.kind === DeclarationKind.CONST) {
      this.output.overwrite({
        start: declaration.start,
        end: declaration.start + DeclarationKind.CONST.length,
        text: DeclarationKind.LET
      });
    }

    this.output.appendLeft({
      position: init.start,
      text: before
    });
    this.output.appendLeft({
      position: init.end,
      text: after
    });
    return true;
  }

  private forwardInitialiser({ name, init }: {
    name: string;
    init: ESTree.Expression;
  }) {
    const value = namedValue({
      name,
      value: this.valueText(init)
    });
    const forward = forwardCall({
      key: name,
      value,
      isClass: init.type === "ClassExpression"
    });
    this.output.overwrite({
      start: init.start,
      end: init.end,
      text: forward
    });
  }

  private keepConstant({ name, init }: {
    name: string;
    init: ESTree.Expression | null;
  }) {
    // Each evaluation has a handle of its own to the closure runtime, which rolls back what it defined
    const isHandle = name === CLOSURE;
    if (init === null || isHandle || !this.isKept(init)) {
      return;
    }

    this.replaceWithKept({
      key: name,
      init
    });
  }

  private isKept(init: ESTree.Expression) {
    const isLiteral = init.type === "ObjectExpression" || init.type === "ArrayExpression";
    return isMadeByCall(init) || this.source.isPackage === true && isLiteral;
  }

  // A pattern made by a call keeps the value it was destructured from.
  private keepPattern({ declarator, init }: {
    declarator: Declarator;
    init: ESTree.Expression | null;
  }) {
    if (init === null || !isMadeByCall(init)) {
      return;
    }

    const names = [...identifierNames(declarator.id)].join(",");
    this.replaceWithKept({
      key: `${PATTERN_KEY_PREFIX}${names}`,
      init
    });
  }

  private replaceWithKept({ key, init }: {
    key: string;
    init: ESTree.Expression;
  }) {
    const value = heldValue({
      key,
      value: this.text(init)
    });
    const kept = keptCall({
      key,
      signature: this.signatureOf(init),
      reads: this.readsOf(init),
      value
    });
    this.output.overwrite({
      start: init.start,
      end: init.end,
      text: kept
    });
  }

  // A `let` keeps the value it has when the next evaluation starts, read
  // through the module's own binding.
  private keepVariable({ name, declarator }: {
    name: string;
    declarator: Declarator;
  }) {
    const { init } = declarator;
    const signature = this.signatureOf(init);
    const kept = keptCall({
      key: name,
      signature,
      reads: init === null ? [] : this.readsOf(init),
      value: init === null ? "undefined" : `(${this.text(init)})`
    });
    if (init === null) {
      this.output.appendLeft({
        position: declarator.id.end,
        text: ` = ${kept}`
      });
    } else {
      this.output.overwrite({
        start: init.start,
        end: init.end,
        text: kept
      });
    }

    this.readers.push(`[${quoted(name)}, () => ${name}]`);
  }

  private rewriteDefault(statement: ESTree.ExportDefaultDeclaration) {
    const { declaration } = statement;
    const isNamedDeclaration = (declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration") &&
      declaration.id !== null;
    if (isNamedDeclaration && declaration.id !== null) {
      // `export default function f` binds `f`: it becomes a plain declaration,
      // forwarded like any other, exported under its name.
      this.output.remove({
        start: statement.start,
        end: declaration.start
      });
      this.rewriteDeclaration(declaration);
      this.trailer.push(`export { ${declaration.id.name} as default };`);
      return;
    }

    const isAnonymous = declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration" ||
      isFunctionLike(declaration);
    if (isAnonymous) {
      const value = namedValue({
        name: DEFAULT_KEY,
        value: this.valueText(declaration)
      });
      const forward = forwardCall({
        key: DEFAULT_KEY,
        value,
        isClass: declaration.type.startsWith("Class")
      });
      this.replaceDefault({
        statement,
        value: forward
      });
      return;
    }

    const isKept = declaration.type !== "TSInterfaceDeclaration" && isMadeByCall(declaration);
    const reads = this.readsOf(declaration);
    const isDerived = this.source.isPackage !== true && reads.length > 0 && !isAwaiting(declaration);
    if (isDerived) {
      const { before, after } = derivedParts({
        key: DEFAULT_KEY,
        signature: this.signatureOf(declaration),
        reads,
        isKept,
        isPattern: false,
        target: DEFAULT_LOCAL,
        names: [DEFAULT_LOCAL]
      });
      this.replaceDefault({
        statement,
        value: `${before}${this.text(declaration)}${after}`
      });
      return;
    }

    if (isKept) {
      const value = heldValue({
        key: DEFAULT_KEY,
        value: this.text(declaration)
      });
      this.replaceDefault({
        statement,
        value: keptCall({
          key: DEFAULT_KEY,
          signature: this.signatureOf(declaration),
          reads,
          value
        })
      });
    }
  }

  private replaceDefault({ statement, value }: {
    statement: ESTree.ExportDefaultDeclaration;
    value: string;
  }) {
    this.output.overwrite({
      start: statement.start,
      end: statement.end,
      text: `let ${DEFAULT_LOCAL} = ${value};`
    });
    this.trailer.push(`export { ${DEFAULT_LOCAL} as default };`);
  }
}

/** The module rewritten to swap in place, with its source map. */
export function rewriteForHotSwap(source: HotSwapSource) {
  return new ModuleRewrite(source).run();
}
