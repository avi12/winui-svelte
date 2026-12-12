import { crc32, deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const COLOR_TYPE_RGBA = 6;
const BIT_DEPTH = 8;
const BYTES_PER_PIXEL = 4;
const HEIGHT_OFFSET = 4;
const DEPTH_OFFSET = 8;
const COLOR_OFFSET = 9;

function chunk({ type, data }: { type: string; data: Buffer }) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** A valid PNG of one solid color, as small as a test can make one. */
export function pngBytes({ width, height }: { width: number; height: number }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, HEIGHT_OFFSET);
  header.writeUInt8(BIT_DEPTH, DEPTH_OFFSET);
  header.writeUInt8(COLOR_TYPE_RGBA, COLOR_OFFSET);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * BYTES_PER_PIXEL, 0xff)]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    SIGNATURE,
    chunk({
      type: "IHDR",
      data: header
    }),
    chunk({
      type: "IDAT",
      data: deflateSync(pixels)
    }),
    chunk({
      type: "IEND",
      data: Buffer.alloc(0)
    })
  ]);
}
