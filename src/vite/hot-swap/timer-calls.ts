import { analyse } from "./closures/analysis.ts";
import type { Analysis } from "./closures/analysis.ts";
import { childOf, declaredIdentifiers, identifierName } from "./closures/nodes.ts";
import { EditBuffer } from "./edit-buffer.ts";
import { quoted } from "./emit.ts";
import { identifierNames, nodesOf } from "./syntax.ts";
import type { SyntaxNode } from "./syntax.ts";
import type { ESTree } from "vite";

const TIMER_NAMES = ["setInterval", "setTimeout"] as const;
const OWN_TIMERS = "__winuiOwnTimers";
const END_TIMERS = "__winuiEndTimersOnRemoval";
const PROMISE = "Promise";
const WITH_RESOLVERS = "withResolvers";

function calleeOf(node: SyntaxNode) {
  return childOf({
    node,
    key: "callee"
  });
}

// The names `Promise.withResolvers()` is assigned to
function resolverNames(nodes: readonly SyntaxNode[]) {
  const patterns = nodes.filter(node => node.type === "VariableDeclarator").flatMap(node => {
    const init = childOf({
      node,
      key: "init"
    });
    const maker = init === undefined ? undefined : calleeOf(init);
    const pattern = childOf({
      node,
      key: "id"
    });
    const isResolvers = maker !== undefined && pattern !== undefined && identifierNames(maker).has(WITH_RESOLVERS);
    return isResolvers ? [pattern] : [];
  });
  return new Set(patterns.flatMap(declaredIdentifiers).map(identifierName));
}

function isInPromise({ call, parents }: {
  call: SyntaxNode;
  parents: Analysis["parents"];
}) {
  for (let node = parents.get(call); node !== undefined; node = parents.get(node)) {
    const isPromise = node.type === "NewExpression" && identifierName(calleeOf(node)) === PROMISE;
    if (isPromise) {
      return true;
    }
  }

  return false;
}

/**
 * The callees of the calls that start one of the module's timers: the global
 * functions, not a name the module declares or imports. A timer that settles a
 * promise is left out: someone waits for it, another module too, and cancelled
 * it would leave them waiting for ever.
 */
function timerCallees(program: ESTree.Program) {
  const { references, moduleReads, parents } = analyse(program);
  const declared = new Set([...references, ...moduleReads].map(({ node }) => node));
  const nodes = nodesOf(program);
  const resolvers = resolverNames(nodes);
  return nodes.filter(node => node.type === "CallExpression").flatMap(call => {
    const callee = calleeOf(call);
    const isTimer = callee !== undefined && !declared.has(callee) && TIMER_NAMES.some(name => name === identifierName(callee));
    if (!isTimer) {
      return [];
    }

    const isWait = isInPromise({
      call,
      parents
    }) || [...identifierNames(call)].some(name => resolvers.has(name));
    return isWait ? [] : [callee];
  });
}

/**
 * Makes the timers a module starts its own (`owned-timers.ts`), so that they
 * end when nothing imports it any more. A module that starts none takes part
 * too: the code it had before an edit may have started some.
 */
export function ownTimerCalls({ code, parse, id, runtimeImport }: {
  code: string;
  parse: (code: string) => ESTree.Program;
  id: string;
  runtimeImport: string;
}) {
  const output = new EditBuffer(code);
  const isNamed = TIMER_NAMES.some(name => code.includes(name));
  for (const callee of isNamed ? timerCallees(parse(code)) : []) {
    output.overwrite({
      start: callee.start,
      end: callee.end,
      text: `${OWN_TIMERS}(import.meta.hot).${code.slice(callee.start, callee.end)}`
    });
  }

  output.prepend(`import { ownTimers as ${OWN_TIMERS}, endTimersOnRemoval as ${END_TIMERS} } from ${quoted(runtimeImport)};\n${END_TIMERS}(import.meta.hot);\n`);
  return output.result(id);
}
