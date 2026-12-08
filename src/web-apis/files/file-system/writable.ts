import {
  closeSync,
  copyFileSync,
  existsSync,
  ftruncateSync,
  openSync,
  renameSync,
  unlinkSync,
  writeSync
} from "node:fs";

const SWAP_SUFFIX = ".swap";

/** What `createWritable` takes. */
export interface FileSystemCreateWritableOptions {
  readonly keepExistingData?: boolean;
}

/** One command of `FileSystemWritableFileStream.write`. */
export type WriteParams =
  | {
    readonly type: "write";
    readonly data?: FileSystemWriteChunk;
    readonly position?: number | null;
  }
  | {
    readonly type: "seek";
    readonly position: number;
  }
  | {
    readonly type: "truncate";
    readonly size: number;
  };

/** Data a write takes. */
export type FileSystemWriteChunk = Blob | ArrayBuffer | ArrayBufferView | string;

type FileSystemWriteInput = FileSystemWriteChunk | WriteParams;

async function bytesOf(chunk: FileSystemWriteChunk) {
  const isText = typeof chunk === "string";
  if (isText) {
    return new TextEncoder().encode(chunk);
  }

  const isBlob = chunk instanceof Blob;
  if (isBlob) {
    return new Uint8Array(await chunk.arrayBuffer());
  }

  if (ArrayBuffer.isView(chunk)) {
    return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  }

  return new Uint8Array(chunk);
}

function isWriteParams(input: FileSystemWriteInput): input is WriteParams {
  const isObject = typeof input === "object" && !(input instanceof Blob) && !ArrayBuffer.isView(input);
  return isObject && "type" in input;
}

/**
 * The stream `createWritable` gives. It writes to a swap file next to the
 * target and renames it over the target on `close`, so a reader sees the old
 * file or the whole new one and `abort` leaves the target untouched.
 */
export class FileSystemWritableFileStream extends WritableStream<FileSystemWriteInput> {
  /** Made by `FileSystemFileHandle.createWritable`. */
  constructor({ target, shouldKeepExistingData }: {
    target: string;
    shouldKeepExistingData: boolean;
  }) {
    const swap = `${target}${SWAP_SUFFIX}`;
    const isKeeping = shouldKeepExistingData && existsSync(target);
    if (isKeeping) {
      copyFileSync(target, swap);
    }

    const descriptor = openSync(swap, isKeeping ? "r+" : "w+");
    let position = 0;
    function writeAt(bytes: Uint8Array) {
      writeSync(descriptor, bytes, 0, bytes.length, position);
      position += bytes.length;
    }
    async function apply(input: FileSystemWriteInput) {
      const params = isWriteParams(input) ? input : {
        type: "write",
        data: input
      } as const;
      const isSeek = params.type === "seek";
      if (isSeek) {
        position = params.position;
        return;
      }

      const isTruncate = params.type === "truncate";
      if (isTruncate) {
        ftruncateSync(descriptor, params.size);
        position = Math.min(position, params.size);
        return;
      }

      const { data } = params;
      const isMissing = data === undefined;
      if (isMissing) {
        throw new TypeError("Failed to execute 'write' on 'FileSystemWritableFileStream': Missing required 'data' member");
      }

      const hasPosition = typeof params.position === "number";
      if (hasPosition) {
        position = params.position ?? position;
      }

      writeAt(await bytesOf(data));
    }
    super({
      write: apply,
      close() {
        closeSync(descriptor);
        renameSync(swap, target);
      },
      abort() {
        closeSync(descriptor);
        unlinkSync(swap);
      }
    });
  }

  /** Writes data, or runs a `{ type, ... }` command, at the current position. */
  async write(input: FileSystemWriteInput) {
    await this.through(writer => writer.write(input));
  }

  /** Moves the position the next write starts at. */
  async seek(position: number) {
    await this.write({
      type: "seek",
      position
    });
  }

  /** Cuts or extends the file to a size. */
  async truncate(size: number) {
    await this.write({
      type: "truncate",
      size
    });
  }

  private async through(use: (writer: WritableStreamDefaultWriter<FileSystemWriteInput>) => Promise<void>) {
    const writer = this.getWriter();
    try {
      await use(writer);
    } finally {
      writer.releaseLock();
    }
  }
}
