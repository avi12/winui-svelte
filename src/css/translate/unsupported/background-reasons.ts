import type { UnsupportedArea } from "./area.ts";

const IMAGES = ["background", "background-image", "mask", "mask-image", "border-image", "border-image-source"];
const NO_ORIGIN = "the window reads the file itself, with no page whose origin or policy could matter: write the url() alone";

/** Colors, gradients and the images of a background. */
export const BACKGROUND_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["color-interpolation"],
      reason: "it is about the elements of an SVG, which WinUI draws as a file: write the color space in the gradient, linear-gradient(in oklab, red, blue)"
    },
    {
      names: ["color-interpolation-filters"],
      reason: "it is about SVG's <filter>, which WinUI has no element for: the functions of filter work in sRGB, as CSS has them"
    }
  ],
  values: [
    {
      properties: ["background", "background-attachment"],
      values: ["fixed"],
      reason: "no brush stays with the window while an element moves: put the image on the panel at the root of the window, and scroll over it"
    },
    {
      properties: ["background", "background-attachment"],
      values: ["local"],
      reason: "a ScrollViewer never moves its own Background: set the background on the panel inside it, which scrolls"
    },
    {
      properties: ["background", "background-clip"],
      values: ["border-area"],
      reason: "a border has a brush of its own: write border-image: linear-gradient(red, blue) 1"
    },
    {
      properties: IMAGES,
      values: ["cross-fade("],
      reason: "a brush draws one file as it is: put two <image> elements in a grid and set the opacity of the upper one"
    },
    {
      properties: IMAGES,
      values: ["element("],
      reason: "a brush draws no live element: write the element twice, or draw a picture of it on a <Canvas2D>"
    },
    {
      properties: IMAGES,
      values: ["filter("],
      reason: "a brush draws a file as it is: set filter on an <image> behind the content"
    },
    {
      properties: IMAGES,
      values: ["paint("],
      reason: "there is no paint worklet to ask: draw on a <Canvas2D> behind the content"
    },
    {
      properties: IMAGES,
      values: ["crossorigin(", "integrity(", "referrerpolicy("],
      reason: NO_ORIGIN
    },
    {
      properties: ["*"],
      values: ["currentcolor"],
      reason: "it is the color of the same element, which is not known here: write that color, or var(--text-fill-color-primary) for the color WinUI draws text with"
    }
  ]
};
