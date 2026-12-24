import type { PseudoClass } from "#src/css/parse/selectors/parts/compound.js";

// Why the pseudo-classes and pseudo-elements that style nothing in WinUI do
// so, each with what to write instead where there is something.

const VIEW_TRANSITION = "a connected animation flies a picture of the element that no rule can reach; time it with view-transition-name and the options of the transition";
const SHADOW_TREE = "a component has no shadow tree; its elements are styled by the component's own <style>, and a class passed to it styles the element it puts the class on";
const TIMED_TEXT = "WinUI has no timed text whose cues are past or to come; set a class from the player's position";
const TARGET = "a window has no address with a fragment that names an element; set a class on the element you go to";
const INTEREST = "WinUI shows no interest in an element beyond the pointer and the focus; use :hover or :focus-visible, or a tooltip";
const GENERATED = "WinUI has no generated content; write the element in the markup and style it";
const SCROLL_CONTROLS = "a scroll viewer makes no buttons or markers of its own; write a FlipView, a PipsPager or buttons that call changeView";
const SPELLING = "Windows draws the marks under a misspelled word itself; isSpellCheckEnabled turns them on and off";
const PICTURE_IN_PICTURE = "the whole window goes into the small overlay, never one element of it; write @media (display-mode: picture-in-picture)";
const SCROLL_BAR = "a scroll bar is drawn by its template; override the resources it reads, such as --scroll-bar-thumb-fill";

function reasons(entries: readonly (readonly [names: readonly string[], reason: string])[]) {
  return new Map(entries.flatMap(([names, reason]) => names.map(name => [name, reason] as const)));
}

// The pseudo-classes with no WinUI meaning, with the reason.
const PSEUDO_CLASS_REASONS: ReadonlyMap<string, string> = reasons([
  [["active-view-transition", "active-view-transition-type"], VIEW_TRANSITION],
  [["autofill", "-webkit-autofill"], "Windows fills in no field on its own, so no field is ever filled in"],
  [["default"], "no WinUI control says it is the default of its group; give it a class, and name a dialog's default button with its defaultButton"],
  [["future", "past", "current"], TIMED_TEXT],
  [["has-slotted", "host", "host-context"], SHADOW_TREE],
  [["interest-source", "interest-target"], INTEREST],
  [["modal"], "a ContentDialog is always modal and lives outside the component's tree; style its content by class, and what is behind it with --content-dialog-smoke-fill"],
  [["navigation-source"], TARGET],
  [["picture-in-picture"], PICTURE_IN_PICTURE],
  [["seeking"], "a MediaPlayer says when a seek is over, never that one began; set a class when you set its position"],
  [["stalled"], "a MediaPlayer reports that it waits for data, not that the data stopped coming; use :buffering"],
  [["state"], "the custom states of a WinUI control are the visual states of its template; set a class on it instead"],
  [["target", "target-after", "target-before", "target-current", "target-within"], TARGET],
  [["visited"], "Windows keeps no history of the links an app opened; remember them and set a class"],
  [["volume-locked"], "Windows never keeps an app from setting its player's volume, so no player is ever in that state"],
  [["xr-overlay"], "WinUI draws no overlay in extended reality"],
  [["left", "right", "first", "blank"], "a window has no pages"],
  [["local-link"], "a window has no address for a link to be compared with"],
  [["global"], "it reaches elements other components write, whose surroundings this file does not know; write it alone, with a type, classes and states"]
]);

// The pseudo-elements with no WinUI meaning, with the reason.
const PSEUDO_ELEMENT_REASONS: ReadonlyMap<string, string> = reasons([
  [["before", "after"], GENERATED],
  [["backdrop"], "what is behind a dialog is drawn by the dialog; override the color it reads, --content-dialog-smoke-fill"],
  [["checkmark"], "the check mark is drawn by the control's template; override the resources it reads, such as --check-box-check-glyph-foreground-checked"],
  [["column"], "WinUI has no columns to flow content into"],
  [["cue"], "a media player's captions are drawn by Windows, in the style the user chose in its settings"],
  [["details-content"], "an Expander draws its content area from resources; override them, such as --expander-content-background, or style the content by class"],
  [["field-content"], "what is typed is styled by the rule of the control itself"],
  [["file-selector-button"], "WinUI has no file field; write a Button that opens a file picker"],
  [["first-letter", "first-line"], "WinUI styles no part of a text by its place; put the letters in a <run> with a class of its own"],
  [["grammar-error", "spelling-error"], SPELLING],
  [["highlight"], "a rule cannot name ranges of a text; add TextHighlighters to the text block's textHighlighters"],
  [["interest-button"], INTEREST],
  [["marker"], "WinUI has no list markers; write the bullet as an element"],
  [["part", "slotted"], SHADOW_TREE],
  [["picker"], "the list a ComboBox opens is drawn by its template; override the resources it reads, such as --combo-box-drop-down-background"],
  [["picker-icon"], "the arrow of a ComboBox is drawn by its template; override the resource it reads, --combo-box-drop-down-glyph-foreground"],
  [["scroll-button", "scroll-marker", "scroll-marker-group"], SCROLL_CONTROLS],
  [["target-text"], TARGET],
  [["view-transition", "view-transition-group", "view-transition-group-children", "view-transition-image-pair", "view-transition-new", "view-transition-old"], VIEW_TRANSITION],
  [["-webkit-scrollbar", "-webkit-scrollbar-thumb", "-webkit-scrollbar-track", "-webkit-scrollbar-button", "-webkit-scrollbar-corner"], SCROLL_BAR]
]);

/** The parts of an element a rule can style: what a field says while it is empty, and selected text. */
export const StyledPart = {
  PLACEHOLDER: "placeholder",
  SELECTION: "selection"
} as const;

const STYLED_PARTS: ReadonlySet<string> = new Set(Object.values(StyledPart));
// What a message says of a pseudo-class or pseudo-element nobody has written a reason for.
const UNKNOWN = "has no WinUI meaning in a selector";
// The pseudo-classes the build answers from a component's markup.
const MARKUP_NAMES: ReadonlySet<string> = new Set([
  "first-child",
  "last-child",
  "only-child",
  "nth-child",
  "nth-last-child",
  "first-of-type",
  "last-of-type",
  "only-of-type",
  "nth-of-type",
  "nth-last-of-type",
  "empty",
  "has",
  "link",
  "any-link",
  "heading"
]);

/** Why a selector is only answered in a component: what follows its name in a message. */
export const MARKUP_ONLY = "is matched against a component's markup, which a stylesheet file has none of: write it in the component's own <style>, or give the element a class";

/** Whether a component's markup answers a pseudo-class, where a stylesheet file has none. */
export function isAnsweredByMarkup({ name }: PseudoClass) {
  return MARKUP_NAMES.has(name);
}

/** What to tell an author of a selector `:is()` or `:where()` leaves out. */
export function leftOutText({ selector, name, problem }: {
  selector: string;
  name: string;
  problem: string;
}) {
  return `"${selector}" is left out of :${name}(), as CSS leaves out what it does not know: ${problem}`;
}

/** What to tell an author of a pseudo-class no rule can ask for. */
export function pseudoClassProblem({ name }: PseudoClass) {
  if (MARKUP_NAMES.has(name)) {
    return `:${name} ${MARKUP_ONLY}`;
  }

  const reason = PSEUDO_CLASS_REASONS.get(name);
  return reason === undefined ? `:${name} ${UNKNOWN}` : `:${name} has no WinUI meaning (${reason})`;
}

/** What to tell an author of a pseudo-element no rule can style; null for the ones WinUI has a part for. */
export function pseudoElementProblem({ name }: PseudoClass) {
  if (STYLED_PARTS.has(name)) {
    return null;
  }

  const reason = PSEUDO_ELEMENT_REASONS.get(name);
  return reason === undefined ? `::${name} ${UNKNOWN}` : `::${name} has no WinUI meaning (${reason})`;
}
