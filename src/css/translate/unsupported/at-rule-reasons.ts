/** What to write instead of an at-rule the translation does not take. */
export const AT_RULE_REASONS: ReadonlyMap<string, string> = new Map([
  ["scope", "it is written out against the component's markup by the component build, not by a bare stylesheet"],
  ["supports", "WinUI supports exactly what this translator accepts; write the rules without the condition"],
  ["keyframes", "use transition on opacity, translate, scale or rotate"],
  ["import", "import the component or its stylesheet from the script"]
]);
