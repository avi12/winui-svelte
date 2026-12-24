import type { ESTree } from "vite";

/** A module's JavaScript, and what it parsed to. */
export interface ModuleSource {
  readonly code: string;
  readonly program: ESTree.Program;
  /** The module's id, for the source map. */
  readonly id: string;
}

/** The kinds of a declaration whose value is disposed when its scope ends. */
export const UsingKind = {
  SYNC: "using",
  ASYNC: "await using"
} as const;

/** Whether a declaration of this kind disposes its value. */
export function isUsingKind(kind: unknown) {
  return Object.values(UsingKind).some(candidate => candidate === kind);
}
