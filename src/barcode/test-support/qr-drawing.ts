import { encodeFormatBits } from "#src/barcode/test-support/qr-format.js";
import { alignmentCoordinates } from "#src/barcode/test-support/qr-tables.js";

export const VERSION_INFO_FIRST = 7;

interface Position {
  readonly x: number;
  readonly y: number;
}

function bchVersion(version: number) {
  let remainder = version;
  for (let i = 0; i < 12; i++) {
    remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
  }
  return (version << 12) | remainder;
}

function maskApplies({ mask, x, y }: {
  readonly mask: number;
  readonly x: number;
  readonly y: number;
}) {
  const masks = [
    (x + y) % 2 === 0,
    y % 2 === 0,
    x % 3 === 0,
    (x + y) % 3 === 0,
    (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    ((x * y) % 2) + ((x * y) % 3) === 0,
    (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
  ];
  return masks[mask] ?? false;
}

export class ModuleGrid {
  readonly dimension: number;
  readonly dark: boolean[][];
  readonly isFunction: boolean[][];

  constructor(dimension: number) {
    this.dimension = dimension;
    this.dark = Array.from({ length: dimension }, () => Array.from({ length: dimension }, () => false));
    this.isFunction = Array.from({ length: dimension }, () => Array.from({ length: dimension }, () => false));
  }

  setFunction({ x, y, isDark }: {
    readonly x: number;
    readonly y: number;
    readonly isDark: boolean;
  }) {
    const row = this.dark[y];
    const functionRow = this.isFunction[y];
    const hasRows = row !== undefined && functionRow !== undefined;
    if (hasRows) {
      row[x] = isDark;
      functionRow[x] = true;
    }
  }

  isFree({ x, y }: Position) {
    return this.isFunction[y]?.[x] === false;
  }

  setData({ x, y, isDark }: {
    readonly x: number;
    readonly y: number;
    readonly isDark: boolean;
  }) {
    const row = this.dark[y];
    if (row) {
      row[x] = isDark;
    }
  }
}

function drawTiming(symbol: ModuleGrid) {
  for (let i = 0; i < symbol.dimension; i++) {
    symbol.setFunction({
      x: 6,
      y: i,
      isDark: i % 2 === 0
    });
    symbol.setFunction({
      x: i,
      y: 6,
      isDark: i % 2 === 0
    });
  }
}

function drawFinder({ symbol, center }: {
  readonly symbol: ModuleGrid;
  readonly center: Position;
}) {
  for (let offsetY = -4; offsetY <= 4; offsetY++) {
    for (let offsetX = -4; offsetX <= 4; offsetX++) {
      const ring = Math.max(Math.abs(offsetX), Math.abs(offsetY));
      const x = center.x + offsetX;
      const y = center.y + offsetY;
      const isInside = x >= 0 && x < symbol.dimension && y >= 0 && y < symbol.dimension;
      if (isInside) {
        symbol.setFunction({
          x,
          y,
          isDark: ring !== 2 && ring !== 4
        });
      }
    }
  }
}

function drawAlignment({ symbol, center }: {
  readonly symbol: ModuleGrid;
  readonly center: Position;
}) {
  for (let offsetY = -2; offsetY <= 2; offsetY++) {
    for (let offsetX = -2; offsetX <= 2; offsetX++) {
      symbol.setFunction({
        x: center.x + offsetX,
        y: center.y + offsetY,
        isDark: Math.max(Math.abs(offsetX), Math.abs(offsetY)) !== 1
      });
    }
  }
}

export function drawFunctionPatterns({ symbol, version }: {
  readonly symbol: ModuleGrid;
  readonly version: number;
}) {
  const { dimension } = symbol;
  drawTiming(symbol);
  for (const center of [
    {
      x: 3,
      y: 3
    },
    {
      x: dimension - 4,
      y: 3
    },
    {
      x: 3,
      y: dimension - 4
    }
  ]) {
    drawFinder({
      symbol,
      center
    });
  }
  const coordinates = alignmentCoordinates(version);
  const last = coordinates.length - 1;
  for (const [iRow, y] of coordinates.entries()) {
    for (const [iColumn, x] of coordinates.entries()) {
      const isOnTopRow = iRow === 0 && (iColumn === 0 || iColumn === last);
      const isOnFinder = isOnTopRow || (iRow === last && iColumn === 0);
      if (!isOnFinder) {
        drawAlignment({
          symbol,
          center: {
            x,
            y
          }
        });
      }
    }
  }
}

export function drawFormat({ symbol, level, mask }: {
  readonly symbol: ModuleGrid;
  readonly level: number;
  readonly mask: number;
}) {
  const { dimension } = symbol;
  const format = encodeFormatBits({
    level,
    mask
  });
  function place({ x, y, bit }: Position & { readonly bit: number }) {
    symbol.setFunction({
      x,
      y,
      isDark: ((format >>> bit) & 1) === 1
    });
  }
  for (let bit = 0; bit <= 5; bit++) {
    place({
      x: 8,
      y: bit,
      bit
    });
  }
  place({
    x: 8,
    y: 7,
    bit: 6
  });
  place({
    x: 8,
    y: 8,
    bit: 7
  });
  place({
    x: 7,
    y: 8,
    bit: 8
  });
  for (let bit = 9; bit < 15; bit++) {
    place({
      x: 14 - bit,
      y: 8,
      bit
    });
  }
  for (let bit = 0; bit < 8; bit++) {
    place({
      x: dimension - 1 - bit,
      y: 8,
      bit
    });
  }
  for (let bit = 8; bit < 15; bit++) {
    place({
      x: 8,
      y: dimension - 15 + bit,
      bit
    });
  }
  symbol.setFunction({
    x: 8,
    y: dimension - 8,
    isDark: true
  });
}

export function drawVersion({ symbol, version }: {
  readonly symbol: ModuleGrid;
  readonly version: number;
}) {
  const info = bchVersion(version);
  for (let i = 0; i < 18; i++) {
    const isDark = ((info >>> i) & 1) === 1;
    symbol.setFunction({
      x: symbol.dimension - 11 + (i % 3),
      y: Math.floor(i / 3),
      isDark
    });
    symbol.setFunction({
      x: Math.floor(i / 3),
      y: symbol.dimension - 11 + (i % 3),
      isDark
    });
  }
}

// The free modules in the order the bits go: two-column strips from the bottom right, up and down.
function dataPositions(symbol: ModuleGrid) {
  const { dimension } = symbol;
  const columns: number[] = [];
  for (let right = dimension - 1; right > 6; right -= 2) {
    columns.push(right);
  }
  for (let right = 5; right >= 1; right -= 2) {
    columns.push(right);
  }
  const positions: Position[] = [];
  for (const column of columns) {
    const isUpward = ((column + 1) & 2) === 0;
    for (let vertical = 0; vertical < dimension; vertical++) {
      const y = isUpward ? dimension - 1 - vertical : vertical;
      positions.push({
        x: column,
        y
      }, {
        x: column - 1,
        y
      });
    }
  }
  return positions.filter(position => symbol.isFree(position));
}

export function placeData({ symbol, codewords, mask }: {
  readonly symbol: ModuleGrid;
  readonly codewords: readonly number[];
  readonly mask: number;
}) {
  for (const [iBit, { x, y }] of dataPositions(symbol).entries()) {
    const byte = codewords[iBit >> 3] ?? 0;
    const isBitSet = ((byte >>> (7 - (iBit & 7))) & 1) === 1;
    symbol.setData({
      x,
      y,
      isDark: isBitSet !== maskApplies({
        mask,
        x,
        y
      })
    });
  }
}
