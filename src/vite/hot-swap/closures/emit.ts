import type { FunctionVariables } from "./replaced-variables.ts";
import { quoted } from "#src/vite/hot-swap/emit.js";

/** The handle the rewritten module talks to (`runtime.ts`). */
export const CLOSURE = "__winuiClosure";
/** What the runtime is imported as. */
const OPEN_CLOSURES = "__winuiOpenClosures";
/** A hoisted body's parameter: the scope object its function was made in. */
export const OUTER = "__winuiOuter";
/** A hoisted arrow's parameter: the `this` of the function it was made in. */
export const SELF = "__winuiSelf";
/** The key of a scope object that holds the scope around it. */
export const ENCLOSING = "__winuiUp";
/** The key of a scope object that holds the version of the code that made it. */
export const MADE_BY = "__winuiMadeBy";
const SCOPE_PREFIX = "__winuiScope";
const COPY_PREFIX = "__winuiCopy";
const ARGUMENT_PREFIX = "__winuiArg";
export const NO_SCOPE = "undefined";

/** The local that holds the scope object of the scope numbered `id`. */
export function scopeLocal(id: number) {
  return `${SCOPE_PREFIX}${id}`;
}

/** The extra declarator that copies a declaration's names into scope objects. */
export function copyDeclarator({ index, assignments }: {
  index: number;
  assignments: readonly string[];
}) {
  // `void`, as a `using` would take the copy for a second resource to dispose
  return `, ${COPY_PREFIX}${index} = void (${assignments.join(", ")})`;
}

/** `scope.name`, written for an identifier that is a callee so that `this` is not the scope. */
export function member({ reach, name, isCallee, isShorthand }: {
  reach: string;
  name: string;
  isCallee: boolean;
  isShorthand: boolean;
}) {
  const text = isCallee ? `(0, ${reach}.${name})` : `${reach}.${name}`;
  return isShorthand ? `${name}: ${text}` : text;
}

/** The parameters of a forwarder: as many as the function's `length`. */
function forwarderParameters(length: number) {
  return Array.from({ length }, (_, i) => `${ARGUMENT_PREFIX}${i}`).join(", ");
}

/** Which site a forwarder is for, in which shape, and the scope object it was made with. */
export interface SiteCall {
  site: string;
  shape: string;
  scope: string;
}

function callOptions({ site, shape, scope }: SiteCall) {
  return `site: ${quoted(site)}, shape: ${quoted(shape)}, scope: ${scope}`;
}

/** The expression that stands for an arrow in place. */
export function arrowForwarder({ call, self, name, length }: {
  call: SiteCall;
  self: string;
  name: string;
  length: number;
}) {
  return `${CLOSURE}.arrow({ ${callOptions(call)}, self: ${self}, name: ${quoted(name)}, length: ${length} })`;
}

/** What replaces the parameters and body of a function, a method or an accessor. */
export function functionForwarder({ call, length, isGenerator }: {
  call: SiteCall;
  length: number;
  isGenerator: boolean;
}) {
  const delegate = isGenerator ? "yield* " : "";
  return `(${forwarderParameters(length)}) { return ${delegate}${CLOSURE}.call({ ${callOptions(call)}, self: this, args: arguments }); }`;
}

/** The text before and after a hoisted body's source in its `define` call. */
export function definition({ site, shape, header, isArrow, declaration }: {
  site: string;
  shape: string;
  header: string;
  isArrow: boolean;
  // A function declaration's name and length, which a swap can add to scopes made before it
  declaration: {
    readonly name: string;
    readonly length: number;
  } | undefined;
}) {
  const parameters = isArrow ? `${OUTER}, ${SELF}` : OUTER;
  const declared = declaration === undefined ? "" : `declares: ${quoted(declaration.name)}, length: ${declaration.length}, `;
  return {
    before: `${CLOSURE}.define({ site: ${quoted(site)}, shape: ${quoted(shape)}, ${declared}factory: function (${parameters}) { return ${header}`,
    after: `; } });\n`
  };
}

/** The text before and after a copied declaration, which makes the variables it declares in a scope that lacks them. */
export function lentDefinition({ owner, names, shape, scopes, bare }: {
  owner: string;
  names: readonly string[];
  shape: string;
  // The locals of the scope objects from the one that lacks the variables outwards
  scopes: readonly string[];
  // The variables the copy names as they are, with the scope object that would hold each
  bare: ReadonlyMap<string, string>;
}) {
  const [own = OUTER, ...around] = scopes;
  const reached = around.map((local, i) => `const ${local} = ${scopes[i]}.${ENCLOSING}; `).join("");
  const taken = [...bare].map(([name, reach]) => `let ${name} = ${reach}.${name}; `).join("");
  return {
    before: `${CLOSURE}.lend({ owner: ${quoted(owner)}, names: ${JSON.stringify(names)}, shape: ${quoted(shape)}, make: function (${own}) { ${reached}${taken}let `,
    after: `; return { ${names.join(", ")} }; } });\n`
  };
}

/** The scope object a scope makes where it begins, which says which version of the code made it. */
export function scopeCreation({ id, enclosing }: {
  id: number;
  enclosing: string;
}) {
  return `const ${scopeLocal(id)} = { ${ENCLOSING}: ${enclosing}, ${MADE_BY}: ${CLOSURE}.version };`;
}

/** The lines every rewritten module starts with. */
export function preamble({ runtimeImport, file, unswappable, functions }: {
  runtimeImport: string;
  file: string;
  unswappable: readonly (readonly [string, string])[];
  functions: readonly FunctionVariables[];
}) {
  return [
    `import { openClosures as ${OPEN_CLOSURES} } from ${quoted(runtimeImport)};`,
    `const ${CLOSURE} = ${OPEN_CLOSURES}({ hot: import.meta.hot, file: ${quoted(file)}, unswappable: ${JSON.stringify(unswappable)}, functions: ${JSON.stringify(functions)} });\n`
  ].join("\n");
}

/** The line every rewritten module ends with. */
export const COMMIT = `\n${CLOSURE}.commit();\n`;
