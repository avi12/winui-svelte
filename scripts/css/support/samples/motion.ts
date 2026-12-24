import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

const GRID = "<grid class=\"x\"><button class=\"a\">a</button><button class=\"b\">b</button></grid>";
const SCROLLED = "<scroll-viewer><stack-panel><border class=\"x\"></border><border></border></stack-panel></scroll-viewer>";

const SNAPPED = "<scroll-viewer class=\"x\"><stack-panel><border class=\"a\"></border><border class=\"a\"></border></stack-panel></scroll-viewer>";

// A snap type means something around children that say where they snap.
function snapping(type: string) {
  return sample({
    css: `.x { scroll-snap-type: ${type}; } .a { scroll-snap-align: start; }`,
    markup: SNAPPED
  });
}

/** Transforms, transitions, animations, scrolling and anchors. */
export const MOTION_SAMPLES: Samples = new Map([
  ["css.properties.transform-box", sample({ css: "transform-box: border-box" })],
  ["css.properties.transform-style", sample({ css: "transform-style: preserve-3d" })],
  ["css.properties.backface-visibility", sample({ css: "backface-visibility: hidden" })],
  ["css.properties.transition-timing-function.jump", sample({ css: "transition-timing-function: steps(4, jump-both)" })],
  ["css.properties.offset-path.path", sample({ css: "offset-path: path(\"M0 0L10 10\")" })],
  ["css.properties.offset-path.ray", sample({ css: "offset-path: ray(45deg closest-side contain)" })],
  ["css.properties.offset-path.url", sample({ css: "offset-path: url(#track)" })],
  ["css.properties.scroll-snap-type.block", snapping("block mandatory")],
  ["css.properties.scroll-snap-type.both", snapping("both mandatory")],
  ["css.properties.scroll-snap-type.inline", snapping("inline mandatory")],
  ["css.properties.scroll-snap-type.pair", snapping("y proximity")],
  ["css.properties.scroll-snap-type.x", snapping("x mandatory")],
  ["css.properties.scroll-snap-type.y", snapping("y mandatory")],
  ["css.types.transform-function", sample({ css: "transform: rotate(10deg)" })],
  ["css.types.transform-function.matrix", sample({ css: "transform: matrix(1, 0, 0, 1, 0, 0)" })],
  ["css.types.transform-function.matrix3d", sample({ css: "transform: matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)" })],
  ["css.types.transform-function.perspective", sample({ css: "transform: perspective(100px) rotateY(10deg)" })],
  ["css.types.transform-function.perspective.none", sample({ css: "transform: perspective(none) rotateY(10deg)" })],
  ["css.types.transform-function.rotate", sample({ css: "transform: rotate(10deg)" })],
  ["css.types.transform-function.rotate3d", sample({ css: "transform: rotate3d(1, 0, 0, 10deg)" })],
  ["css.types.transform-function.rotateX", sample({ css: "transform: rotateX(10deg)" })],
  ["css.types.transform-function.rotateY", sample({ css: "transform: rotateY(10deg)" })],
  ["css.types.transform-function.rotateZ", sample({ css: "transform: rotateZ(10deg)" })],
  ["css.types.transform-function.scale", sample({ css: "transform: scale(2)" })],
  ["css.types.transform-function.scale3d", sample({ css: "transform: scale3d(2, 2, 1)" })],
  ["css.types.transform-function.scaleX", sample({ css: "transform: scaleX(2)" })],
  ["css.types.transform-function.scaleY", sample({ css: "transform: scaleY(2)" })],
  ["css.types.transform-function.scaleZ", sample({ css: "transform: scaleZ(2)" })],
  ["css.types.transform-function.skew", sample({ css: "transform: skew(10deg)" })],
  ["css.types.transform-function.skewX", sample({ css: "transform: skewX(10deg)" })],
  ["css.types.transform-function.skewY", sample({ css: "transform: skewY(10deg)" })],
  ["css.types.transform-function.translate", sample({ css: "transform: translate(10px, 5px)" })],
  ["css.types.transform-function.translate3d", sample({ css: "transform: translate3d(1px, 2px, 3px)" })],
  ["css.types.transform-function.translateX", sample({ css: "transform: translateX(10px)" })],
  ["css.types.transform-function.translateY", sample({ css: "transform: translateY(10px)" })],
  ["css.types.transform-function.translateZ", sample({ css: "transform: translateZ(10px)" })],
  ["css.types.easing-function", sample({ css: "transition: opacity 0.2s ease" })],
  ["css.types.easing-function.cubic-bezier", sample({ css: "transition: opacity 0.2s cubic-bezier(0.1, 0.2, 0.3, 1)" })],
  ["css.types.easing-function.linear-function", sample({ css: "transition: opacity 0.2s linear(0, 0.5, 1)" })],
  ["css.types.easing-function.steps", sample({ css: "transition: opacity 0.2s steps(4, end)" })],
  ["css.types.easing-function.steps.jump", sample({ css: "transition: opacity 0.2s steps(4, jump-none)" })],
  ["css.types.anchor", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; top: anchor(--a bottom); }",
    markup: GRID
  })],
  ["css.types.anchor-size", sample({
    css: ".b { anchor-name: --a; } .a { position: absolute; width: anchor-size(--a width); }",
    markup: GRID
  })],
  ["css.properties.rotate.x_y_z_angle", sample({ css: "rotate: 1 1 1 45deg" })],
  ["css.properties.transform-origin.three_value_syntax", sample({ css: "transform-origin: 10px 10px 5px" })],
  ["css.properties.transition.transition-behavior", sample({ css: "transition: opacity 0.2s allow-discrete" })],
  ["css.properties.transition-property.IDENT_value", sample({ css: "transition-property: opacity" })],
  ["css.properties.position.sticky", sample({
    css: ".x { position: sticky; top: 0; }",
    markup: SCROLLED
  })]
]);
