import type { SyntaxSample } from "./sample.ts";

/** Syntax of regular expressions. */
export const expressionSamples: readonly SyntaxSample[] = [
  {
    name: "flags for a part of a regular expression",
    edition: 2025,
    proposals: ["RegExp Modifiers"],
    webFeatures: ["regexp"],
    code: "const result = [/^(?i:a)b$/.test(\"Ab\"), /^(?i:a)b$/.test(\"AB\"), /(?-i:a)b/i.test(\"aB\")].join();",
    result: "true,false,true"
  }, {
    name: "one name for groups that cannot both match",
    edition: 2025,
    proposals: ["Duplicate named capture groups", "RegExp named capture groups"],
    code: "const date = /(?<year>\\d{4})-\\d\\d|\\d\\d-(?<year>\\d{4})/;\nconst result = [date.exec(\"2027-01\").groups.year, date.exec(\"01-2028\").groups.year].join();",
    result: "2027,2028"
  }, {
    name: "sets of characters and of strings",
    edition: 2024,
    proposals: ["RegExp v flag with set notation + properties of strings", "RegExp Unicode Property Escapes"],
    code: "const result = [/^[\\p{L}--[a-z]]$/v.test(\"a\"), /^[\\p{L}--[a-z]]$/v.test(\"A\"), /^\\p{RGI_Emoji}$/v.test(\"\\u{1F469}\\u200D\\u{1F4BB}\"), /^\\p{Script=Hebrew}$/u.test(\"\\u05D0\")].join();",
    result: "false,true,true,true"
  }, {
    name: "where each group matched",
    edition: 2022,
    proposals: ["RegExp Match Indices"],
    code: "const result = /a(?<letter>.)/d.exec(\"xab\").indices.groups.letter.join();",
    result: "2,3"
  }, {
    name: "lookbehind and the dot that matches a new line",
    edition: 2018,
    proposals: ["RegExp Lookbehind Assertions", "s (dotAll) flag for regular expressions"],
    code: "const result = [\"$10 20\".match(/(?<=\\$)\\d+/)[0], /a.b/s.test(\"a\\nb\")].join();",
    result: "10,true"
  }
];
