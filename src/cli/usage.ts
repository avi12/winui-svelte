/** The verbs of the `winui` command. */
export const Verb = {
  INIT: "init",
  DEV: "dev",
  BUILD: "build",
  ZIP: "zip",
  SUBMIT: "submit",
  CHECK: "check",
  PART: "part"
} as const;
/** One of `Verb`. */
export type Verb = (typeof Verb)[keyof typeof Verb];

/** `winui dev --attach`: no app is started; the one the OS starts loads its threads from this run. */
export const ATTACH_FLAG = "--attach";

/** `winui init --template <name>`: the template to copy. */
export const TEMPLATE_FLAG = "--template";

const HELP_VERB = "help";
const HELP_FLAGS: ReadonlySet<string> = new Set(["-h", "--help"]);
// What follows it is the app's own, whatever it looks like
const APP_ARGUMENTS_MARK = "--";
const COLUMN_GAP = 2;

/** What a verb takes and does, as the help shows it. */
interface VerbUsage {
  readonly synopsis: string;
  readonly summary: string;
  readonly flags?: Readonly<Record<string, string>>;
}

const VERB_USAGE: Readonly<Record<Verb, VerbUsage>> = {
  [Verb.INIT]: {
    synopsis: `[${TEMPLATE_FLAG} <name>]`,
    summary: "copies a template into this folder",
    flags: {
      [`${TEMPLATE_FLAG} <name>`]: "which template (minimal by default)"
    }
  },
  [Verb.DEV]: {
    synopsis: `[${ATTACH_FLAG}] [arguments for the app] [-- arguments for the app]`,
    summary: "runs the background entrypoint and swaps saved files in place",
    flags: {
      [ATTACH_FLAG]: "starts no app; the installed one loads its threads from this run",
      [APP_ARGUMENTS_MARK]: "hands everything after it to the app untouched (winui dev -- -h)"
    }
  },
  [Verb.BUILD]: {
    synopsis: "",
    summary: "builds the app"
  },
  [Verb.ZIP]: {
    synopsis: "",
    summary: "packs the built app into an .msix"
  },
  [Verb.SUBMIT]: {
    synopsis: "",
    summary: "a release step, refused when asked for by itself"
  },
  [Verb.CHECK]: {
    synopsis: "",
    summary: "loads winui.config.ts and lists the entrypoints"
  },
  [Verb.PART]: {
    synopsis: "[name]",
    summary: "lists the parts of the running dev, or runs the pending part with that name"
  }
};

function table(rows: readonly (readonly [string, string])[]) {
  const width = Math.max(...rows.map(([name]) => name.length)) + COLUMN_GAP;
  return rows.map(([name, text]) => `  ${name.padEnd(width)}${text}`).join("\n");
}

/**
 * The verb a word names.
 *
 * @param word - A word of the command line.
 * @returns The verb, or `undefined` when there is none by that name.
 */
export function verbOf(word: string | undefined) {
  return Object.values(Verb).find(verb => verb === word);
}

/**
 * Separates the words `winui` reads from those after a `--`, which are the
 * app's own.
 *
 * @param words - The words of a command line.
 * @returns The words before the mark, and those after it.
 */
export function splitAppArguments(words: readonly string[]) {
  const iMark = words.indexOf(APP_ARGUMENTS_MARK);
  const hasMark = iMark !== -1;
  return {
    own: hasMark ? words.slice(0, iMark) : words,
    forwarded: hasMark ? words.slice(iMark + 1) : []
  };
}

/**
 * How to call `winui`, or one of its verbs.
 *
 * @param verb - The verb to explain; without one, the whole command.
 * @returns The text, without a line break at its end.
 */
export function usageOf(verb?: Verb) {
  if (verb === undefined) {
    const verbs = Object.values(Verb);
    return `usage: winui <${verbs.join("|")}>\n\n${table(verbs.map(name => [name, VERB_USAGE[name].summary]))}\n\nwinui <verb> -h explains one verb`;
  }

  const { synopsis, summary, flags = {} } = VERB_USAGE[verb];
  const rows = Object.entries(flags);
  const flagTable = rows.length === 0 ? "" : `\n\n${table(rows)}`;
  return `${`usage: winui ${verb} ${synopsis}`.trimEnd()}\n\n${summary}${flagTable}`;
}

/**
 * The help a command line asks for: `winui -h`, `winui help [verb]` or
 * `winui <verb> -h`. A `-h` after a `--` is the app's.
 *
 * @param words - The words after `winui`.
 * @returns The text to print, or `undefined` when no help was asked for.
 */
export function askedUsage(words: readonly string[]) {
  const { own } = splitAppArguments(words);
  const [first, second] = own;
  if (first === HELP_VERB) {
    return usageOf(verbOf(second));
  }

  const isHelpAsked = own.some(word => HELP_FLAGS.has(word));
  return isHelpAsked ? usageOf(verbOf(first)) : undefined;
}
