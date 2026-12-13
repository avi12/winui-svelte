import { imageOf } from "./preview.ts";

// How each `-winui-shadow` mode draws the shadow of a `box-shadow`: a ThemeShadow, whose depth is the blur and which
// follows the theme, or a Composition DropShadow, which keeps the color, offsets, blur and spread of the declaration

const NAMESPACE = "http://www.w3.org/2000/svg";
const VIEW = 48;
const BIG_SIZE = 72;
const BOX = "<rect x=\"11\" y=\"9\" width=\"26\" height=\"26\" rx=\"3\" fill=\"#ffffff\" stroke=\"#888888\" stroke-width=\"1.4\"/>";

/** The `-winui-shadow` modes, each with the picture that says how it draws, and the sentence that says what it does. */
const MODES = new Map([
  ["theme", {
    drawing: `<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2"/></filter></defs><rect x="11" y="13" width="26" height="28" rx="6" fill="#000000" fill-opacity="0.35" filter="url(#b)"/>${BOX}<path d="M42 14 V38 M40 16 L42 14 L44 16 M40 36 L42 38 L44 36" fill="none" stroke="#0078d4" stroke-width="1.2" stroke-linecap="round"/>`,
    sentence: "A ThemeShadow: a soft shadow straight below the element, as deep as the blur, in the color of the theme."
  }],
  ["composition", {
    drawing: `<rect x="17" y="17" width="26" height="26" rx="3" fill="#c42b1c" fill-opacity="0.55"/>${BOX}<path d="M37 35 L43 43" fill="none" stroke="#c42b1c" stroke-width="1.2" stroke-dasharray="1.5 1.5"/>`,
    sentence: "A Composition DropShadow: keeps the color, offset, blur and spread of the box-shadow, and is cut out under the element."
  }]
]);

/** The picture of a `-winui-shadow` mode at a size, or undefined for a word that is not a mode. */
export function shadowModeSvg({ mode, size }: {
  mode: string;
  size: number;
}) {
  const drawing = MODES.get(mode)?.drawing;
  return drawing === undefined ? undefined : `<svg xmlns="${NAMESPACE}" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}">${drawing}</svg>`;
}

/** The markdown of a `-winui-shadow` mode: its picture large, its name and what it does; undefined for another word. */
export function shadowModeMarkdown(mode: string) {
  const svg = shadowModeSvg({
    mode,
    size: BIG_SIZE
  });
  const sentence = MODES.get(mode)?.sentence;
  return svg === undefined || sentence === undefined ? undefined : `${imageOf({
    svg,
    alt: mode
  })}\n\n**-winui-shadow: ${mode}**\n\n${sentence}`;
}
