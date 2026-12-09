import { readFileSync } from "node:fs";
import { BlobReader } from "#scripts/codegen/metadata/winmd/blob-reader.ts";
import { BLOB_HEAP, CODED_INDEX_TABLES, CODED_PREFIX, GUID_HEAP, STRING_HEAP, TABLE_COLUMNS, TABLE_PREFIX } from "#scripts/codegen/metadata/winmd/columns.ts";
import type { ColumnKind } from "#scripts/codegen/metadata/winmd/columns.ts";

// A reader for the ECMA-335 metadata inside a .winmd, enough for the
// generator: types, their interfaces, properties, events, methods and custom
// attributes. dynwinrt-codegen parses the same files, but it is a native
// program that only writes bindings (it has no way to dump what it read), so
// the generator reads the metadata itself.

const DOS_HEADER_PE_OFFSET = 0x3c;

const PE_SIGNATURE_SIZE = 4;

const COFF_HEADER_SIZE = 20;

const COFF_SECTION_COUNT_OFFSET = 2;

const COFF_OPTIONAL_SIZE_OFFSET = 16;

const SECTION_HEADER_SIZE = 40;

const SECTION_VIRTUAL_SIZE_OFFSET = 8;

const SECTION_RVA_OFFSET = 12;

const SECTION_RAW_SIZE_OFFSET = 16;

const SECTION_RAW_POINTER_OFFSET = 20;

const OPTIONAL_HEADER_MAGIC_PE32_PLUS = 0x20b;

const DATA_DIRECTORIES_OFFSET_PE32 = 96;

const DATA_DIRECTORIES_OFFSET_PE32_PLUS = 112;

const DATA_DIRECTORY_SIZE = 8;

const CLI_HEADER_DIRECTORY_INDEX = 14;

const CLI_HEADER_METADATA_RVA_OFFSET = 8;

const METADATA_ROOT_SIGNATURE = 0x424a5342;

const METADATA_VERSION_LENGTH_OFFSET = 12;

const METADATA_VERSION_OFFSET = 16;

const METADATA_STREAM_COUNT_OFFSET = 2;

const STREAM_COUNT_SIZE = 4;

const STREAM_HEADER_FIXED_SIZE = 8;

const STREAM_SIZE_OFFSET = 4;

const STREAM_NAME_ALIGNMENT = 4;

const TABLES_HEAP_SIZES_OFFSET = 6;

const TABLES_VALID_LOW_OFFSET = 8;

const TABLES_VALID_HIGH_OFFSET = 12;

const TABLES_ROW_COUNTS_OFFSET = 24;

const ROW_COUNT_SIZE = 4;

const TABLE_COUNT = 64;

const BITS_PER_WORD = 32;

const WIDE_STRINGS_FLAG = 0x01;

const WIDE_GUIDS_FLAG = 0x02;

const WIDE_BLOBS_FLAG = 0x04;

const SMALL_INDEX_LIMIT = 0x10000;

const SMALL_INDEX_SIZE = 2;

const WIDE_INDEX_SIZE = 4;

interface TableData {
  rowCount: number;
  rowSize: number;
  offset: number;
  columnSizes: number[];
}

/** The PE file's metadata streams and tables, read cell by cell. */
export class MetadataTables {
  private readonly buffer: Buffer;

  private readonly tables = new Map<number, TableData>();

  private readonly strings: Buffer;

  private readonly blobs: Buffer;

  private readonly hasWideStrings: boolean;

  private readonly hasWideBlobs: boolean;

  private readonly hasWideGuids: boolean;

  private readonly rowCounts = new Map<number, number>();

  private metadataOffset = 0;

  constructor(filePath: string) {
    this.buffer = readFileSync(filePath);
    const root = this.locateMetadata();
    const streams = this.readStreams(root);
    const tables = streams.get("#~");
    const strings = streams.get("#Strings");
    const blobs = streams.get("#Blob");
    const hasAllStreams = tables !== undefined && strings !== undefined && blobs !== undefined;
    if (!hasAllStreams) {
      throw new Error(`${filePath} is missing a metadata stream`);
    }

    this.strings = this.buffer.subarray(strings.offset, strings.offset + strings.size);
    this.blobs = this.buffer.subarray(blobs.offset, blobs.offset + blobs.size);
    const heapSizes = this.buffer.readUInt8(tables.offset + TABLES_HEAP_SIZES_OFFSET);
    this.hasWideStrings = (heapSizes & WIDE_STRINGS_FLAG) !== 0;
    this.hasWideGuids = (heapSizes & WIDE_GUIDS_FLAG) !== 0;
    this.hasWideBlobs = (heapSizes & WIDE_BLOBS_FLAG) !== 0;
    this.layOutTables(tables.offset);
  }

  private locateMetadata() {
    const peOffset = this.buffer.readUInt32LE(DOS_HEADER_PE_OFFSET);
    const coffOffset = peOffset + PE_SIGNATURE_SIZE;
    const sectionCount = this.buffer.readUInt16LE(coffOffset + COFF_SECTION_COUNT_OFFSET);
    const optionalSize = this.buffer.readUInt16LE(coffOffset + COFF_OPTIONAL_SIZE_OFFSET);
    const optionalOffset = coffOffset + COFF_HEADER_SIZE;
    const isPe32Plus = this.buffer.readUInt16LE(optionalOffset) === OPTIONAL_HEADER_MAGIC_PE32_PLUS;
    const directoriesOffset = optionalOffset
      + (isPe32Plus ? DATA_DIRECTORIES_OFFSET_PE32_PLUS : DATA_DIRECTORIES_OFFSET_PE32);
    const cliRva = this.buffer.readUInt32LE(directoriesOffset + CLI_HEADER_DIRECTORY_INDEX * DATA_DIRECTORY_SIZE);
    const sectionsOffset = optionalOffset + optionalSize;
    const sections: {
      rva: number;
      size: number;
      raw: number;
    }[] = [];
    for (let index = 0; index < sectionCount; index++) {
      const headerOffset = sectionsOffset + index * SECTION_HEADER_SIZE;
      sections.push({
        rva: this.buffer.readUInt32LE(headerOffset + SECTION_RVA_OFFSET),
        size: Math.max(
          this.buffer.readUInt32LE(headerOffset + SECTION_VIRTUAL_SIZE_OFFSET),
          this.buffer.readUInt32LE(headerOffset + SECTION_RAW_SIZE_OFFSET)
        ),
        raw: this.buffer.readUInt32LE(headerOffset + SECTION_RAW_POINTER_OFFSET)
      });
    }

    function toOffset(rva: number) {
      const section = sections.find(candidate => rva >= candidate.rva && rva < candidate.rva + candidate.size);
      const isInSection = section !== undefined;
      if (!isInSection) {
        throw new Error(`RVA ${rva} is in no section`);
      }

      return section.raw + (rva - section.rva);
    }

    const cliOffset = toOffset(cliRva);
    this.metadataOffset = toOffset(this.buffer.readUInt32LE(cliOffset + CLI_HEADER_METADATA_RVA_OFFSET));
    return this.metadataOffset;
  }

  private readStreams(root: number) {
    const isMetadataRoot = this.buffer.readUInt32LE(root) === METADATA_ROOT_SIGNATURE;
    if (!isMetadataRoot) {
      throw new Error("not a metadata root");
    }

    const versionLength = this.buffer.readUInt32LE(root + METADATA_VERSION_LENGTH_OFFSET);
    const versionEnd = root + METADATA_VERSION_OFFSET + versionLength;
    const streamCount = this.buffer.readUInt16LE(versionEnd + METADATA_STREAM_COUNT_OFFSET);
    let cursor = versionEnd + STREAM_COUNT_SIZE;
    const streams = new Map<string, {
      offset: number;
      size: number;
    }>();
    for (let index = 0; index < streamCount; index++) {
      const offset = this.buffer.readUInt32LE(cursor);
      const size = this.buffer.readUInt32LE(cursor + STREAM_SIZE_OFFSET);
      const nameStart = cursor + STREAM_HEADER_FIXED_SIZE;
      let nameEnd = nameStart;
      while (this.buffer[nameEnd] !== 0) {
        nameEnd++;
      }

      const name = this.buffer.toString("ascii", nameStart, nameEnd);
      streams.set(name, {
        offset: root + offset,
        size
      });
      const nameBytes = nameEnd - nameStart + 1;
      cursor += STREAM_HEADER_FIXED_SIZE + Math.ceil(nameBytes / STREAM_NAME_ALIGNMENT) * STREAM_NAME_ALIGNMENT;
    }

    return streams;
  }

  private layOutTables(start: number) {
    const validLow = this.buffer.readUInt32LE(start + TABLES_VALID_LOW_OFFSET);
    const validHigh = this.buffer.readUInt32LE(start + TABLES_VALID_HIGH_OFFSET);
    let cursor = start + TABLES_ROW_COUNTS_OFFSET;
    for (let id = 0; id < TABLE_COUNT; id++) {
      const word = id < BITS_PER_WORD ? validLow : validHigh;
      const isPresent = ((word >>> id % BITS_PER_WORD) & 1) === 1;
      if (isPresent) {
        this.rowCounts.set(id, this.buffer.readUInt32LE(cursor));
        cursor += ROW_COUNT_SIZE;
      }
    }

    for (let id = 0; id < TABLE_COUNT; id++) {
      const rowCount = this.rowCounts.get(id);
      const columns = TABLE_COLUMNS.get(id);
      const isUnsupported = rowCount !== undefined && columns === undefined;
      if (isUnsupported) {
        throw new Error(`metadata table ${id} is not supported`);
      }

      const isSupported = rowCount !== undefined && columns !== undefined;
      if (isSupported) {
        const columnSizes = columns.map(column => this.columnSize(column));
        let rowSize = 0;
        for (const size of columnSizes) {
          rowSize += size;
        }

        this.tables.set(id, {
          rowCount,
          rowSize,
          offset: cursor,
          columnSizes
        });
        cursor += rowCount * rowSize;
      }
    }
  }

  private tableIndexSize(table: number) {
    const rows = this.rowCounts.get(table) ?? 0;
    return rows < SMALL_INDEX_LIMIT ? SMALL_INDEX_SIZE : WIDE_INDEX_SIZE;
  }

  private codedIndexSize(name: string) {
    const targets = CODED_INDEX_TABLES.get(name) ?? [];
    const tagBits = Math.ceil(Math.log2(targets.length));
    const largest = Math.max(...targets.map(target => target === null ? 0 : this.rowCounts.get(target) ?? 0));
    return largest < SMALL_INDEX_LIMIT >> tagBits ? SMALL_INDEX_SIZE : WIDE_INDEX_SIZE;
  }

  private columnSize(column: ColumnKind) {
    const isHeapWide = new Map([
      [STRING_HEAP, this.hasWideStrings],
      [GUID_HEAP, this.hasWideGuids],
      [BLOB_HEAP, this.hasWideBlobs]
    ]).get(column);
    const isHeap = isHeapWide !== undefined;
    if (isHeap) {
      return isHeapWide ? WIDE_INDEX_SIZE : SMALL_INDEX_SIZE;
    }

    const isTableIndex = column.startsWith(TABLE_PREFIX);
    if (isTableIndex) {
      return this.tableIndexSize(Number(column.slice(TABLE_PREFIX.length)));
    }

    const isCodedIndex = column.startsWith(CODED_PREFIX);
    if (isCodedIndex) {
      return this.codedIndexSize(column.slice(CODED_PREFIX.length));
    }

    return Number(column);
  }

  /** The number of rows in a table. */
  rowCount(table: number) {
    return this.rowCounts.get(table) ?? 0;
  }

  /** One cell of a 1-based row. */
  cell({ table, row, column }: {
    table: number;
    row: number;
    column: number;
  }) {
    const data = this.tables.get(table);
    const hasTable = data !== undefined;
    if (!hasTable) {
      return 0;
    }

    let cellOffset = data.offset + (row - 1) * data.rowSize;
    for (let index = 0; index < column; index++) {
      cellOffset += data.columnSizes[index] ?? 0;
    }

    const width = data.columnSizes[column] ?? 0;
    const isSmall = width === SMALL_INDEX_SIZE;
    return isSmall ? this.buffer.readUInt16LE(cellOffset) : this.buffer.readUInt32LE(cellOffset);
  }

  /** A string from the strings heap. */
  string(index: number) {
    let end = index;
    while (this.strings[end] !== 0) {
      end++;
    }

    return this.strings.toString("utf8", index, end);
  }

  /** A reader over one blob of the blob heap. */
  blob(index: number) {
    const reader = new BlobReader(this.blobs, index);
    const length = reader.compressed();
    return new BlobReader(this.blobs.subarray(reader.position, reader.position + length));
  }

  /** A coded index as its table and 1-based row. */
  decode({ coded, value }: {
    coded: string;
    value: number;
  }) {
    const targets = CODED_INDEX_TABLES.get(coded) ?? [];
    const tagBits = Math.ceil(Math.log2(targets.length));
    const tag = value & ((1 << tagBits) - 1);
    return {
      table: targets[tag] ?? null,
      row: value >>> tagBits
    };
  }
}
