import { OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import type { Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { LowerOptions, Reader } from "#src/css/parse/syntax/reader.js";
import { parseLength, parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";

const GRID_LINES = new Map<string, [string, string]>([
  ["grid-column", ["Grid.Column", "Grid.ColumnSpan"]],
  ["grid-row", ["Grid.Row", "Grid.RowSpan"]]
]);

/** A list of CSS tracks as WinUI's lengths; null when one of them is none, which the reader reports. */
export function trackLengths({ text, reader, explain }: {
  text: string;
  reader: Reader;
  explain: LowerOptions["explainGridTrack"];
}) {
  const lengths = splitWords(text).flatMap(repeated).flatMap(track => gridLength({
    track,
    reader,
    explain
  }) ?? []);
  return reader.hasFailed ? null : lengths;
}

/** `grid-template-columns` or `-rows`: the tracks as the renderer's `columns="Auto,*,2*,120"` spells them. */
export function gridTemplate({ target, member }: {
  target: "columns" | "rows";
  member: string;
}) {
  return {
    members: [member],
    lower(input) {
      const reader = input.reading(member);
      const isNone = reader.declaration.value.toLowerCase() === "none";
      const lengths = trackLengths({
        text: isNone ? "" : reader.declaration.value,
        reader,
        explain: input.options.explainGridTrack
      });
      return lengths === null ? [] : [{
        kind: OUTPUT_WRITE,
        target,
        value: lengths.join(",")
      }];
    }
  } satisfies PropertyGroup;
}

function repeated(track: string) {
  const match = /^repeat\(\s*(\d+)\s*,(.*)\)$/isu.exec(track);
  const isMatchMissing = match === null;
  if (isMatchMissing) {
    return [track];
  }

  const count = Number(match[1]);
  return Array.from({ length: count }, () => splitWords(match[2] ?? "")).flat();
}

const AUTO_TRACKS = new Set(["auto", "min-content", "max-content"]);
const MINMAX = /^minmax\((.*)\)$/isu;
const FIT_CONTENT = /^fit-content\((.*)\)$/isu;
const TRACK_HINT = "auto, px, fr, minmax() or fit-content()";

// A length of one bound: px, or null for the content-sized keywords.
function trackBound({ bound, reader }: {
  bound: string;
  reader: Reader;
}) {
  const lower = bound.trim().toLowerCase();
  const isAuto = AUTO_TRACKS.has(lower);
  if (isAuto) {
    return null;
  }

  const pixels = parseLength(bound.trim());
  return pixels ?? reader.expectedToken({
    what: TRACK_HINT,
    token: bound
  });
}

function sizeAndBounds({ length, min, max }: {
  length: string;
  min: number | null;
  max: number | null;
}) {
  const hasBounds = min !== null || max !== null;
  return hasBounds ? `${length}:${min ?? ""}:${max ?? ""}` : length;
}

// minmax(min, max): a fr maximum is a star track with a minimum; a px or
// content maximum is an Auto track kept between the two bounds.
function minMaxTrack({ args, reader }: {
  args: string;
  reader: Reader;
}) {
  const [minText = "", maxText = "", ...rest] = splitCommas(args);
  const isPair = maxText !== "" && rest.length === 0;
  if (!isPair) {
    return reader.expected("minmax(min, max)");
  }

  const min = trackBound({
    bound: minText,
    reader
  });
  const fraction = /^(\d*\.?\d+)fr$/iu.exec(maxText.trim());
  const hasFraction = fraction !== null;
  if (hasFraction) {
    return sizeAndBounds({
      length: Number(fraction[1]) === 1 ? "*" : `${fraction[1]}*`,
      min,
      max: null
    });
  }

  const max = trackBound({
    bound: maxText,
    reader
  });
  return sizeAndBounds({
    length: "Auto",
    min,
    max
  });
}

function gridLength({ track, reader, explain }: {
  track: string;
  reader: Reader;
  explain: LowerOptions["explainGridTrack"];
}) {
  const lower = track.toLowerCase();
  const isAuto = AUTO_TRACKS.has(lower);
  if (isAuto) {
    return "Auto";
  }

  const fraction = /^(\d*\.?\d+)fr$/u.exec(lower);
  const hasFraction = fraction !== null;
  if (hasFraction) {
    return Number(fraction[1]) === 1 ? "*" : `${fraction[1]}*`;
  }

  const minmax = MINMAX.exec(track)?.[1];
  const hasMinmax = minmax !== undefined;
  if (hasMinmax) {
    return minMaxTrack({
      args: minmax,
      reader
    });
  }

  const fit = FIT_CONTENT.exec(track)?.[1];
  const hasFit = fit !== undefined;
  if (hasFit) {
    return sizeAndBounds({
      length: "Auto",
      min: null,
      max: trackBound({
        bound: fit,
        reader
      })
    });
  }

  const pixels = parseLength(track);
  const hasPixels = pixels !== null;
  if (hasPixels) {
    return String(pixels);
  }

  const problem = explain?.(track) ?? null;
  const hasProblem = problem !== null;
  if (hasProblem) {
    return reader.error(`${reader.declaration.property}: ${problem}`);
  }

  const isRepeating = lower.startsWith("repeat(");
  const hint = isRepeating ? "repeat() needs a count (repeat(3, 1fr)); auto-fill and auto-fit have no WinUI meaning (a grid has a fixed set of tracks)" : TRACK_HINT;
  return reader.expectedToken({
    what: hint,
    token: track
  });
}

/** `grid-column-start` and `-end` (or the row pair): a grid placement and span. */
export function gridPlacement(axis: "grid-column" | "grid-row") {
  const [position = "", span = ""] = GRID_LINES.get(axis) ?? [];
  const startMember = `${axis}-start`;
  const endMember = `${axis}-end`;
  return {
    members: [startMember, endMember],
    lower(input) {
      const outputs: Output[] = [];
      const start = parseLine(input.readers.get(startMember));
      const end = parseLine(input.readers.get(endMember));
      const hasSpan = start?.span !== undefined;
      if (hasSpan) {
        outputs.push(
          setter({
            property: span,
            value: String(start.span)
          })
        );
      } else if (start?.line !== undefined) {
        outputs.push(
          setter({
            property: position,
            value: String(start.line - 1)
          })
        );
      }

      const hasSpan2 = end?.span !== undefined;
      if (hasSpan2) {
        outputs.push(
          setter({
            property: span,
            value: String(end.span)
          })
        );
      } else {
        const endLine = end?.line;
        const startLine = start?.line;
        const hasBothLines = endLine !== undefined && startLine !== undefined;
        if (hasBothLines) {
          outputs.push(
            setter({
              property: span,
              value: String(endLine - startLine)
            })
          );
        }
      }

      return outputs;
    }
  } satisfies PropertyGroup;
}

function parseLine(reader: Reader | undefined) {
  const isReaderMissing = reader === undefined;
  if (isReaderMissing) {
    return undefined;
  }

  const value = reader.declaration.value.trim().toLowerCase();
  const isAuto = value === "auto";
  if (isAuto) {
    return {};
  }

  const spanMatch = /^span\s+(\d+)$/u.exec(value);
  const hasSpanMatch = spanMatch !== null;
  if (hasSpanMatch) {
    return { span: Number(spanMatch[1]) };
  }

  const line = parseNumber(value);
  const isLine = line !== null && Number.isInteger(line) && line >= 1;
  if (isLine) {
    return { line };
  }

  reader.expected("a positive line number, `span n` or auto");
  return undefined;
}
