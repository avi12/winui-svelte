import { resources } from "#src/css/translate/properties/test-support/fixtures.js";
import { formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function translate(css: string) {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css,
    resources
  });
  return {
    dictionaries: sheet.rules.flatMap(({ resourcesXaml }) => resourcesXaml ?? []),
    declared: sheet.rules.flatMap(({ declarations }) => declarations.map(({ property }) => property)),
    errors: diagnostics.map(formatDiagnostic)
  };
}

function colorOf({ dictionary, key }: {
  dictionary: string | undefined;
  key: string;
}) {
  return new RegExp(`<Color x:Key="${key}">(#[0-9A-F]+)</Color>`, "u").exec(dictionary ?? "")?.[1];
}

test("accent-color is the accent resources of the element, for the light and the dark theme", () => {
  const { dictionaries, declared, errors } = translate(".a { accent-color: #c42b1c; opacity: 0.5 }");
  assert.deepEqual(errors, []);
  assert.deepEqual(declared, ["opacity"]);
  assert.deepEqual(dictionaries.map(xaml => /<ResourceDictionary x:Key="(\w+)">/u.exec(xaml)?.[1]), ["Light", "Dark"]);
  for (const dictionary of dictionaries) {
    assert.doesNotMatch(dictionary, /HighContrast/u, "high contrast keeps the user's colors");
    const colors = ["AccentFillColorDefault", "AccentFillColorSecondary", "AccentFillColorTertiary", "TextOnAccentFillColorPrimary"].map(key => colorOf({
      dictionary,
      key
    }));
    assert.deepEqual(colors, ["#C42B1C", "#E6C42B1C", "#CCC42B1C", "#FFFFFF"]);
    // What the templates read: a check box, a slider, a radio button, a toggle.
    assert.match(dictionary, /<StaticResource x:Key="CheckBoxCheckBackgroundFillChecked" ResourceKey="AccentFillColorDefaultBrush"\/>/u);
    assert.match(dictionary, /<StaticResource x:Key="SliderTrackValueFillPointerOver" ResourceKey="AccentFillColorSecondaryBrush"\/>/u);
    assert.match(dictionary, /<StaticResource x:Key="CheckBoxCheckGlyphForegroundChecked" ResourceKey="TextOnAccentFillColorPrimaryBrush"\/>/u);
  }
});

test("a light accent has black drawn on it, and light-dark() gives each theme its own", () => {
  const { dictionaries, errors } = translate(".a { accent-color: light-dark(#c42b1c, #ffe000) }");
  assert.deepEqual(errors, []);
  const drawn = dictionaries.map(dictionary => [
    colorOf({
      dictionary,
      key: "AccentFillColorDefault"
    }),
    colorOf({
      dictionary,
      key: "TextOnAccentFillColorPrimary"
    })
  ]);
  assert.deepEqual(drawn, [["#C42B1C", "#FFFFFF"], ["#FFE000", "#000000"]]);
});

test("a custom property is the accent in every state, and currentcolor is the color of the rule", () => {
  const variable = translate(":root { --brand: #00aaff }\n.a { accent-color: var(--brand) }");
  assert.deepEqual(variable.errors, []);
  assert.equal(
    colorOf({
    dictionary: variable.dictionaries[0],
    key: "AccentFillColorSecondary"
  }), "#00AAFF"
  );
  const own = translate(".a { color: #00aaff; accent-color: currentColor }");
  assert.deepEqual(own.errors, []);
  assert.equal(
    colorOf({
    dictionary: own.dictionaries[0],
    key: "AccentFillColorDefault"
  }), "#00AAFF"
  );
});

test("auto sets nothing, and an accent of a state says when a control reads it", () => {
  assert.deepEqual(translate(".a { accent-color: auto }"), {
    dictionaries: [],
    declared: [],
    errors: []
  });
  assert.match(translate(".a:hover { accent-color: red }").errors.join(), /accent-color has no WinUI meaning \(a control reads its accent once/u);
});
