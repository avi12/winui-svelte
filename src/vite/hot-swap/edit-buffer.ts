import { MappingWriter } from "./mappings.ts";
import type { Location } from "./mappings.ts";

const SOURCE_MAP_VERSION = 3;

const SegmentKind = {
  COPY: "copy",
  INSERT: "insert",
  REPLACE: "replace"
} as const;

/** A run of the output: text copied from the original, text inserted, or text that replaces a range of it. */
export type Segment =
  | {
     kind: typeof SegmentKind.COPY;
     start: number;
     end: number 
  }
  | {
     kind: typeof SegmentKind.INSERT;
     text: string 
  }
  | {
     kind: typeof SegmentKind.REPLACE;
     start: number;
     text: string 
  };

interface Edit {
  start: number;
  end: number;
  text: string;
  order: number;
}

interface Insertion {
  position: number;
  text: string;
  order: number;
  isPersistent: boolean;
  owner: number | undefined;
}

/**
 * A piece of the original text taken out of the buffer, with the edits made
 * inside it, to be placed elsewhere with `prepend` or `append`; its source map
 * keeps pointing at where the text came from.
 */
export class Fragment {
  readonly segments: readonly Segment[];

  constructor(segments: readonly Segment[]) {
    this.segments = segments;
  }
}

type Piece = string | Fragment;

interface Region {
  edits: readonly Edit[];
  insertions: readonly Insertion[];
  from: number;
  to: number;
}

/**
 * Edits a string by positions in the original, and writes the source map of
 * the result. Every position is an offset into the original text, whatever
 * was edited before.
 *
 * An insertion at a position goes before the text that starts there, after
 * the text that ends there, and in the order it was made. Replacing a range
 * drops what was inserted inside it, or at its end, earlier, and replaces
 * the edits it covers.
 */
export class EditBuffer {
  private readonly original: string;
  private edits: Edit[] = [];
  private insertions: Insertion[] = [];
  private readonly head: Piece[] = [];
  private readonly tail: Piece[] = [];
  private order = 0;

  constructor(original: string) {
    this.original = original;
  }

  /** Replaces the original text from `start` to `end`. */
  overwrite({ start, end, text }: {
    start: number;
    end: number;
    text: string;
  }) {
    const isEmptyRange = start >= end;
    const isOutside = start < 0 || end > this.original.length;
    function isCovered(edit: Edit) {
      return start <= edit.start && edit.end <= end;
    }

    const isCutAcross = this.edits.some(edit => start < edit.end && edit.start < end && !isCovered(edit));
    if (isEmptyRange || isOutside || isCutAcross) {
      throw new RangeError(`Cannot replace ${start} to ${end} of ${this.original.length}`);
    }

    this.edits.splice(0, this.edits.length, ...this.edits.filter(edit => !isCovered(edit)));
    this.edits.push({
      start,
      end,
      text,
      order: this.nextOrder()
    });
  }

  /** Deletes the original text from `start` to `end`. */
  remove({ start, end }: {
    start: number;
    end: number;
  }) {
    this.overwrite({
      start,
      end,
      text: ""
    });
  }

  /**
   * Inserts `text` at `position`, after anything inserted there before.
   *
   * An insertion that `isPersistent` survives a later replacement of a range
   * that ends at `position`. One with an `owner` (the start of the node that
   * made it) moves with the node when that is `extract`ed, even at its end.
   */
  appendLeft({ position, text, isPersistent = false, owner }: {
    position: number;
    text: string;
    isPersistent?: boolean;
    owner?: number | undefined;
  }) {
    const isOutside = position < 0 || position > this.original.length;
    const isInsideEdit = this.edits.some(edit => edit.start < position && position < edit.end);
    if (isOutside || isInsideEdit) {
      throw new RangeError(`Cannot insert at ${position} of ${this.original.length}`);
    }

    this.insertions.push({
      position,
      text,
      order: this.nextOrder(),
      isPersistent,
      owner
    });
  }

  /** Puts `piece` before everything. */
  prepend(piece: Piece) {
    this.head.unshift(piece);
  }

  /** Puts `piece` after everything. */
  append(piece: Piece) {
    this.tail.push(piece);
  }

  /**
   * Takes the original text from `start` to `end` out of the buffer, with the
   * edits and insertions made inside it, and leaves it to be replaced.
   */
  extract(range: {
    start: number;
    end: number;
  }) {
    const region = this.regionOf(range);
    this.edits = this.edits.filter(edit => !region.edits.includes(edit));
    this.insertions = this.insertions.filter(insertion => !region.insertions.includes(insertion));
    return new Fragment(this.layout(region));
  }

  /** `extract` that leaves the range where it is, for the same text in a second place. */
  // fallow-ignore-next-line unused-class-member
  copy(range: {
    start: number;
    end: number;
  }) {
    return new Fragment(this.layout(this.regionOf(range)));
  }

  private regionOf({ start, end }: {
    start: number;
    end: number;
  }) {
    function isInside(edit: Edit) {
      return start <= edit.start && edit.end <= end;
    }

    const isCut = this.edits.some(edit => edit.start < end && start < edit.end && !isInside(edit));
    if (isCut) {
      throw new RangeError(`Cannot extract ${start} to ${end}`);
    }

    function isMoved(insertion: Insertion) {
      const isWithin = start < insertion.position && insertion.position < end;
      const isOwned = insertion.owner !== undefined && start <= insertion.owner && insertion.owner < end;
      return isWithin || (insertion.position === end && isOwned);
    }

    const region: Region = {
      edits: this.edits.filter(isInside),
      insertions: this.insertions.filter(isMoved),
      from: start,
      to: end
    };
    return region;
  }

  /** The edited text, with a source map of one source named `id`. */
  result(id: string) {
    const body = new Fragment(this.layout({
      edits: this.edits,
      insertions: this.insertions,
      from: 0,
      to: this.original.length
    }));
    const writer = new MappingWriter();
    const locator = this.locator();
    const code = [...this.head, body, ...this.tail].map(piece => this.write({
      piece,
      writer,
      locator
    })).join("");
    return {
      code,
      map: {
        version: SOURCE_MAP_VERSION,
        sources: [id],
        sourcesContent: [this.original],
        names: [],
        mappings: writer.encode()
      }
    };
  }

  private write({ piece, writer, locator }: {
    piece: Piece;
    writer: MappingWriter;
    locator: (offset: number) => Location;
  }) {
    if (typeof piece === "string") {
      writer.skip(piece);
      return piece;
    }

    for (const segment of piece.segments) {
      if (segment.kind === SegmentKind.INSERT) {
        writer.skip(segment.text);
      } else if (segment.kind === SegmentKind.COPY) {
        writer.copy({
          text: this.original.slice(segment.start, segment.end),
          from: locator(segment.start)
        });
      } else {
        writer.replace({
          text: segment.text,
          from: locator(segment.start)
        });
      }
    }

    return piece.segments.map(segment => this.textOf(segment)).join("");
  }

  private nextOrder() {
    this.order += 1;
    return this.order;
  }

  private textOf(segment: Segment) {
    if (segment.kind === SegmentKind.COPY) {
      return this.original.slice(segment.start, segment.end);
    }

    return segment.text;
  }

  private layout({ edits, insertions: made, from, to }: Region) {
    function isDropped(insertion: Insertion) {
      return edits.some(edit => {
        const isLater = edit.order > insertion.order;
        return !insertion.isPersistent && isLater && insertion.position > edit.start && insertion.position <= edit.end;
      });
    }

    const insertions = made
      .filter(insertion => !isDropped(insertion))
      .sort((first, second) => first.position - second.position);
    const regions = [
      ...[...edits].sort((first, second) => first.start - second.start).map(edit => ({
        end: edit.start,
        edit
      })),
      {
        end: to,
        edit: undefined
      }
    ];
    const segments: Segment[] = [];
    let cursor = from;
    let next = 0;
    for (const region of regions) {
      for (let insertion = insertions[next]; insertion !== undefined && insertion.position < region.end; insertion = insertions[next]) {
        if (insertion.position > cursor) {
          segments.push({
            kind: SegmentKind.COPY,
            start: cursor,
            end: insertion.position
          });
          cursor = insertion.position;
        }

        segments.push({
          kind: SegmentKind.INSERT,
          text: insertion.text
        });
        next += 1;
      }

      if (region.end > cursor) {
        segments.push({
          kind: SegmentKind.COPY,
          start: cursor,
          end: region.end
        });
        cursor = region.end;
      }

      for (let insertion = insertions[next]; insertion?.position === region.end; insertion = insertions[next]) {
        segments.push({
          kind: SegmentKind.INSERT,
          text: insertion.text
        });
        next += 1;
      }

      if (region.edit !== undefined) {
        segments.push({
          kind: SegmentKind.REPLACE,
          start: region.edit.start,
          text: region.edit.text
        });
        cursor = region.edit.end;
      }
    }
    return segments;
  }

  private locator() {
    const lineStarts = [0];
    for (let i = this.original.indexOf("\n"); i >= 0; i = this.original.indexOf("\n", i + 1)) {
      lineStarts.push(i + 1);
    }
    return (offset: number) => {
      const line = lineStarts.findLastIndex(lineStart => lineStart <= offset);
      return {
        line,
        column: offset - (lineStarts[line] ?? 0)
      };
    };
  }
}
