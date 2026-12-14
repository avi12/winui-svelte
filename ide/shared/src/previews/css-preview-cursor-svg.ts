import { PICTURE_FONT } from "winui-svelte-ide/previews/picture-font.ts";
import { imageOf } from "./preview.ts";
import { webOnlySpelling } from "winui-svelte-ide/completions/css-ide-data.ts";
import { winuiValueSentence } from "winui-svelte-ide/symbol-docs/winui-values.ts";

const NAMESPACE = "http://www.w3.org/2000/svg";
const VIEW = 24;
const BIG_SIZE = 64;
const INLINE_SIZE = 14;
const STROKE = 1.6;
const DIAGONAL = 45;
const HALF = 12;
const NEUTRAL = "#888888";

// The arrow every pointer-with-a-mark shares, and the double arrow the sizing cursors turn
const ARROW = "M5 3 L5 19 L9.5 15 L12.5 21 L15 20 L12 14 L18 14 Z";
const VERTICAL = "M12 2 V22 M12 2 L8 6 M12 2 L16 6 M12 22 L8 18 M12 22 L16 18";

/** The WinUI cursor shapes (`InputSystemCursorShape` names and the two drag cursors) the previews can draw. */
const SHAPE_DRAWINGS = new Map<string, string>([
  ["Arrow", `<path d="${ARROW}" fill="currentColor"/>`],
  ["Hand", "<path d=\"M9 4 Q9 2 10.5 2 Q12 2 12 4 V10 Q12 9 13.5 9 Q15 9 15 10 Q15 9.5 16.5 9.5 Q18 9.5 18 11 V17 Q18 21 14 21 H11.5 Q9.5 21 8 19 L4.5 13.5 Q4 12 5.5 11.5 Q6.5 11.3 7 12 L9 14.5 Z\" fill=\"none\"/>"],
  ["IBeam", "<path d=\"M9 3 H15 M12 3 V21 M9 21 H15\"/>"],
  ["Wait", "<path d=\"M7 3 H17 M7 21 H17 M8 3 Q8 11 12 12 Q16 11 16 3 M8 21 Q8 13 12 12 Q16 13 16 21\" fill=\"none\"/>"],
  ["Help", `<path d="${ARROW}" fill="currentColor" transform="scale(0.75)"/><text x="13" y="22" ${PICTURE_FONT} font-size="13" font-weight="bold" fill="currentColor" stroke="none">?</text>`],
  ["DragCopy", `<path d="${ARROW}" fill="currentColor" transform="scale(0.85)"/><path d="M17 15 V21 M14 18 H20"/>`],
  ["DragLink", `<path d="${ARROW}" fill="currentColor" transform="scale(0.85)"/><path d="M14 21 Q16 16 21 18 M19 15.5 L21.3 18 L18.5 20" fill="none"/>`],
  ["UniversalNo", "<circle cx=\"12\" cy=\"12\" r=\"8\" fill=\"none\"/><path d=\"M6.3 6.3 L17.7 17.7\"/>"],
  ["UpArrow", "<path d=\"M12 3 L6 11 H10 V21 H14 V11 H18 Z\" fill=\"currentColor\"/>"],
  ["AppStarting", `<path d="${ARROW}" fill="currentColor" transform="scale(0.75)"/><path d="M14 13 H21 M14 22 H21 M15 13 Q15 17.5 17.5 17.5 Q20 17.5 20 13 M15 22 Q15 17.5 17.5 17.5 Q20 17.5 20 22"/>`],
  ["Pin", "<path d=\"M9 3 H15 M10 3 V10 L7 14 H17 L14 10 V3 M12 14 V21\" fill=\"none\"/>"],
  ["Person", "<circle cx=\"12\" cy=\"7\" r=\"3.5\" fill=\"none\"/><path d=\"M5 21 Q5 13 12 13 Q19 13 19 21\" fill=\"none\"/>"],
  ["Cross", "<path d=\"M12 2 V10 M12 14 V22 M2 12 H10 M14 12 H22\"/>"],
  ["SizeAll", `<path d="${VERTICAL} M2 12 H22 M2 12 L6 8 M2 12 L6 16 M22 12 L18 8 M22 12 L18 16"/>`],
  ["SizeNorthSouth", `<path d="${VERTICAL}"/>`],
  ["SizeWestEast", `<path d="${VERTICAL}" transform="rotate(90 ${HALF} ${HALF})"/>`],
  ["SizeNortheastSouthwest", `<path d="${VERTICAL}" transform="rotate(${DIAGONAL} ${HALF} ${HALF})"/>`],
  ["SizeNorthwestSoutheast", `<path d="${VERTICAL}" transform="rotate(-${DIAGONAL} ${HALF} ${HALF})"/>`]
]);

// The cursors the web shows and WinUI cannot, drawn so a row still previews what the keyword means on a web page
const MAGNIFIER = "<circle cx=\"10\" cy=\"10\" r=\"6.5\" fill=\"none\"/><path d=\"M15 15 L21 21\"/>";
const WEB_ONLY_DRAWINGS = new Map<string, string>([
  ["zoom-in", `${MAGNIFIER}<path d="M7 10 H13 M10 7 V13"/>`],
  ["zoom-out", `${MAGNIFIER}<path d="M7 10 H13"/>`],
  ["none", `<path d="${ARROW}" fill="none" stroke-dasharray="2 2"/><path d="M3 21 L21 3"/>`]
]);

// The keywords whose own cursor is not the WinUI shape they map to: `grabbing` is a closed fist though WinUI shows a hand
// for it, `progress` an arrow with an hourglass though WinUI waits. The row icon and the page picture both read this
const KEYWORD_DRAWINGS = new Map<string, string>([
  ["grab", "<path d=\"M7 12 V7 Q7 5.5 8.5 5.5 Q10 5.5 10 7 V4.5 Q10 3 11.5 3 Q13 3 13 4.5 V5 Q13 3.5 14.5 3.5 Q16 3.5 16 5 V6.5 Q16 5.5 17.5 5.5 Q19 5.5 19 7 V15 Q19 21 13 21 H11.5 Q9 21 7.5 19 L4.5 15 Q4 13.5 5.5 13 Q6.5 12.8 7 13.5 Z\"/>"],
  ["grabbing", "<rect x=\"5.5\" y=\"7.5\" width=\"3.4\" height=\"6.5\" rx=\"1.7\"/><rect x=\"8.9\" y=\"6.5\" width=\"3.4\" height=\"7.5\" rx=\"1.7\"/><rect x=\"12.3\" y=\"6.5\" width=\"3.4\" height=\"7.5\" rx=\"1.7\"/><rect x=\"15.7\" y=\"7.5\" width=\"3.4\" height=\"6.5\" rx=\"1.7\"/><path d=\"M5.5 11.5 V16 Q5.5 21 10.5 21 H14.5 Q19.1 21 19.1 16 V11.5 M5.5 16 Q9 14.5 12.5 16.5\"/>"],
  ["progress", SHAPE_DRAWINGS.get("AppStarting") ?? ""],
  ["context-menu", `<path d="${ARROW}" fill="currentColor" transform="scale(0.75)"/><path d="M13 14 H21 M13 18 H21 M13 22 H21"/>`],
  ["cell", "<path d=\"M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z\" fill=\"none\"/>"],
  ["vertical-text", "<path d=\"M3 9 V15 M3 12 H21 M21 9 V15\"/>"]
]);
const VENDOR_PREFIX = /^-(?:webkit|moz)-/u;

function drawingOf({ keyword, shape }: {
  keyword: string | undefined;
  shape: string;
}) {
  const own = keyword === undefined ? undefined : KEYWORD_DRAWINGS.get(keyword.replace(VENDOR_PREFIX, ""));
  if (own !== undefined) {
    return own;
  }

  const spells = webOnlySpelling(shape);
  return spells === undefined ? SHAPE_DRAWINGS.get(shape) : WEB_ONLY_DRAWINGS.get(spells);
}


function cursorSvg({ keyword, shape, size, foreground }: {
  keyword: string | undefined;
  shape: string;
  size: number;
  foreground: string;
}) {
  const drawing = drawingOf({
    keyword,
    shape
  });
  const hasNoDrawing = drawing === undefined;
  if (hasNoDrawing) {
    return undefined;
  }

  return `<svg xmlns="${NAMESPACE}" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}" color="${foreground}" `
    + `fill="none" stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;
}

/**
 * The cursor a WinUI shape shows, drawn large for a hover, in the editor's foreground color; undefined for a shape
 * with no drawing.
 */
export function cursorBigSvg({ keyword, shape, foreground = NEUTRAL }: {
  keyword?: string | undefined;
  shape: string;
  foreground?: string | undefined;
}) {
  return cursorSvg({
    keyword,
    shape,
    size: BIG_SIZE,
    foreground
  });
}

/** The same cursor small enough to sit in a line of code. */
export function cursorInlineSvg({ keyword, shape, foreground = NEUTRAL }: {
  keyword?: string | undefined;
  shape: string;
  foreground?: string | undefined;
}) {
  return cursorSvg({
    keyword,
    shape,
    size: INLINE_SIZE,
    foreground
  });
}

function cursorSentence({ keyword, shape }: {
  keyword: string;
  shape: string;
}) {
  const isWebOnly = webOnlySpelling(shape) !== undefined;
  if (isWebOnly) {
    return "Not available in WinUI: a web page shows this cursor, but no WinUI cursor shape matches it, so the stylesheet check reports it as an error.";
  }

  return winuiValueSentence({
    property: "cursor",
    value: keyword
  }) ?? `WinUI shows it as the ${shape} cursor.`;
}

/**
 * The markdown that previews a `cursor` keyword, for a hover and for a completion entry's documentation: the cursor
 * Windows shows, drawn large, and its name; undefined for a keyword whose shape has no drawing.
 */
export function cursorMarkdown({ keyword, shape, foreground }: {
  keyword: string;
  shape: string;
  foreground?: string | undefined;
}) {
  const svg = cursorBigSvg({
    keyword,
    shape,
    foreground
  });
  const hasNoDrawing = svg === undefined;
  if (hasNoDrawing) {
    return undefined;
  }

  return `${imageOf({
    svg,
    alt: keyword
  })}

**cursor: ${keyword}**

${cursorSentence({
  keyword,
  shape
})}`;
}
