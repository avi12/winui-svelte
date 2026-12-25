import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import { childrenOf, fingerprint, nodesOf } from "#src/vite/hot-swap/syntax.js";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";
import { componentFunction, hasParameters, isFunction, isOwnStatement, readsLocal } from "./scopes.ts";
import type { Ancestors } from "./scopes.ts";
import { KEEPER_END, keeperImport, keeperStart } from "./marks.ts";
import { initialiserSignature, moduleDeclarations } from "./signature.ts";
import type { Declarations } from "./signature.ts";
import type { ESTree } from "vite";

/**
 * Rewrites what Svelte compiled under the dev server so a hot update can hand
 * each `$state` over: `$.tag($.state(0), "count")` becomes
 * `$.tag($$keepState({ label: "count", ..., create: () => $.state(0) }), "count")`,
 * and a statement of a component's script that calls a function or makes an
 * instance runs through `$$keepMade`, so the states made in it are known by it.
 */

const KEEP_STATE = "$$keepState";
const KEEP_MADE = "$$keepMade";
// The labels Svelte's development build gives its sources and proxies.
const TAGGED = /\$\.(?:tag|tag_proxy)\(/u;
const PROXY_TAG = "$.tag_proxy";
const TAGS = new Set(["$.tag", PROXY_TAG]);
const STATE_CALL = "$.state";
const PROXY_CALL = "$.proxy";
const STATE_CALLS = new Set([STATE_CALL, PROXY_CALL]);
const SVELTE_CALL_PREFIX = "$.";
// The functions Svelte makes a template with.
const TEMPLATE_ROOT = /^root(?:_\d+)?$/u;
const SUSPENDING = new Set(["AwaitExpression", "YieldExpression"]);

/** An expression to run through one of the two keepers. */
interface Wrap {
  readonly node: SyntaxNode;
  readonly keeper: string;
  readonly site: object;
}

interface Rewrite {
  readonly code: string;
  readonly declarations: Declarations;

  /** Names the module in the keys of the states its functions make. */
  readonly moduleName: string;

  /** Whether the module is a component. */
  readonly isComponent: boolean;
  readonly wraps: Wrap[];
}

function isCall(node: SyntaxNode | undefined): node is SyntaxNode & ESTree.CallExpression {
  return node?.type === "CallExpression";
}

function textOf({ code, node }: {
  readonly code: string;
  readonly node: SyntaxNode;
}) {
  return code.slice(node.start, node.end);
}

function isSuspending(node: SyntaxNode) {
  return nodesOf(node).some(({ type }) => SUSPENDING.has(type));
}

// The call that makes a state and its label, when `node` is the labelling of one.
function taggedState({ code, node }: {
  readonly code: string;
  readonly node: SyntaxNode;
}) {
  if (!isCall(node)) {
    return undefined;
  }

  const tag = textOf({
    code,
    node: node.callee
  });
  const [state, label] = node.arguments;
  const isLabelled = TAGS.has(tag) && isCall(state) && label?.type === "Literal" && typeof label.value === "string";
  const isState = isLabelled && STATE_CALLS.has(
                                  textOf({
    code,
    node: state.callee
  })
                                );
  return isState ? {
    state,
    label: label.value,
    isProxy: tag === PROXY_TAG
  } : undefined;
}

function applyWrap({ buffer, node, keeper, site }: Wrap & { readonly buffer: EditBuffer }) {
  const fields = JSON.stringify(site).slice(1, -1);
  buffer.appendLeft({
    position: node.start,
    text: keeperStart({
      keeper,
      fields
    })
  });
  buffer.appendLeft({
    position: node.end,
    text: KEEPER_END
  });
}

function rewriteState({ rewrite, node, ancestors }: {
  readonly rewrite: Rewrite;
  readonly node: SyntaxNode;
  readonly ancestors: Ancestors;
}) {
  const { code, declarations, moduleName, wraps } = rewrite;
  const tagged = taggedState({
    code,
    node
  });
  const isKeepable = tagged !== undefined && !isSuspending(tagged.state);
  if (!isKeepable) {
    return;
  }

  const { state, label, isProxy } = tagged;
  const isOwn = isOwnStatement(ancestors);
  const isMade = ancestors.some(ancestor => isFunction(ancestor) || ancestor.type === "ClassBody");
  // A state of the module itself is the hot swap's to keep (`transform.ts`)
  const isModuleState = !isOwn && !isMade;
  if (isModuleState) {
    return;
  }

  // The initialiser: what is inside `$.state()`, so a variable that only
  // becomes assigned (`$.proxy(x)` to `$.state($.proxy(x))`) still has it
  const [inner] = isProxy ? [state] : state.arguments;
  const initialiser = inner ?? state;
  const hasOuterParameters = !isOwn && hasParameters(ancestors);
  const isParameterised = !isOwn && readsLocal({
    node: initialiser,
    ancestors
  });
  wraps.push({
    node: state,
    keeper: KEEP_STATE,
    site: {
      label,
      signature: initialiserSignature({
        code,
        initialiser,
        declarations
      }),
      ...isProxy && {
         isProxy 
      },
      ...!isOwn && {
         helper: moduleName 
      },
      ...isParameterised && {
         isParameterised 
      },
      ...hasOuterParameters && {
         hasParameters: true 
      }
    }
  });
}

// What a statement of a component's script evaluates, when that calls the
// app's code: Svelte's own calls make no state of a class or a function.
function madeBy({ code, statement }: {
  readonly code: string;
  readonly statement: SyntaxNode & ESTree.Statement;
}) {
  const made = statement.type === "VariableDeclaration" ? statement.declarations.map(({ id, init }) => ({
    name: textOf({
      code,
      node: id
    }),
    node: init
  })) : [];
  if (statement.type === "ExpressionStatement") {
    made.push({
      name: "",
      node: statement.expression
    });
  }

  return made.flatMap(({ name, node }) => {
    const isPlain = node === null || isFunction(node) || textOf({
      code,
      node
    }).startsWith(SVELTE_CALL_PREFIX);
    const isRewritten = !isPlain && !isSuspending(node) && nodesOf(node).some(inner => {
      const isAppCall = isCall(inner) && !code.startsWith(SVELTE_CALL_PREFIX, inner.start) && !TEMPLATE_ROOT.test(
                                                                                                 textOf({
        code,
        node: inner.callee
      })
                                                                                               );
      return inner.type === "NewExpression" || isAppCall;
    });
    return isRewritten ? [{
      name,
      node
    }] : [];
  });
}

function rewriteStatements({ rewrite, component }: {
  readonly rewrite: Rewrite;
  readonly component: SyntaxNode & ESTree.Function;
}) {
  const { code, wraps } = rewrite;
  for (const statement of component.body?.body ?? []) {
    for (const { name, node } of madeBy({
      code,
      statement
    })) {
      const hasInnerParameters = nodesOf(node).some(inner => isFunction(inner) && inner.params.length > 0);
      wraps.push({
        node,
        keeper: KEEP_MADE,
        site: {
          statement: `${name} ${fingerprint(
                                  textOf({
            code,
            node
          })
                                )}`,
          ...hasInnerParameters && {
             hasParameters: true 
          }
        }
      });
    }
  }
}

function visit({ rewrite, node, ancestors }: {
  readonly rewrite: Rewrite;
  readonly node: SyntaxNode;
  readonly ancestors: Ancestors;
}) {
  rewriteState({
    rewrite,
    node,
    ancestors
  });

  const component = rewrite.isComponent ? componentFunction({
    node,
    ancestors
  }) : undefined;
  if (component !== undefined) {
    rewriteStatements({
      rewrite,
      component
    });
  }

  for (const child of childrenOf(node)) {
    visit({
      rewrite,
      node: child,
      ancestors: [...ancestors, node]
    });
  }
}

/**
 * Makes the `$state`s of a compiled component or runes module ones a hot
 * update can carry over.
 *
 * @param options - What Svelte compiled, its parsed program, its file and the module that exports `keepState` and `keepMade`.
 * @returns The module with its source map; null when it makes no state and calls nothing that may.
 */
export function rewriteStates({ code, program, id, runtimeImport, isComponent }: {
  readonly code: string;
  readonly program: ESTree.Program;
  readonly id: string;
  readonly runtimeImport: string;
  readonly isComponent: boolean;
}) {
  const mayMakeState = isComponent || TAGGED.test(code);
  if (!mayMakeState) {
    return null;
  }

  const wraps: Wrap[] = [];

  visit({
    rewrite: {
      code,
      wraps,
      // A plain module's functions and classes swap in place, so only a component's can leave old code in kept state
      declarations: isComponent ? moduleDeclarations(program) : new Map(),
      moduleName: fingerprint(id.replaceAll("\\", "/")),
      isComponent
    },
    node: program,
    ancestors: []
  });

  if (wraps.length === 0) {
    return null;
  }

  const buffer = new EditBuffer(code);
  for (const wrap of wraps) {
    applyWrap({
      buffer,
      ...wrap
    });
  }

  buffer.append(
    keeperImport({
      names: `keepMade as ${KEEP_MADE}, keepState as ${KEEP_STATE}`,
      runtimeImport
    })
  );
  return buffer.result(id);
}
