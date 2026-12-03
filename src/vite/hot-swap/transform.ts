import { BEGIN_SWAP, DEFAULT_KEY, DEFAULT_LOCAL, forwardCall, heldValue, keptCall, namedValue, PATTERN_KEY_PREFIX, quoted, SWAP } from "./emit.ts";
import type { Declarator, SyntaxNode } from "./syntax.ts";
import { fingerprint, hasPrivateMembers, identifierNames, isFunctionLike, isMadeByCall } from "./syntax.ts";
import MagicString from "magic-string";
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
 * - re-exports (`export * from`, `export { x } from`) pass through.
 *
 * A module that handles its own updates (`import.meta.hot.accept`,
 * `acceptExports` or `decline`) is left as it is.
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
}

const OWN_HOT_HANDLING = /import\.meta\.hot\.(?:accept|acceptExports|decline)\b/u;

const DeclarationKind = {
  CONST: "const",
  LET: "let",
  VAR: "var"
} as const;

class ModuleRewrite {
  private readonly output: MagicString;
  private readonly hoisted: string[] = [];
  private readonly readers: string[] = [];
  private readonly trailer: string[] = [];
  // The source of each top-level variable's initialiser, which a kept
  // value's fingerprint takes in when it reads that variable.
  private readonly variableSources = new Map<string, string>();

  private readonly source: HotSwapSource;

  constructor(source: HotSwapSource) {
    this.source = source;
    this.output = new MagicString(source.code);
  }

  run() {
    this.collectVariableSources();
    for (const statement of this.source.program.body) {
      this.rewriteStatement(statement);
    }

    const preamble = [
      `import { beginSwap as ${BEGIN_SWAP} } from ${quoted(this.source.runtimeImport)};`,
      `const ${SWAP} = ${BEGIN_SWAP}(import.meta.hot);`,
      ...this.hoisted
    ];
    this.output.prepend(`${preamble.join("\n")}\n`);
    const ending = [
      ...this.trailer,
      `${SWAP}.commit([${this.readers.join(", ")}]);`,
      "if (import.meta.hot) {",
      "  import.meta.hot.accept();",
      "}"
    ];
    this.output.append(`\n${ending.join("\n")}\n`);
    return {
      code: this.output.toString(),
      map: this.output.generateMap({
        source: this.source.id,
        includeContent: true,
        hires: true
      })
    };
  }

  private text(node: SyntaxNode) {
    return this.source.code.slice(node.start, node.end);
  }

  private collectVariableSources() {
    for (const statement of this.source.program.body) {
      const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      const isVariables = declaration?.type === "VariableDeclaration";
      if (!isVariables) {
        continue;
      }

      for (const { id, init } of declaration.declarations) {
        if (init === null || isFunctionLike(init)) {
          continue;
        }

        for (const name of identifierNames(id)) {
          this.variableSources.set(name, this.text(init));
        }
      }
    }
  }

  // The initialiser's source, and that of the module's variables it reads
  // (transitively): editing a table a kept `new Set(TABLE)` is made from
  // makes it again.
  private signatureOf(init: SyntaxNode | null) {
    if (init === null) {
      return fingerprint("");
    }

    const parts = [this.text(init)];
    const seen = new Set<string>();
    const pending = [...identifierNames(init)];
    for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
      const variableSource = this.variableSources.get(name);
      const isNewVariable = variableSource !== undefined && !seen.has(name);
      if (!isNewVariable) {
        continue;
      }

      seen.add(name);
      parts.push(variableSource);
    }

    return fingerprint(parts.join("\n"));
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
    node: ESTree.Class;
  }) {
    const forward = forwardCall({
      key: name,
      value: name,
      isClass: !hasPrivateMembers(node)
    });
    this.output.appendLeft(this.statementEnd(node), `\n${name} = ${forward};`);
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
        isConstant: declaration.kind === DeclarationKind.CONST
      });
    }
  }

  private rewriteDeclarator({ declarator, isConstant }: {
    declarator: Declarator;
    isConstant: boolean;
  }) {
    const { id, init } = declarator;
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

  private forwardInitialiser({ name, init }: {
    name: string;
    init: ESTree.Expression;
  }) {
    const value = namedValue({
      name,
      value: this.text(init)
    });
    const forward = forwardCall({
      key: name,
      value,
      isClass: init.type === "ClassExpression" && !hasPrivateMembers(init)
    });
    this.output.overwrite(init.start, init.end, forward);
  }

  private keepConstant({ name, init }: {
    name: string;
    init: ESTree.Expression | null;
  }) {
    if (init === null || !isMadeByCall(init)) {
      return;
    }

    this.replaceWithKept({
      key: name,
      init
    });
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
      value
    });
    this.output.overwrite(init.start, init.end, kept);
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
      value: init === null ? "undefined" : `(${this.text(init)})`
    });
    if (init === null) {
      this.output.appendLeft(declarator.id.end, ` = ${kept}`);
    } else {
      this.output.overwrite(init.start, init.end, kept);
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
      this.output.remove(statement.start, declaration.start);
      this.rewriteDeclaration(declaration);
      this.trailer.push(`export { ${declaration.id.name} as default };`);
      return;
    }

    const isAnonymous = declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration" ||
      isFunctionLike(declaration);
    if (isAnonymous) {
      const value = namedValue({
        name: DEFAULT_KEY,
        value: this.text(declaration)
      });
      const forward = forwardCall({
        key: DEFAULT_KEY,
        value,
        isClass: declaration.type.startsWith("Class") && !hasPrivateMembers(declaration)
      });
      this.replaceDefault({
        statement,
        value: forward
      });
      return;
    }

    const isKept = declaration.type !== "TSInterfaceDeclaration" && isMadeByCall(declaration);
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
          value
        })
      });
    }
  }

  private replaceDefault({ statement, value }: {
    statement: ESTree.ExportDefaultDeclaration;
    value: string;
  }) {
    this.output.overwrite(statement.start, statement.end, `const ${DEFAULT_LOCAL} = ${value};`);
    this.trailer.push(`export { ${DEFAULT_LOCAL} as default };`);
  }
}

/** Whether a module handles its own hot updates, so the swap leaves it alone. */
export function handlesOwnUpdates(code: string) {
  return OWN_HOT_HANDLING.test(code);
}

/** The module rewritten to swap in place, with its source map. */
export function rewriteForHotSwap(source: HotSwapSource) {
  return new ModuleRewrite(source).run();
}
