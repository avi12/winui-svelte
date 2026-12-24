import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

const CORNERS = [
  "",
  "-top-left",
  "-top-right",
  "-bottom-right",
  "-bottom-left",
  "-start-start",
  "-start-end",
  "-end-end",
  "-end-start",
  "-top",
  "-right",
  "-bottom",
  "-left",
  "-block-start",
  "-block-end",
  "-inline-start",
  "-inline-end"
];

const ELLIPSE = "<canvas><ellipse class=\"x\"></ellipse></canvas>";

// A corner's shape is no value the tries of every property have
function cornerSamples() {
  return CORNERS.map(corner => [`css.properties.corner${corner}-shape`, sample({ css: `border-radius: 8px; corner${corner}-shape: bevel` })] as const);
}

/** Borders, shadows, filters, masks, clips and shapes. */
export const PAINT_SAMPLES: Samples = new Map([
  ...cornerSamples(),
  ["css.properties.mask-clip", sample({ css: "mask-image: linear-gradient(red, transparent); mask-clip: padding-box" })],
  ["css.properties.mask-composite", sample({ css: "mask-image: linear-gradient(red, transparent), linear-gradient(red, transparent); mask-composite: intersect" })],
  ["css.properties.mask-mode", sample({ css: "mask-image: linear-gradient(red, transparent); mask-mode: luminance" })],
  ["css.properties.mask-origin", sample({ css: "mask-image: linear-gradient(red, transparent); mask-origin: content-box" })],
  ["css.properties.mask-repeat", sample({ css: "mask-image: linear-gradient(red, transparent); mask-repeat: no-repeat" })],
  ["css.properties.border-image", sample({ css: "border: 4px solid red; border-image: linear-gradient(red, blue) 1" })],
  ["css.properties.border-image.gradient", sample({ css: "border: 4px solid red; border-image: linear-gradient(red, blue) 1" })],
  ["css.properties.border-image.fill", sample({ css: "border-image: linear-gradient(red, blue) 1 fill" })],
  ["css.properties.border-image-source", sample({ css: "border-image-source: linear-gradient(red, blue)" })],
  ["css.properties.border-image-outset", sample({ css: "border-image-outset: 0" })],
  ["css.properties.border-image-repeat", sample({ css: "border-image-repeat: stretch" })],
  ["css.properties.image-orientation", sample({ css: "image-orientation: from-image" })],
  ["css.properties.dynamic-range-limit", sample({ css: "dynamic-range-limit: standard" })],
  ["css.properties.color-interpolation", sample({ css: "color-interpolation: srgb" })],
  ["css.properties.fill-rule", sample({
    css: "fill-rule: evenodd",
    markup: "<polygon class=\"x\" points=\"0,0 10,0 10,10\"></polygon>"
  })],
  // Whether a gradient is blended in the space the property names, which only linearRGB can show
  ["css.properties.color-interpolation.linearGradient", sample({ css: "color-interpolation: linearRGB" })],
  ["css.properties.stroke-linejoin", sample({ css: "stroke-linejoin: round" })],
  ["css.properties.stroke-linecap", sample({ css: "stroke-linecap: round" })],
  ["css.properties.cx", sample({
    css: "cx: 20px; r: 10px",
    markup: ELLIPSE
  })],
  ["css.properties.cy", sample({
    css: "cy: 20px; r: 10px",
    markup: ELLIPSE
  })],
  ["css.properties.r", sample({
    css: "r: 10px",
    markup: ELLIPSE
  })],
  ["css.types.basic-shape.animation", sample({ css: "@keyframes a { from { clip-path: circle(0) } to { clip-path: circle(50%) } } .x { animation: a 1s; }" })],
  ["css.types.shape.rect", sample({ css: "clip: rect(0, 10px, 10px, 0)" })],
  ["css.types.basic-shape", sample({ css: "clip-path: inset(10px)" })],
  ["css.types.basic-shape.circle", sample({ css: "clip-path: circle(50%)" })],
  ["css.types.basic-shape.ellipse", sample({ css: "clip-path: ellipse(50% 25%)" })],
  ["css.types.basic-shape.inset", sample({ css: "clip-path: inset(10px round 5px)" })],
  ["css.types.basic-shape.path", sample({ css: "clip-path: path(\"M0 0L10 10\")" })],
  ["css.types.basic-shape.path.clip-path", sample({ css: "clip-path: path(\"M0 0L10 10\")" })],
  ["css.types.basic-shape.polygon", sample({ css: "clip-path: polygon(0 0, 10px 0, 10px 10px)" })],
  ["css.types.basic-shape.polygon.round", sample({ css: "clip-path: polygon(round 2px, 0 0, 10px 0, 10px 10px)" })],
  ["css.types.basic-shape.rect", sample({ css: "clip-path: rect(0 10px 10px 0)" })],
  ["css.types.basic-shape.shape", sample({ css: "clip-path: shape(from 0 0, line to 10px 0, line to 10px 10px, close)" })],
  ["css.types.basic-shape.xywh", sample({ css: "clip-path: xywh(0 0 10px 10px round 4px)" })],
  ["css.types.basic-shape.path.d", sample({ css: "d: path(\"M0 0L10 10\")" })],
  ["css.types.basic-shape.path.offset-path", sample({ css: "offset-path: path(\"M0 0L10 10\")" })],
  ["css.types.shape", sample({ css: "clip: rect(0 10px 10px 0)" })],
  ["css.types.blend-mode", sample({ css: "mix-blend-mode: multiply" })],
  ["css.types.line-style", sample({ css: "border-style: solid" })],
  ["css.types.line-width", sample({ css: "border-width: 1px" })],
  ["css.types.superellipse", sample({ css: "corner-shape: superellipse(2)" })],
  ["css.types.corner-shape-value", sample({ css: "corner-shape: round" })],
  ["css.types.dynamic-range-limit-mix", sample({ css: "dynamic-range-limit: dynamic-range-limit-mix(high 50%, standard 50%)" })],
  ["css.types.overflow", sample({ css: "overflow: hidden" })],
  ["css.types.overflow.clip", sample({ css: "overflow: clip" })],
  ["css.types.overflow.overlay", sample({ css: "overflow: overlay" })],
  ["css.types.filter-function", sample({ css: "filter: blur(4px)" })],
  ["css.types.ray", sample({ css: "offset-path: ray(45deg)" })],
  ["css.types.ray.position", sample({ css: "offset-path: ray(45deg at 0 0)" })],
  ["css.types.ray.size", sample({ css: "offset-path: ray(45deg closest-side)" })],
  ["css.types.corner-shape-value.bevel", sample({ css: "corner-shape: bevel" })],
  ["css.types.corner-shape-value.notch", sample({ css: "corner-shape: notch" })],
  ["css.types.corner-shape-value.round", sample({ css: "corner-shape: round" })],
  ["css.types.corner-shape-value.scoop", sample({ css: "corner-shape: scoop" })],
  ["css.types.corner-shape-value.square", sample({ css: "corner-shape: square" })],
  ["css.types.corner-shape-value.squircle", sample({ css: "corner-shape: squircle" })],
  ["css.types.corner-shape-value.superellipse", sample({ css: "corner-shape: superellipse(2)" })],
  ["css.types.filter-function.blur", sample({ css: "filter: blur(4px)" })],
  ["css.properties.filter.blur", sample({ css: "filter: blur(4px)" })],
  ["css.types.filter-function.brightness", sample({ css: "filter: brightness(0.5)" })],
  ["css.properties.filter.brightness", sample({ css: "filter: brightness(0.5)" })],
  ["css.types.filter-function.contrast", sample({ css: "filter: contrast(1.5)" })],
  ["css.properties.filter.contrast", sample({ css: "filter: contrast(1.5)" })],
  ["css.types.filter-function.drop-shadow", sample({ css: "filter: drop-shadow(1px 1px 2px red)" })],
  ["css.properties.filter.drop-shadow", sample({ css: "filter: drop-shadow(1px 1px 2px red)" })],
  ["css.types.filter-function.grayscale", sample({ css: "filter: grayscale(1)" })],
  ["css.properties.filter.grayscale", sample({ css: "filter: grayscale(1)" })],
  ["css.types.filter-function.hue-rotate", sample({ css: "filter: hue-rotate(90deg)" })],
  ["css.properties.filter.hue-rotate", sample({ css: "filter: hue-rotate(90deg)" })],
  ["css.types.filter-function.invert", sample({ css: "filter: invert(1)" })],
  ["css.properties.filter.invert", sample({ css: "filter: invert(1)" })],
  ["css.types.filter-function.opacity", sample({ css: "filter: opacity(0.5)" })],
  ["css.properties.filter.opacity", sample({ css: "filter: opacity(0.5)" })],
  ["css.types.filter-function.saturate", sample({ css: "filter: saturate(2)" })],
  ["css.properties.filter.saturate", sample({ css: "filter: saturate(2)" })],
  ["css.types.filter-function.sepia", sample({ css: "filter: sepia(1)" })],
  ["css.properties.filter.sepia", sample({ css: "filter: sepia(1)" })],
  ["css.properties.clip-path.path", sample({ css: "clip-path: path(\"M0 0L10 10\")" })],
  ["css.properties.clip-path.basic_shape", sample({ css: "clip-path: circle(50%)" })],
  ["css.properties.box-shadow.inset", sample({ css: "box-shadow: inset 0 0 4px red" })],
  ["css.properties.box-shadow.multiple_shadows", sample({ css: "box-shadow: 0 0 4px red, 0 0 8px blue" })],
  ["css.properties.box-shadow.spread_radius", sample({ css: "box-shadow: 0 0 4px 2px red" })],
  ["css.properties.cursor.url", sample({ css: "cursor: url(\"a.cur\"), auto" })],
  ["css.properties.cursor.url_positioning_syntax", sample({ css: "cursor: url(\"a.cur\") 1 1, auto" })],
  ["css.properties.mask-image.multiple_mask_images", sample({ css: "mask-image: linear-gradient(red, transparent), linear-gradient(transparent, red)" })]
]);
