import { type BrushGradient, type GradientPoint, GradientSpecKind } from "./shared.ts";

function pair({ x, y }: GradientPoint) {
  return `${x},${y}`;
}

/** The XAML of the brush a gradient is: a LinearGradientBrush or a RadialGradientBrush with its GradientStops. */
export function gradientXaml(gradient: BrushGradient) {
  const stops = gradient.stops.map(stop => `<GradientStop Color="${stop.color}" Offset="${stop.offset}"/>`).join("");
  const spread = gradient.spread === undefined ? "" : ` SpreadMethod="${gradient.spread}"`;
  const mapping = gradient.mapping === undefined ? "" : ` MappingMode="${gradient.mapping}"`;
  const modes = `${mapping}${spread}`;
  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  if (isLinear) {
    return `<LinearGradientBrush StartPoint="${pair(gradient.start)}" EndPoint="${pair(gradient.end)}"${modes}>${stops}</LinearGradientBrush>`;
  }

  const center = pair(gradient.center);
  return `<RadialGradientBrush Center="${center}" GradientOrigin="${center}" RadiusX="${gradient.radiusX}" RadiusY="${gradient.radiusY}"${modes}>${stops}</RadialGradientBrush>`;
}
