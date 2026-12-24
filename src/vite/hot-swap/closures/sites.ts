import { arrowForwarder, definition, functionForwarder, SELF } from "./emit.ts";
import { LentValues } from "./lent-values.ts";
import { childOf, findToken, identifierName, isFlagged } from "./nodes.ts";
import { EditsBase } from "./edits-base.ts";
import { Plan } from "./plan.ts";
import type { Site } from "./plan.ts";
import { ContextKind } from "./scope-types.ts";
import type { Fragment } from "#src/vite/hot-swap/edit-buffer.js";

const THIS = "this";
const OPEN_PARENTHESIS = "(";
const SHAPE_SEPARATOR = ",";

/** What a hoisted body is made of: text around the source it moved. */
type Piece = string | Fragment;

/**
 * Hoists the functions that can be swapped: the body moves to a `define` call
 * at the top of the module, and the function stays where it was as a
 * forwarder to the newest body for its site.
 */
export class SiteEdits extends EditsBase {
  /** Hoists every site, innermost first, and returns what goes at the top of the module. */
  run(shapes: ReadonlyMap<Site | undefined, ReadonlySet<string>>) {
    const pieces: Piece[] = [];
    const lent = new LentValues({
      code: this.code,
      output: this.output,
      analysis: this.analysis,
      plan: this.plan,
      access: this.access
    });
    for (const site of this.plan.hoisted()) {
      pieces.push(...lent.pieces(site));
      const shape = [...shapes.get(site) ?? []].sort().join(SHAPE_SEPARATOR);
      pieces.push(
        ...this.hoist({
        site,
        shape
      })
      );
    }

    pieces.push(...lent.pieces(undefined));
    return pieces;
  }

  private hoist({ site, shape }: {
    site: Site;
    shape: string;
  }) {
    const { node } = site;
    const call = {
      site: site.id,
      shape,
      scope: this.access.nearest({
        from: site.scope.parent,
        at: node,
        isOuter: true
      })
    };
    const length = Plan.lengthOf(node);
    if (site.isArrow) {
      const text = arrowForwarder({
        call,
        self: this.selfOf(site),
        name: this.plan.names.nameOf(node),
        length
      });
      return this.move({
        site,
        shape,
        start: node.start,
        header: "",
        replacement: text
      });
    }

    const start = this.openParenthesis(site);
    const isGenerator = isFlagged({
      node,
      key: "generator"
    });
    const isAsync = isFlagged({
      node,
      key: "async"
    });
    const name = identifierName(
      childOf({
        node,
        key: "id"
      })
    );
    const isDeclaration = node.type === "FunctionDeclaration" && name !== undefined && !isGenerator;
    return this.move({
      site,
      shape,
      start,
      header: `${isAsync ? "async " : ""}function${isGenerator ? "*" : ""} ${name ?? ""}`,
      replacement: functionForwarder({
        call,
        length,
        isGenerator
      }),
      ...isDeclaration && {
        declaration: {
          name,
          length
        }
      }
    });
  }

  private move({ site, shape, start, header, replacement, declaration }: {
    site: Site;
    shape: string;
    start: number;
    header: string;
    replacement: string;
    declaration?: {
      readonly name: string;
      readonly length: number;
    };
  }) {
    const end = site.node.end;
    const fragment = this.output.extract({
      start,
      end
    });
    this.output.overwrite({
      start,
      end,
      text: replacement
    });
    const { before, after } = definition({
      site: site.id,
      shape,
      header,
      isArrow: site.isArrow,
      declaration
    });
    return [before, fragment, after];
  }

  // The `this` an arrow takes from the function it was made in, as written where the arrow is made.
  private selfOf(site: Site) {
    if (site.context.thisNodes.length === 0) {
      return "undefined";
    }

    for (let context = site.context.parent; context !== null && context.kind === ContextKind.ARROW; context = context.parent) {
      const outer = this.plan.hoisted().find(candidate => candidate.context === context);
      if (outer !== undefined) {
        return SELF;
      }
    }

    return THIS;
  }

  private openParenthesis({ node }: Site) {
    const parent = this.analysis.parents.get(node);
    const key = parent === undefined ? undefined : childOf({
      node: parent,
      key: "key"
    });
    const isMember = parent?.type === "MethodDefinition" || parent?.type === "Property";
    const id = childOf({
      node,
      key: "id"
    });
    const from = Math.max(node.start, isMember ? key?.end ?? 0 : id?.end ?? 0);
    return findToken({
      code: this.code,
      from,
      token: OPEN_PARENTHESIS
    });
  }
}
