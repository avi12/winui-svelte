import type { Access } from "./access.ts";
import type { Analysis } from "./analysis.ts";
import type { Plan } from "./plan.ts";
import type { EditBuffer } from "#src/vite/hot-swap/edit-buffer.js";

/** What every pass of the rewrite works from. */
export interface RewriteContext {
  code: string;
  output: EditBuffer;
  analysis: Analysis;
  plan: Plan;
  access: Access;
}

/** The module being rewritten, which each pass edits through its buffer. */
export class EditsBase {
  protected readonly code: string;
  protected readonly output: EditBuffer;
  protected readonly analysis: Analysis;
  protected readonly plan: Plan;
  protected readonly access: Access;

  constructor({ code, output, analysis, plan, access }: RewriteContext) {
    this.code = code;
    this.output = output;
    this.analysis = analysis;
    this.plan = plan;
    this.access = access;
  }
}
