import { resourceOfProperty } from "winui-svelte-ide/resources/resource-table.ts";

import { resourceChainText } from "#src/hover/resource-chain.ts";

const VAR_CALL = /var\(\s*(--[\w-]+)/gu;
const SIZE = 16;
const INSET = 2;
const HALF = (SIZE - 2 * INSET) / 2;
const OUTLINE = "#88888888";
const ALPHA_HEX = /^#([\da-f]{6})([\da-f]{2})$/iu;
const HEX_RADIX = 16;
const BYTE = 255;
const NAMESPACE = "http://www.w3.org/2000/svg";

// An SVG renderer may not read the eight-digit `#rrggbbaa` the table writes, so the alpha goes in its own attribute
function fillOf(css: string) {
  const match = ALPHA_HEX.exec(css);
  if (match === null) {
    return `fill="${css}"`;
  }

  const opacity = Number.parseInt(match[2] ?? "ff", HEX_RADIX) / BYTE;
  return `fill="#${match[1] ?? ""}" fill-opacity="${opacity.toFixed(2)}"`;
}

function halfOf({ css, x }: { css: string | undefined; x: number }) {
  return css === undefined ? "" : `<rect x="${x}" y="${INSET}" width="${HALF}" height="${SIZE - 2 * INSET}" ${fillOf(css)}/>`;
}

/** The light value on the left half and the dark value on the right half of one small square. */
export function resourceSwatchSvg({ light, dark }: { light?: string | undefined; dark?: string | undefined }) {
  const side = SIZE - 2 * INSET;
  return (
    `<svg xmlns="${NAMESPACE}" width="${SIZE}" height="${SIZE}">` +
    halfOf({
       css: light ?? dark,
       x: INSET 
    }) +
    halfOf({
       css: dark ?? light,
       x: INSET + HALF 
    }) +
    `<rect x="${INSET}" y="${INSET}" width="${side}" height="${side}" fill="none" stroke="${OUTLINE}"/></svg>`
  );
}

/** Every `var(--name)` of a text that names a WinUI color, brush or alias with a value to show, and where it starts. */
export function colorResourcesIn(text: string) {
  return [...text.matchAll(VAR_CALL)].flatMap(call => {
    const resource = resourceOfProperty(call[1] ?? "");
    const hasColor = resource !== undefined && (resource.light !== undefined || resource.dark !== undefined);
    return hasColor
      ? [
          {
            offset: call.index,
            resource
          }
        ]
      : [];
  });
}

/**
 * A swatch before every `var(--name)` that names a WinUI color resource, in a style block, a stylesheet or a prop: its
 * light value beside its dark one, from the resource table the library generates; an app's own property gets none.
 */
export function resourceInlays({ text, isEnabled }: { text: string; isEnabled: boolean }) {
  if (!isEnabled) {
    return [];
  }

  return colorResourcesIn(text).map(({ offset, resource }) => ({
    offset,
    image: {
      svg: resourceSwatchSvg(resource)
    },
    tooltip: resourceChainText(resource)
  }));
}
