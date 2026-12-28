import type { z } from "zod";

/**
 * Checks `input` against `schema`; throws an `Error` naming every issue, as Chrome does for a bad argument.
 * With `isPathShown`, each issue is prefixed with the path of the member it is about.
 */
export function parseOrThrow<T>({ schema, input, isPathShown = false }: {
  readonly schema: z.ZodType<T>;
  readonly input: unknown;
  readonly isPathShown?: boolean;
}) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error(result.error.issues.map(issue => (isPathShown ? `${issue.path.join(".")}: ${issue.message}` : issue.message)).join("; "));
  }

  return result.data;
}
