import { splitCommas } from "#src/css/parse/math/values.js";

/** The kinds of token a track list is made of. */
export const TrackToken = {
  /** `[main-start side]` */
  NAMES: "names",
  /** `"header header"` */
  AREAS: "areas",
  /** `1fr`, `minmax(0px, 1fr)` */
  SIZE: "size"
} as const;

/** One of the kinds in `TrackToken`. */
export type TrackToken = (typeof TrackToken)[keyof typeof TrackToken];

/** One token of a track list, without its brackets or quotes. */
export interface Token {
  readonly kind: TrackToken;
  readonly text: string;
}

/** A track list: its sizes, and the names of each line (one line more than there are tracks). */
export interface TrackList {
  readonly sizes: readonly string[];
  readonly names: readonly (readonly string[])[];
}

// A bracketed list of names, a string, or a size with whatever is in its parentheses (one level inside another).
const TOKEN = /\[([^\]]*)\]|"([^"]*)"|'([^']*)'|((?:[^\s()["']|\((?:[^()]|\([^()]*\))*\))+)/gu;
const REPEAT = /^repeat\((.*)\)$/isu;
const COUNT = /^\d+$/u;
const NONE = "none";

function wordsOf(text: string) {
  return text.split(/\s+/u).filter(word => word !== "");
}

/** The tokens of a track list or a `grid-template`, in order. */
export function trackTokens(value: string) {
  return [...value.matchAll(TOKEN)].map(([, names, double, single, size]) => {
    const isNames = names !== undefined;
    if (isNames) {
      return {
        kind: TrackToken.NAMES,
        text: names
      } satisfies Token;
    }

    const areas = double ?? single;
    return areas === undefined ? {
      kind: TrackToken.SIZE,
      text: size ?? ""
    } satisfies Token : {
      kind: TrackToken.AREAS,
      text: areas
    } satisfies Token;
  });
}

// repeat(3, [a] 1fr): its tokens, that many times; a repeat() without a count stays, for the lowering to refuse.
function repeated(token: Token) {
  const [count = "", ...tracks] = splitCommas(REPEAT.exec(token.text)?.[1] ?? "");
  const isCounted = token.kind === TrackToken.SIZE && COUNT.test(count.trim());
  if (!isCounted) {
    return [token];
  }

  const inner = trackTokens(tracks.join(","));
  return Array.from({ length: Number(count) }, () => inner).flat();
}

/** A `grid-template-columns` or `-rows` with its repetitions written out and the line names apart from the sizes. */
export function parseTrackList(value: string) {
  const sizes: string[] = [];
  const names: string[][] = [[]];
  const isNone = value.trim().toLowerCase() === NONE;
  for (const token of isNone ? [] : trackTokens(value).flatMap(repeated)) {
    const isNames = token.kind === TrackToken.NAMES;
    if (isNames) {
      names.at(-1)?.push(...wordsOf(token.text));
    } else {
      sizes.push(token.text);
      names.push([]);
    }
  }

  return {
    sizes,
    names
  } satisfies TrackList;
}
