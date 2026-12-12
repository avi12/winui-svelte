const ROOT_SIZE = /<svg[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/iu;

/** The width and height an SVG states on its root element, or undefined when it states none. */
export function svgSize(svg: string) {
  const [, width, height] = ROOT_SIZE.exec(svg) ?? [];
  const hasNoSize = width === undefined || height === undefined;
  if (hasNoSize) {
    return undefined;
  }

  return {
    width: Number(width),
    height: Number(height)
  };
}
