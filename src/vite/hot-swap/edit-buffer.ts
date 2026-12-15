import { MappingWriter } from "./mappings.ts";

const SOURCE_MAP_VERSION = 3;

const SegmentKind = {
  COPY: "copy",
  INSERT: "insert",
  REPLACE: "replace"
} as const;

type Segment =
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
  private readonly edits: Edit[] = [];
  private readonly insertions: Insertion[] = [];
  private head = "";
  private tail = "";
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

  /** Inserts `text` at `position`, after anything inserted there before. */
  appendLeft({ position, text }: {
    position: number;
    text: string;
  }) {
    const isOutside = position < 0 || position > this.original.length;
    const isInsideEdit = this.edits.some(edit => edit.start < position && position < edit.end);
    if (isOutside || isInsideEdit) {
      throw new RangeError(`Cannot insert at ${position} of ${this.original.length}`);
    }

    this.insertions.push({
      position,
      text,
      order: this.nextOrder()
    });
  }

  /** Puts `text` before everything. */
  prepend(text: string) {
    this.head = `${text}${this.head}`;
  }

  /** Puts `text` after everything. */
  append(text: string) {
    this.tail += text;
  }

  /** The edited text, with a source map of one source named `id`. */
  result(id: string) {
    const segments = this.layout();
    const writer = new MappingWriter();
    const locator = this.locator();
    writer.skip(this.head);
    for (const segment of segments) {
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
    writer.skip(this.tail);
    const body = segments.map(segment => this.textOf(segment)).join("");
    return {
      code: `${this.head}${body}${this.tail}`,
      map: {
        version: SOURCE_MAP_VERSION,
        sources: [id],
        sourcesContent: [this.original],
        names: [],
        mappings: writer.encode()
      }
    };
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

  private survivingInsertions() {
    const isDropped = (insertion: Insertion) => this.edits.some(edit => {
      const isLater = edit.order > insertion.order;
      return isLater && insertion.position > edit.start && insertion.position <= edit.end;
    });
    return this.insertions
      .filter(insertion => !isDropped(insertion))
      .sort((first, second) => first.position - second.position);
  }

  private layout() {
    const insertions = this.survivingInsertions();
    const regions = [
      ...[...this.edits].sort((first, second) => first.start - second.start).map(edit => ({
        end: edit.start,
        edit
      })),
      {
        end: this.original.length,
        edit: undefined
      }
    ];
    const segments: Segment[] = [];
    let cursor = 0;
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
