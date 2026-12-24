import { type Severity, SEVERITY_ERROR, SEVERITY_WARNING } from "#src/css/translate/types.js";

/** What WinUI makes of one kind of CSS grid track that is not `auto`, a length or `fr`. */
export interface GridTrackVerdict {
  /** A global pattern that finds the track in a `grid-template-*` value. */
  pattern: RegExp;
  severity: Severity;
  /** The track as the author wrote it, named in the message. */
  what(match: RegExpExecArray): string;
  /** Why, in a few words: the message reads `<what> <reason>: <advice>`. */
  reason: string;
  /** What to write instead. */
  advice: string;
  /** Whether the build resolves the track where it can see the grid's children: a problem only where it could not. */
  isResolvable?: true;
}

/**
 * THE grid track table: the CSS tracks that have no (or only a partial) WinUI
 * equivalent. A WinUI track is Auto, a pixel size or a star size, and they
 * mix freely, so `auto`, `px` and `fr` are not here: they map one to one.
 * `repeat(N, ...)` is expanded at build time and is not here either.
 */
export const GRID_TRACK_VERDICTS: readonly GridTrackVerdict[] = [
  {
    pattern: /repeat\(\s*auto-(?:fill|fit)\b/giu,
    severity: SEVERITY_ERROR,
    what: match => `${match[0].replace(/\s+/gu, "")}, ...)`,
    reason: "has no WinUI equivalent here",
    advice: "it counts the tracks that fit across a flow, so it goes in grid-template-columns (or -rows with grid-auto-flow: column) with a size in px, as repeat(auto-fill, minmax(120px, 1fr))",
    isResolvable: true
  },
  {
    pattern: /(?<![\w-])subgrid(?![\w-])/giu,
    severity: SEVERITY_ERROR,
    what: () => "subgrid",
    reason: "has no WinUI equivalent",
    advice: "give the nested grid its own grid-template-columns and grid-template-rows"
  },
  {
    pattern: /(?<![\w-])masonry(?![\w-])/giu,
    severity: SEVERITY_ERROR,
    what: () => "masonry",
    reason: "has no WinUI equivalent",
    advice: "use explicit tracks, or an {#each} over several stack-panels"
  },
  {
    pattern: /\[[^\]]*\]/gu,
    severity: SEVERITY_ERROR,
    what: match => `the named line ${match[0]}`,
    reason: "has no WinUI equivalent here",
    advice: "the component build turns names into numbers in a top-level rule of a <grid> written in the same component; elsewhere place children with grid-column and grid-row numbers",
    isResolvable: true
  },
  {
    pattern: /(?<![\w.-])-?\d*\.?\d+%/gu,
    severity: SEVERITY_ERROR,
    what: match => `the % track ${match[0]}`,
    reason: "has no WinUI equivalent",
    advice: "use fr tracks (a quarter of the width is one of four 1fr columns), or px"
  },
  {
    pattern: /(?<![\w-])(?:min-content|max-content)(?![\w-])/giu,
    severity: SEVERITY_WARNING,
    what: match => match[0],
    reason: "is only approximated by an Auto track",
    advice: "an Auto track sizes to its content; write auto to say so"
  }
];

/** The properties whose values are read for the tracks above. */
export const GRID_TRACK_PROPERTIES: ReadonlySet<string> = new Set(["grid-template-columns", "grid-template-rows"]);

/**
 * The message for a track WinUI cannot say, such as `repeat(auto-fill, ...) has
 * no WinUI equivalent: ...`; null when the track is fine or only approximated.
 */
export function gridTrackProblem(track: string) {
  for (const verdict of GRID_TRACK_VERDICTS) {
    const match = new RegExp(verdict.pattern.source, "iu").exec(track);
    const isProblem = match !== null && verdict.severity === SEVERITY_ERROR;
    if (isProblem) {
      return `${verdict.what(match)} ${verdict.reason}: ${verdict.advice}`;
    }
  }

  return null;
}
