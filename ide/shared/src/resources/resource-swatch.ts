import { resourceOfProperty } from "winui-svelte-ide/resources/resource-table.ts";

const VAR_CALL = /var\(\s*(--[\w-]+)/gu;
const SIZE = 16;
const INSET = 2;
const SIDE = SIZE - 2 * INSET;
const HALF = SIDE / 2;
const CELL = 3;
const OUTLINE = "#888888";
const CHECKER = "#88888855";
const ALPHA_HEX = /^#([\da-f]{6})([\da-f]{2})$/iu;
const HEX_RADIX = 16;
const BYTE = 255;
const NAMESPACE = "http://www.w3.org/2000/svg";
const PIXELS = /(-?[\d.]+)px/gu;
const MAX_RADIUS = SIDE;
const MAX_EDGE = 4;
const STROKE = 1.4;

/** The kinds of resource a gutter can draw: a paint, a corner radius, a thickness. */
const Drawn = {
  CORNER_RADIUS: "CornerRadius",
  THICKNESS: "Thickness"
} as const;

interface DrawnResource {
  kind?: string | undefined;
  light?: string | undefined;
  dark?: string | undefined;
  value?: string | undefined;
}

// An SVG renderer may not read the eight-digit `#rrggbbaa` the table writes, so the alpha goes in its own attribute
function fillOf(css: string) {
  const match = ALPHA_HEX.exec(css);
  if (match === null) {
    return `fill="${css}"`;
  }

  const opacity = Number.parseInt(match[2] ?? "ff", HEX_RADIX) / BYTE;
  return `fill="#${match[1] ?? ""}" fill-opacity="${opacity.toFixed(2)}"`;
}

// A checker under the paint, so a faint or transparent color still reads as one
function checker() {
  const cells: string[] = [];
  for (let y = 0; y * CELL < SIDE; y += 1) {
    for (let x = (y % 2) * CELL; x < SIDE; x += 2 * CELL) {
      cells.push(`<rect x="${INSET + x}" y="${INSET + y * CELL}" width="${Math.min(CELL, SIDE - x)}" height="${Math.min(CELL, SIDE - y * CELL)}" fill="${CHECKER}"/>`);
    }
  }

  return cells.join("");
}

function frame() {
  return `<rect x="${INSET}" y="${INSET}" width="${SIDE}" height="${SIDE}" fill="none" stroke="${OUTLINE}"/>`;
}

function paintSvg({ light, dark }: { light: string; dark: string }) {
  const isSame = light === dark;
  const paint = isSame
    ? `<rect x="${INSET}" y="${INSET}" width="${SIDE}" height="${SIDE}" ${fillOf(light)}/>`
    : `<rect x="${INSET}" y="${INSET}" width="${HALF}" height="${SIDE}" ${fillOf(light)}/><rect x="${INSET + HALF}" y="${INSET}" width="${HALF}" height="${SIDE}" ${fillOf(dark)}/>`;
  return `${checker()}${paint}${frame()}`;
}

function pixelsOf(value: string | undefined) {
  return [...(value ?? "").matchAll(PIXELS)].map(match => Number.parseFloat(match[1] ?? "0"));
}

// The top-left corner of a box, rounded by the radius (scaled down only past the square)
function cornerSvg(value: string | undefined) {
  const radius = Math.min(pixelsOf(value)[0] ?? 0, MAX_RADIUS);
  const end = INSET + SIDE;
  return `<path d="M${INSET} ${end} V${INSET + radius} Q${INSET} ${INSET} ${INSET + radius} ${INSET} H${end}" fill="none" stroke="${OUTLINE}" stroke-width="${STROKE}"/>`;
}

// A box whose four edges are as thick as the thickness, scaled together so the thickest stays readable
function thicknessSvg(value: string | undefined) {
  const edgesWritten = pixelsOf(value);
  const scale = MAX_EDGE / Math.max(MAX_EDGE, ...edgesWritten);
  const [top = 0, right = top, bottom = top, left = right] = edgesWritten.map(edge => edge * scale);
  const box = `<rect x="${INSET}" y="${INSET}" width="${SIDE}" height="${SIDE}" fill="${CHECKER}" stroke="${OUTLINE}" stroke-width="0.6"/>`;
  const edges = [
    `<rect x="${INSET}" y="${INSET}" width="${SIDE}" height="${top}"/>`,
    `<rect x="${INSET + SIDE - right}" y="${INSET}" width="${right}" height="${SIDE}"/>`,
    `<rect x="${INSET}" y="${INSET + SIDE - bottom}" width="${SIDE}" height="${bottom}"/>`,
    `<rect x="${INSET}" y="${INSET}" width="${left}" height="${SIDE}"/>`
  ];
  return `${box}<g fill="${OUTLINE}">${edges.join("")}</g>`;
}

function bodyOf(resource: DrawnResource) {
  const light = resource.light ?? resource.dark;
  const dark = resource.dark ?? resource.light;
  if (light !== undefined && dark !== undefined) {
    return paintSvg({
      light,
      dark
    });
  }

  if (resource.kind === Drawn.CORNER_RADIUS) {
    return cornerSvg(resource.value);
  }

  return resource.kind === Drawn.THICKNESS ? thicknessSvg(resource.value) : undefined;
}

/**
 * The picture of a WinUI resource, the same in the gutter, a completion row and a hint: a color or brush over a checker
 * (split light | dark only when the two differ), a corner radius as a rounded corner, a thickness as a box with edges
 * that thick. Undefined for a kind with nothing to draw.
 */
export function resourceSwatchSvg(resource: DrawnResource) {
  const body = bodyOf(resource);
  return body === undefined ? undefined : `<svg xmlns="${NAMESPACE}" width="${SIZE}" height="${SIZE}">${body}</svg>`;
}

/** Every `var(--name)` of a text that names a WinUI resource with a picture, and where it starts. */
export function drawnResourcesIn(text: string) {
  return [...text.matchAll(VAR_CALL)].flatMap(call => {
    const resource = resourceOfProperty(call[1] ?? "");
    const svg = resource === undefined ? undefined : resourceSwatchSvg(resource);
    return resource === undefined || svg === undefined
      ? []
      : [{
          offset: call.index,
          resource,
          svg
        }];
  });
}
