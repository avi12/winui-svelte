/**
 * dynwinrt keeps the first definition of an interface for the whole process:
 * registering the same id again with other methods changes nothing, and a
 * method added at the end is the only thing a later registration can add. So a
 * rebuilt binding can take its place in a running window only while every
 * interface it registers still starts with the methods the loaded one did.
 */
const CHAIN_START = /registerInterface\(\s*"([^"]+)"\s*,\s*(\w+)\s*\)/gu;
const GUID_CONSTANT = /^const (\w+) = WinGuid\.parse\('([^']+)'\)/gmu;
const METHOD_LINE = /^\s*\.addMethod\(/u;
const METHOD_NAME = /\.addMethod\(\s*"([^"]+)"/u;
const NO_NAME = "?";
const TRAILING_SEMICOLON = /;$/u;

/** An interface a binding registers: its name and the methods it adds, one line each, in order. */
interface RegisteredInterface {
  readonly name: string;
  readonly methods: readonly string[];
}

/** A registered interface whose loaded methods the rebuilt binding no longer starts with. */
export interface SignatureConflict {
  readonly name: string;
  readonly id: string;
  /** The method of the first slot that differs. */
  readonly method: string;
  readonly slot: number;
}

/** The interfaces a generated binding registers with dynwinrt, by interface id. */
export function registeredInterfaces(source: string) {
  const ids = new Map([...source.matchAll(GUID_CONSTANT)].map(([, constant = "", guid = ""]) => [constant, guid]));
  const found = new Map<string, RegisteredInterface>();
  for (const match of source.matchAll(CHAIN_START)) {
    const [whole = "", name = "", constant = ""] = match;
    const lines = source.slice(match.index + whole.length).split("\n").slice(1);
    const end = lines.findIndex(line => !METHOD_LINE.test(line));
    const methods = (end === -1 ? lines : lines.slice(0, end)).map(line => line.trim().replace(TRAILING_SEMICOLON, ""));
    found.set(ids.get(constant) ?? constant, {
      name,
      methods
    });
  }

  return found;
}

/** The interfaces of `before` that `after` changes other than by adding methods at the end. */
export function signatureConflicts({ before, after }: {
  readonly before: ReadonlyMap<string, RegisteredInterface>;
  readonly after: ReadonlyMap<string, RegisteredInterface>;
}) {
  const conflicts: SignatureConflict[] = [];
  for (const [id, loaded] of before) {
    const rebuilt = after.get(id);
    if (rebuilt === undefined) {
      continue;
    }

    const slot = loaded.methods.findIndex((method, iMethod) => rebuilt.methods[iMethod] !== method);
    if (slot !== -1) {
      conflicts.push({
        name: loaded.name,
        id,
        method: METHOD_NAME.exec(loaded.methods[slot] ?? "")?.[1] ?? NO_NAME,
        slot
      });
    }
  }

  return conflicts;
}

/** Why a set of bindings stays as it is: the first conflict, and how many more there are. */
export function describeConflicts({ file, conflicts }: {
  readonly file: string;
  readonly conflicts: readonly SignatureConflict[];
}) {
  const [first] = conflicts;
  if (first === undefined) {
    return "";
  }

  const more = conflicts.length > 1 ? ` (and ${conflicts.length - 1} more)` : "";
  return `${file} changes method ${first.slot} (${first.method}) of ${first.name}${more}, which dynwinrt registered with other methods: it keeps the first definition for the whole process, so the window keeps the bindings it has until the app is restarted`;
}
