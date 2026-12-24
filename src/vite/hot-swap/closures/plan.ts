import type { Analysis } from "./analysis.ts";
import { childOf, identifierName, listOf, stringOf } from "./nodes.ts";
import { SiteNames } from "./naming.ts";
import { BindingKind, ContextKind, ScopeKind } from "./scope-types.ts";
import type { Binding, Context, Reference, Scope } from "./scope-types.ts";
import type { SyntaxNode } from "#src/vite/hot-swap/syntax.js";

const TO_STRING = "toString";

/** A function written inside a function (or a class member) that may be hoisted and swapped. */
export interface Site {
  node: SyntaxNode;
  context: Context;
  scope: Scope;
  id: string;
  isArrow: boolean;
  /** Why it stays as it is; undefined when it can be swapped. */
  reason: string | undefined;
  /** The variables of enclosing scopes it reads or writes. */
  free: Set<Binding>;
}

function isWithin({ inner, outer }: {
  inner: SyntaxNode;
  outer: SyntaxNode;
}) {
  return outer.start <= inner.start && inner.end <= outer.end;
}

function sizeOf(node: SyntaxNode) {
  return node.end - node.start;
}

/**
 * Which functions of a module can be swapped, and which variables must move
 * into scope objects so that a hoisted body can reach them.
 */
export class Plan {
  readonly sites: Site[] = [];
  readonly reified = new Set<Binding>();
  readonly scopes: Scope[];
  readonly names: SiteNames;
  private readonly analysis: Analysis;
  private readonly swappable: Site[];
  // The declarations of the functions whose own source the module reads, as code for an eval'd worker is made
  private readonly readAsSource: readonly SyntaxNode[];

  constructor(analysis: Analysis) {
    this.analysis = analysis;
    this.readAsSource = [...analysis.references, ...analysis.moduleReads]
      .filter(({ node }) => this.isSourceRead(node))
      .flatMap(({ binding }) => binding.declarations.map(declaration => declaration.node));
    this.names = new SiteNames(analysis);
    for (const [node, context] of analysis.contexts) {
      this.consider({
        node,
        context
      });
    }

    this.sites.sort((first, second) => first.node.start - second.node.start);
    for (const site of this.sites) {
      site.id = this.names.idOf(site.node);
    }

    this.swappable = this.sites.filter(site => site.reason === undefined).sort((first, second) => sizeOf(first.node) - sizeOf(second.node));
    for (const site of this.swappable) {
      for (const binding of site.free) {
        this.reified.add(binding);
      }
    }

    this.scopes = [...new Set([...this.reified].map(binding => binding.scope))].sort((first, second) => second.id - first.id);
  }

  /** Every reference to a variable of a scope other than the module's. */
  references() {
    return this.analysis.references;
  }

  /** The sites that are hoisted, the innermost first. */
  hoisted() {
    return this.swappable;
  }

  /** The innermost hoisted site that holds `node` (other than `node` itself when `isOuter`). */
  unitOf({ node, isOuter = false }: {
    node: SyntaxNode;
    isOuter?: boolean;
  }) {
    return this.swappable.find(site => isWithin({
      inner: node,
      outer: site.node
    }) && !(isOuter && site.node === node));
  }

  /** The reified variable a reference reads or writes, if it is reached through a scope object. */
  reifiedBinding(reference: Reference) {
    const binding = this.effective({
      binding: reference.binding,
      node: reference.node
    });
    if (!this.reified.has(binding)) {
      return undefined;
    }

    const { body } = binding.scope;
    const isOutsideBody = binding.scope.kind === ScopeKind.LOOP && (body === undefined || !isWithin({
      inner: reference.node,
      outer: body
    }));
    const ownContext = this.analysis.contexts.get(binding.scope.node);
    const isInOwnParameters = binding.kind === BindingKind.PARAM && reference.paramOwner === ownContext;
    return isOutsideBody || isInOwnParameters ? undefined : binding;
  }

  private consider({ node, context }: {
    node: SyntaxNode;
    context: Context;
  }) {
    const isFunction = context.kind === ContextKind.FUNCTION || context.kind === ContextKind.ARROW;
    const outer = context.parent;
    const isNested = outer !== null && outer.kind !== ContextKind.PROGRAM;
    const scope = this.analysis.scopeOf.get(node);
    if (!isFunction || !isNested || scope === undefined || this.isConstructor(node) || this.isInvokedAtOnce(node)) {
      return;
    }

    const site: Site = {
      node,
      context,
      scope,
      id: "",
      isArrow: context.kind === ContextKind.ARROW,
      reason: undefined,
      free: new Set()
    };
    site.reason = this.reasonFor(site);
    this.sites.push(site);
  }

  private isConstructor(node: SyntaxNode) {
    const parent = this.analysis.parents.get(node);
    return parent?.type === "MethodDefinition" && stringOf({
      node: parent,
      key: "kind"
    }) === "constructor";
  }

  private isInvokedAtOnce(node: SyntaxNode) {
    const parent = this.analysis.parents.get(node);
    return parent?.type === "CallExpression" && childOf({
      node: parent,
      key: "callee"
    }) === node;
  }

  private effective({ binding, node }: {
    binding: Binding;
    node: SyntaxNode;
  }) {
    const site = this.swappable.find(candidate => isWithin({
      inner: node,
      outer: candidate.node
    }));
    const isClassNameFromOutside = binding.kind === BindingKind.CLASS_NAME && binding.alias !== undefined && site !== undefined && !isWithin({
      inner: binding.scope.node,
      outer: site.node
    });
    return isClassNameFromOutside && binding.alias !== undefined ? binding.alias : binding;
  }

  // `run.toString()`
  private isSourceRead(node: SyntaxNode) {
    const access = this.analysis.parents.get(node);
    const call = access === undefined ? undefined : this.analysis.parents.get(access);
    const isMethodCall = access?.type === "MemberExpression" && call?.type === "CallExpression" && childOf({
      node: call,
      key: "callee"
    }) === access;
    return isMethodCall && childOf({
      node: access,
      key: "object"
    }) === node && identifierName(
      childOf({
      node: access,
      key: "property"
    })
    ) === TO_STRING;
  }

  private reasonFor(site: Site) {
    const { context } = site;
    const isInSource = this.readAsSource.some(outer => isWithin({
      inner: site.node,
      outer
    }));
    if (isInSource) {
      return "the source of the function around it is read";
    }

    if (context.paramOwner !== null) {
      return "in a parameter list";
    }

    const outerUse = [...context.outerUses][0];
    if (outerUse !== undefined) {
      return `an arrow that uses ${outerUse} of the function around it`;
    }

    if (context.usesSuper) {
      return "uses super";
    }

    for (const reference of this.analysis.references) {
      const isInside = isWithin({
        inner: reference.node,
        outer: site.node
      });
      if (!isInside) {
        continue;
      }

      const reason = this.captureOf({
        site,
        reference
      });
      if (reason !== undefined) {
        return reason;
      }
    }

    return undefined;
  }

  // Adds what a reference reaches outside `site` to its free variables; says why it cannot be reached.
  private captureOf({ site, reference }: {
    site: Site;
    reference: Reference;
  }) {
    const { binding } = reference;
    const isLocal = isWithin({
      inner: binding.scope.node,
      outer: site.node
    });
    if (isLocal) {
      return undefined;
    }

    const isInnerClassName = binding.kind === BindingKind.CLASS_NAME && binding.alias !== undefined;
    const target = isInnerClassName && binding.alias !== undefined ? binding.alias : binding;
    if (target.scope.kind === ScopeKind.PROGRAM) {
      return undefined;
    }

    const isName = target.kind === BindingKind.FUNCTION_NAME || target.kind === BindingKind.CLASS_NAME;
    if (isName) {
      return `reads the name of the ${target.kind === BindingKind.CLASS_NAME ? "class" : "function"} expression '${target.name}'`;
    }

    const { body } = target.scope;
    const isHeadRead = target.scope.kind === ScopeKind.LOOP && (body === undefined || !isWithin({
      inner: reference.node,
      outer: body
    }));
    if (isHeadRead) {
      return `reads the loop variable '${target.name}' outside the loop body`;
    }

    const owner = this.analysis.contexts.get(target.scope.node);
    const isPinned = target.kind === BindingKind.PARAM && owner?.hasParamClosure === true;
    if (isPinned) {
      return `reads the parameter '${target.name}', which a function in the parameter list also closes over`;
    }

    site.free.add(target);
    return undefined;
  }

  /** The parameters of a function that count towards its `length`. */
  static lengthOf(node: SyntaxNode) {
    const params = listOf({
      node,
      key: "params"
    });
    const rest = params.findIndex(param => param.type === "AssignmentPattern" || param.type === "RestElement");
    return rest < 0 ? params.length : rest;
  }
}
