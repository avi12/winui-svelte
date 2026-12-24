import type { UnsupportedArea } from "./area.ts";

const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";
const NO_FILTER_ELEMENT = "it belongs to an SVG filter element, which WinUI has none of";

/** Backgrounds, borders, shadows, filters, masks, clips and shapes. */
export const PAINT_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["background-image"],
      reason: `a gradient ${OPT_IN}`
    },
    {
      names: ["box-shadow"],
      reason: `a shadow ${OPT_IN}`
    },
    {
      names: ["filter"],
      reason: `a filter ${OPT_IN}`
    },
    {
      names: ["backdrop-filter"],
      reason: `a backdrop filter ${OPT_IN}`
    },
    {
      names: ["clip-path"],
      reason: `a clip ${OPT_IN}`
    },
    {
      names: ["mix-blend-mode"],
      reason: `a blend mode ${OPT_IN}`
    },
    {
      names: ["mask", "mask-image"],
      reason: `a mask ${OPT_IN}`
    },
    {
      names: ["clip-rule"],
      reason: "it is for the shapes inside an SVG <clipPath>; write the rule in the shape itself, as in clip-path: path(evenodd, \"...\")"
    },
    {
      names: ["mask-type"],
      reason: "it is for an SVG <mask>, which WinUI has no element for; mask-mode: luminance does the same for a mask-image"
    },
    {
      names: [
        "mask-border",
        "mask-border-outset",
        "mask-border-repeat",
        "mask-border-slice",
        "mask-border-source",
        "mask-border-width"
      ],
      reason: "no WinUI brush slices an image; write the sides as layers of mask-image, each with its mask-position and mask-size"
    },
    {
      names: ["border-shape"],
      reason: "a WinUI border runs along the element's box; cut the element with clip-path, or its corners with corner-shape"
    },
    {
      names: ["isolation"],
      reason: "a blend mode blends with everything the window draws behind the element, and no element holds it back"
    },
    {
      names: ["object-view-box"],
      reason: "WinUI shows the whole of an image file; crop it with object-fit: cover and object-position"
    },
    {
      names: ["link-parameters"],
      reason: "it hands values to an SVG file, which WinUI shows as it is; write the values in the file, or draw it with <path>"
    },
    {
      names: ["fit-tolerance"],
      reason: "only grid lanes read it, and a WinUI grid places its children in the tracks they name"
    },
    {
      names: ["stop-color", "stop-opacity"],
      reason: "it is for an SVG <stop>; a stop of linear-gradient() or radial-gradient() has its color with the opacity in it"
    },
    {
      names: ["flood-color", "flood-opacity"],
      reason: `${NO_FILTER_ELEMENT}; filter: drop-shadow() takes a color, with the opacity in it`
    },
    {
      names: ["lighting-color"],
      reason: `${NO_FILTER_ELEMENT}; draw the light as a radial-gradient() over the element`
    },
    {
      names: ["marker", "marker-start", "marker-mid", "marker-end"],
      reason: "a WinUI line has caps (stroke-linecap) and no markers; draw an arrowhead as a <path> of its own"
    },
    {
      names: ["paint-order"],
      reason: "WinUI draws the fill and then the stroke over it; put the stroke in a shape of its own before the filled one"
    },
    {
      names: ["shape-rendering"],
      reason: "WinUI draws every edge smooth; a line on whole pixels, with a stroke-width in whole pixels, is crisp"
    }
  ],
  values: [
    {
      properties: ["opacity", "fill-opacity", "stroke-opacity"],
      values: ["%"],
      reason: "write a number from 0 to 1, as in 0.5 for 50%"
    },
    {
      properties: ["pointer-events"],
      values: ["fill", "visiblefill", "visible"],
      reason: "WinUI hits a shape where it is painted; a transparent fill is hit too, so write fill: transparent and leave pointer-events at auto"
    },
    {
      properties: ["pointer-events"],
      values: ["stroke", "visiblestroke", "bounding-box"],
      reason: "WinUI hits a shape where it is painted and no part of it alone; put the part to hit in a shape of its own"
    },
    {
      properties: ["mask-clip", "mask"],
      values: ["text"],
      reason: "WinUI gives no outline of a text to cut with; paint the text itself, with background-clip: text"
    },
    {
      properties: ["image-rendering"],
      values: ["pixelated", "crisp-edges"],
      reason: "WinUI always smooths an image it scales; draw it on a Canvas2D with imageSmoothingEnabled off"
    },
    {
      properties: ["image-orientation"],
      values: ["none"],
      reason: "WinUI turns a photo upright by what the file says; save the file without its orientation"
    },
    {
      properties: ["vector-effect"],
      values: ["non-scaling-stroke", "non-scaling-size", "non-rotation", "fixed-position"],
      reason: "a transform scales the stroke with the shape; change width and height, which leave the stroke as wide as it is"
    },
    {
      properties: ["color-interpolation"],
      values: ["linearrgb"],
      reason: "a gradient brush blends in sRGB; add stops of the colors between, or name a color space in the gradient (in oklab)"
    },
    {
      properties: ["dynamic-range-limit"],
      values: ["no-limit", "constrained", "dynamic-range-limit-mix("],
      reason: "WinUI draws its elements in the standard range alone, so no color of them is brighter"
    },
    {
      properties: ["stroke-linejoin"],
      values: ["arcs", "miter-clip"],
      reason: "a WinUI PenLineJoin is miter, bevel or round"
    }
  ]
};
