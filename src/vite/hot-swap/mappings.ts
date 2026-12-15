const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VLQ_BASE = 32;
const NEWLINE = "\n";

function encodeVlq(value: number) {
  let remaining = value < 0 ? -value * 2 + 1 : value * 2;
  let encoded = "";
  do {
    let digit = remaining % VLQ_BASE;
    remaining = Math.floor(remaining / VLQ_BASE);

    if (remaining > 0) {
      digit += VLQ_BASE;
    }

    encoded += BASE64.charAt(digit);
  } while (remaining > 0);
  return encoded;
}

interface Mapping {
  readonly column: number;
  readonly line: number;
  readonly sourceColumn: number;
}

/** A place in the original text, counted from 0. */
export interface Location {
  line: number;
  column: number;
}

/**
 * Writes the `mappings` of a source map for one source, line by line, as the
 * output is laid out: text copied from the original maps character by
 * character, replaced text maps to where it began, and inserted text maps to
 * nothing.
 */
export class MappingWriter {
  private readonly rows: Mapping[][] = [[]];
  private column = 0;

  /** Moves past text that came from nowhere in the original. */
  skip(text: string) {
    const lines = text.split(NEWLINE);
    for (let i = 1; i < lines.length; i += 1) {
      this.startLine();
    }
    this.column += lines.at(-1)?.length ?? 0;
  }

  /** Maps each character of `text`, which the original holds from `from` on. */
  copy({ text, from }: {
    text: string;
    from: Location;
  }) {
    const position = { ...from };
    for (const character of text.split("")) {
      if (character === NEWLINE) {
        position.line += 1;
        position.column = 0;
        this.startLine();
        continue;
      }

      this.mapHere(position);
      position.column += 1;
      this.column += 1;
    }
  }

  /** Maps the start of `text`, and of each of its lines, to `from`. */
  replace({ text, from }: {
    text: string;
    from: Location;
  }) {
    if (text.length === 0) {
      return;
    }

    let lineStart = 0;
    let lineEnd = text.indexOf(NEWLINE);
    while (lineEnd >= 0 && text.length - 1 > lineEnd) {
      this.mapHere(from);
      this.startLine();
      lineStart = lineEnd + 1;
      lineEnd = text.indexOf(NEWLINE, lineStart);
    }
    this.mapHere(from);
    this.skip(text.slice(lineStart));
  }

  /** The `mappings` string: base 64 VLQ, `,` between segments, `;` between lines. */
  encode() {
    let sourceLine = 0;
    let sourceColumn = 0;
    return this.rows.map(row => {
      let column = 0;
      return row.map(mapping => {
        const encoded = encodeVlq(mapping.column - column)
          + encodeVlq(0)
          + encodeVlq(mapping.line - sourceLine)
          + encodeVlq(mapping.sourceColumn - sourceColumn);
        column = mapping.column;
        sourceLine = mapping.line;
        sourceColumn = mapping.sourceColumn;
        return encoded;
      }).join(",");
    }).join(";");
  }

  private mapHere(from: Location) {
    this.rows.at(-1)?.push({
      column: this.column,
      line: from.line,
      sourceColumn: from.column
    });
  }

  private startLine() {
    this.rows.push([]);
    this.column = 0;
  }
}
