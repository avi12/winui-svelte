import { readFileSync, writeFileSync } from "node:fs";
import { constants, gunzipSync, gzipSync } from "node:zlib";

// Makes another version of a packed package without unpacking its tens of
// thousands of files: a tar archive is a header of one block, then the file
// padded to whole blocks, for each file.

const BLOCK = 512;
const RADIX = 8;
const NAME = {
  start: 0,
  end: 100
};
const SIZE = {
  start: 124,
  end: 136
};
const CHECKSUM = {
  start: 148,
  end: 156
};
const PREFIX = {
  start: 345,
  end: 500
};
const CHECKSUM_DIGITS = 6;

function textOf({ header, field }: {
  readonly header: Buffer;
  readonly field: typeof NAME;
}) {
  return header.toString("utf8", field.start, field.end).split("\0")[0] ?? "";
}

function withSize({ header, size }: {
  readonly header: Buffer;
  readonly size: number;
}) {
  const changed = Buffer.from(header);
  changed.write(`${size.toString(RADIX).padStart(SIZE.end - SIZE.start - 1, "0")} `, SIZE.start, "latin1");
  // Summed with its own field blank
  changed.fill(" ", CHECKSUM.start, CHECKSUM.end);
  let sum = 0;
  for (const byte of changed) {
    sum += byte;
  }

  changed.write(`${sum.toString(RADIX).padStart(CHECKSUM_DIGITS, "0")}\0 `, CHECKSUM.start, "latin1");
  return changed;
}

function padded(content: Buffer) {
  return Buffer.concat([content, Buffer.alloc((BLOCK - content.length % BLOCK) % BLOCK)]);
}

/** Writes `target`, the archive `source` with the text of some files changed; `edits` is by the path in the archive. */
export function editTarball({ source, target, edits }: {
  readonly source: string;
  readonly target: string;
  readonly edits: ReadonlyMap<string, (text: string) => string>;
}) {
  const archive = gunzipSync(readFileSync(source));
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset < archive.length) {
    const header = archive.subarray(offset, offset + BLOCK);
    const size = Number.parseInt(
                   textOf({
      header,
      field: SIZE
    }).trim() || "0", RADIX
                 );
    const start = offset + BLOCK;
    const end = start + Math.ceil(size / BLOCK) * BLOCK;
    const name = [PREFIX, NAME].map(field => textOf({
      header,
      field
    })).filter(part => part !== "").join("/");
    const edit = edits.get(name);
    if (edit === undefined) {
      parts.push(archive.subarray(offset, end));
    } else {
      const text = archive.toString("utf8", start, start + size);
      const changed = edit(text);
      if (changed === text) {
        throw new Error(`${name} is not as its edit expects`);
      }

      const content = Buffer.from(changed);
      parts.push(
        withSize({
          header,
          size: content.length
        }), padded(content)
      );
    }

    offset = end;
  }

  writeFileSync(target, gzipSync(Buffer.concat(parts), { level: constants.Z_BEST_SPEED }));
}
