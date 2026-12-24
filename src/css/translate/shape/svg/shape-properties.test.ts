import { computeDeclarations, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { shapeGroups } from "./shape-properties.ts";
import { formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

function lower({ elementType, declarations }: {
  elementType: string;
  declarations: string;
}) {
  const translation = translateStyleSheet({
    file: "t.svelte",
    css: `${elementType}.t { ${declarations} }`,
    resources
  });
  const rule = translation.sheet.rules[0];
  const errors = translation.diagnostics.map(formatDiagnostic);
  const isRuleMissing = rule === undefined;
  if (isRuleMissing) {
    return {
      setters: [],
      errors
    };
  }

  const lowered = lowerDeclarations({
    extraGroups: shapeGroups(),
    computed: computeDeclarations({
      matched: [rule],
      inline: []
    }),
    options: {
      elementType,
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      report(diagnostic) {
        errors.push(diagnostic.message);
      }
    }
  });
  return {
    // What the Style holds, then what each shape is given for itself
    setters: [
      ...lowered.setters.map(entry => [entry.property, entry.kind === "setter" ? entry.value : entry.xaml]),
      ...lowered.writes.map(({ target, value }) => [target, value])
    ],
    errors
  };
}

const rows: [string, string, string, string[][]][] = [
  ["fill is a brush", "rectangle", "fill: #0af", [["Fill", "#00AAFF"]]],
  ["fill from a WinUI brush", "rectangle", "fill: var(--accent-fill-color-default)", [["Fill", "{ThemeResource AccentFillColorDefaultBrush}"]]],
  ["fill none is no brush, so the inside is not hit", "ellipse", "fill: none", [["Fill", "{x:Null}"]]],
  ["dashes are multiples of the thickness", "rectangle", "stroke-width: 2px; stroke-dasharray: 8px 4px", [
    ["StrokeThickness", "2"],
    ["StrokeDashArray", "4,2"]
  ]],
  ["dashes with commas and no stroke-width", "line", "stroke-dasharray: 5px, 3px, 1px", [["StrokeDashArray", "5,3,1"]]],
  ["dasharray none clears the dashes", "line", "stroke-dasharray: none", [["StrokeDashArray", ""]]],
  ["dashoffset is a multiple of the thickness", "line", "stroke-width: 4px; stroke-dashoffset: 6px", [
    ["StrokeThickness", "4"],
    ["StrokeDashOffset", "1.5"]
  ]],
  ["linecap butt caps both ends flat", "line", "stroke-linecap: butt", [
    ["StrokeStartLineCap", "Flat"],
    ["StrokeEndLineCap", "Flat"],
    ["StrokeDashCap", "Flat"]
  ]],
  ["linecap round", "line", "stroke-linecap: round", [
    ["StrokeStartLineCap", "Round"],
    ["StrokeEndLineCap", "Round"],
    ["StrokeDashCap", "Round"]
  ]],
  ["linecap square", "line", "stroke-linecap: square", [
    ["StrokeStartLineCap", "Square"],
    ["StrokeEndLineCap", "Square"],
    ["StrokeDashCap", "Square"]
  ]],
  ["linejoin miter", "polyline", "stroke-linejoin: miter", [["StrokeLineJoin", "Miter"]]],
  ["linejoin bevel", "polyline", "stroke-linejoin: bevel", [["StrokeLineJoin", "Bevel"]]],
  ["linejoin round", "polyline", "stroke-linejoin: round", [["StrokeLineJoin", "Round"]]],
  ["miterlimit", "polygon", "stroke-miterlimit: 4", [["StrokeMiterLimit", "4"]]],
  ["fill-opacity goes into the color", "rectangle", "fill: #0af; fill-opacity: 0.5", [["Fill", "#8000AAFF"]]],
  ["fill-opacity multiplies the color's own alpha", "rectangle", "fill: rgba(0, 0, 0, 0.5); fill-opacity: 0.5", [["Fill", "#40000000"]]],
  ["fill-opacity of one changes nothing", "rectangle", "fill: red; fill-opacity: 1", [["Fill", "#FF0000"]]],
  ["stroke-opacity goes into the stroke's color", "line", "stroke: red; stroke-opacity: 0.2", [["Stroke", "#33FF0000"]]],
  ["a theme color fades in a brush of its own", "rectangle", "fill: var(--layer-fill-color-default); fill-opacity: 0.4", [
    ["Fill", "<SolidColorBrush Color=\"{ThemeResource LayerFillColorDefault}\" Opacity=\"0.4\"/>"]
  ]]
];

for (const [name, elementType, declarations, expected] of rows) {
  test(name, () => {
    const result = lower({
      elementType,
      declarations
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.setters, expected);
  });
}

const failures: [string, string, RegExp][] = [
  ["stroke-linecap: triangle", "line", /one of butt, round, square/u],
  ["stroke-linejoin: arcs", "polyline", /one of miter, bevel, round/u],
  ["stroke-miterlimit: 0.5", "polygon", /at least 1/u],
  ["stroke-dasharray: 4px -2px", "line", /not negative/u],
  ["fill-opacity: 1.5", "rectangle", /a number from 0 to 1/u],
  ["fill: var(--accent-fill-color-default); fill-opacity: 0.5", "rectangle", /no color a brush can fade/u],
  ["fill-opacity: 0.5", "rectangle", /fades the color fill gives in CSS/u]
];

for (const [declarations, elementType, pattern] of failures) {
  test(`${declarations} is an error`, () => {
    const result = lower({
      elementType,
      declarations
    });
    assert.match(result.errors.join("\n"), pattern);
  });
}
