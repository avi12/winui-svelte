/** The variables one evaluation of a module declares directly in a function. */
export interface FunctionVariables {
  /** The path of the function, which the sites inside it begin with. */
  readonly owner: string;
  readonly names: readonly string[];
  /** Those a closure reads that may hold what only the run that made them has. */
  readonly held: readonly string[];
}

interface KnownVariables extends FunctionVariables {
  /** The variables each one took the place of: those that went in the save that added it, and those they had replaced. */
  readonly replaced: ReadonlyMap<string, readonly string[]>;
}

/** What is known of a module's functions, by their paths. */
export type VariableHistory = Map<string, KnownVariables>;

/** Notes the variables of an evaluation that took effect, against those of the one before it. */
export function noteVariables({ history, functions }: {
  history: VariableHistory;
  functions: readonly FunctionVariables[];
}) {
  for (const variables of functions) {
    const before = history.get(variables.owner);
    const gone = (before?.names ?? []).filter(name => !variables.names.includes(name));
    const replaced = gone.flatMap(name => [...before?.held.includes(name) === true ? [name] : [], ...before?.replaced.get(name) ?? []]);
    const added = variables.names.filter(name => before?.names.includes(name) === false);
    history.set(variables.owner, {
      ...variables,
      replaced: new Map([
        ...[...before?.replaced ?? []].filter(([name]) => variables.names.includes(name)),
        ...added.map(name => [name, [...new Set(replaced)]] as const)
      ])
    });
  }
}

/** The variable a scope holds that `name` took the place of: made there anew, `name` would begin without its value. */
export function replacedIn({ history, owner, name, scope }: {
  history: VariableHistory | undefined;
  owner: string;
  name: string;
  scope: object;
}) {
  return history?.get(owner)?.replaced.get(name)?.find(candidate => candidate in scope);
}
