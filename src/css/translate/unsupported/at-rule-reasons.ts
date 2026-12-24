const NOT_IN_BROWSERS = "no browser has mixins yet: write the declarations in one class, and give the class to each element";

/** What to write instead of an at-rule the translation does not take. */
export const AT_RULE_REASONS: ReadonlyMap<string, string> = new Map([
  ["scope", "it is written out against the component's markup by the component build, not by a bare stylesheet"],
  ["namespace", "a component's markup has one kind of element, WinUI's, so there is no other namespace to select in"],
  ["page", "a window has no pages: print with PrintManager, whose PrintTaskOptions set the paper and the margins"],
  ["view-transition", "it is about going from one document to the next, and a window has one: name the elements with view-transition-name and start the transition from the script"],
  ["counter-style", "WinUI draws no list markers: write the marker as text beside the item"],
  ["font-palette-values", "WinUI draws a color font in its first palette and has no property for another: ship a font file with the colors wanted"],
  ["mixin", NOT_IN_BROWSERS],
  ["apply", NOT_IN_BROWSERS],
  ["contents", NOT_IN_BROWSERS],
  ["private", NOT_IN_BROWSERS]
]);
