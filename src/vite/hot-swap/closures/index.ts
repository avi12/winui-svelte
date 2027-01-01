import { Access } from "./access.ts";
import { analyse } from "./analysis.ts";
import { COMMIT, member, preamble, SELF } from "./emit.ts";
import { functionVariables } from "./function-variables.ts";
import { Plan } from "./plan.ts";
import type { Site } from "./plan.ts";
import { ScopeEdits } from "./scope-edits.ts";
import { SiteEdits } from "./sites.ts";
import { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";
import type { ESTree } from "vite";

/** A module's JavaScript with the functions inside its functions made swappable. */
export interface ClosureSource {
  code: string;
  program: ESTree.Program;
  id: string;
  runtimeImport: string;
}

function rewriteReferences({ plan, access, output }: {
  plan: Plan;
  access: Access;
  output: EditBuffer;
}) {
  const shapes = new Map<Site | undefined, Set<string>>();
  for (const reference of plan.references()) {
    const binding = plan.reifiedBinding(reference);
    if (binding === undefined) {
      continue;
    }

    const reach = access.reach({
      target: binding.scope,
      from: reference.scope,
      at: reference.node
    });
    output.overwrite({
      start: reference.node.start,
      end: reference.node.end,
      text: member({
        reach: reach.expression,
        name: binding.name,
        isCallee: reference.isCallee,
        isShorthand: reference.isShorthand
      })
    });

    if (reach.hops === undefined) {
      continue;
    }

    const unit = plan.unitOf({ node: reference.node });
    const seen = shapes.get(unit) ?? new Set<string>();
    seen.add(`${reach.hops}:${binding.name}`);
    shapes.set(unit, seen);
  }

  return shapes;
}

// An arrow's `this` is its function's: a hoisted arrow takes it as a parameter.
function rewriteThis({ plan, output }: {
  plan: Plan;
  output: EditBuffer;
}) {
  const claimed = new Set<object>();
  for (const site of plan.hoisted().filter(candidate => candidate.isArrow)) {
    for (const node of site.context.thisNodes.filter(candidate => !claimed.has(candidate))) {
      claimed.add(node);
      output.overwrite({
        start: node.start,
        end: node.end,
        text: SELF
      });
    }
  }
}

/**
 * The module with the functions inside its functions hoisted, so that a swap
 * can give the closures it made new code; null when it has none.
 */
export function rewriteClosures(source: ClosureSource) {
  const analysis = analyse(source.program);
  if (analysis.hasDynamicScope) {
    return null;
  }

  const plan = new Plan(analysis);
  if (plan.sites.length === 0) {
    return null;
  }

  const output = new EditBuffer(source.code);
  const access = new Access({
    analysis,
    plan
  });
  const shapes = rewriteReferences({
    plan,
    access,
    output
  });
  rewriteThis({
    plan,
    output
  });
  new ScopeEdits({
    code: source.code,
    output,
    analysis,
    plan,
    access
  }).run();
  const pieces = new SiteEdits({
    code: source.code,
    output,
    analysis,
    plan,
    access
  }).run(shapes);
  for (const piece of pieces.reverse()) {
    output.prepend(piece);
  }

  output.prepend(
    preamble({
    runtimeImport: source.runtimeImport,
    file: source.id,
    unswappable: plan.sites.flatMap(site => site.reason === undefined ? [] : [[site.id, site.reason] as const]),
    functions: functionVariables(plan)
  })
  );
  output.append(COMMIT);
  return output.result(source.id);
}
