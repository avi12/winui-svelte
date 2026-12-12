import { themeSwatches } from "./winui-swatches.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The slice of generic.xaml's shape that the swatches read: the dictionaries
// are indented eight spaces, the resources twelve.
const XAML = `
        <ResourceDictionary x:Key="Default">
            <Color x:Key="CardBackground">#0DFFFFFF</Color>
            <Color x:Key="Critical">#FF99A4</Color>
            <SolidColorBrush x:Key="CardBackgroundBrush" Color="{StaticResource CardBackground}" />
            <SolidColorBrush x:Key="AccentBrush" Color="{ThemeResource SystemAccentColorLight2}" />
            <SolidColorBrush x:Key="FadedBrush" Color="#FF000000" Opacity="0.5" />
            <StaticResource x:Key="CardAlias" ResourceKey="CardBackgroundBrush" />
            <StaticResource x:Key="AccentAlias" ResourceKey="AccentBrush" />
            <AcrylicBrush x:Key="Glass" TintColor="#2C2C2C" TintOpacity="0.15" FallbackColor="#1C1C1C" />
            <StaticResource x:Key="LoopA" ResourceKey="LoopB" />
            <StaticResource x:Key="LoopB" ResourceKey="LoopA" />
            <LinearGradientBrush x:Key="EdgeBrush" StartPoint="0,0" EndPoint="0,3">
                <LinearGradientBrush.GradientStops>
                    <GradientStop Offset="0.33" Color="{StaticResource Critical}" />
                    <GradientStop Offset="1.0" Color="#FF000000" />
                </LinearGradientBrush.GradientStops>
            </LinearGradientBrush>
        </ResourceDictionary>
        <ResourceDictionary x:Key="HighContrast">
            <Color x:Key="CardBackground">#FF0000</Color>
        </ResourceDictionary>
        <ResourceDictionary x:Key="Light">
            <Color x:Key="CardBackground">#B3FFFFFF</Color>
            <Color x:Key="Critical">#C42B1C</Color>
            <Color x:Key="Clear">Transparent</Color>
            <SolidColorBrush x:Key="CardBackgroundBrush" Color="{StaticResource CardBackground}" />
        </ResourceDictionary>
`;

test("a color reads as CSS in the light and the dark theme", () => {
  const swatches = themeSwatches(XAML);
  assert.deepEqual(swatches.get("CardBackground"), ["#ffffffb3", "#ffffff0d"]);
  assert.deepEqual(swatches.get("Critical"), ["#c42b1c", "#ff99a4"]);
  assert.deepEqual(swatches.get("Clear"), ["transparent", null]);
});

test("a brush and an alias take the color they point at, with the chain that led there", () => {
  const swatches = themeSwatches(XAML);
  assert.deepEqual(swatches.get("CardBackgroundBrush")?.slice(0, 2), ["#ffffffb3", "#ffffff0d"]);
  assert.deepEqual(swatches.get("CardAlias")?.slice(0, 2), [null, "#ffffff0d"]);
  assert.deepEqual(swatches.get("CardAlias")?.[2], { chain: ["CardAlias", "CardBackgroundBrush", "CardBackground"] });
});

test("a color that follows the accent shows Windows' default accent, marked as such, through an alias too", () => {
  const swatches = themeSwatches(XAML);
  assert.deepEqual(swatches.get("AccentAlias"), [
    null,
    "#76b9ed",
    {
       chain: ["AccentAlias", "AccentBrush", "SystemAccentColorLight2"],
       isAccent: true 
    }
  ]);
});

test("a brush with an opacity folds it into the alpha", () => {
  assert.deepEqual(themeSwatches(XAML).get("FadedBrush"), [null, "#00000080"]);
});

test("an acrylic brush shows its fallback color, marked as acrylic", () => {
  assert.deepEqual(themeSwatches(XAML).get("Glass"), [null, "#1c1c1c", {
     chain: ["Glass"],
     isAcrylic: true 
  }]);
});

test("a gradient brush keeps its stops", () => {
  assert.deepEqual(themeSwatches(XAML).get("EdgeBrush")?.[2]?.stops, [["#ff99a4", "#000000"], ["#ff99a4", "#000000"]]);
});

test("aliases that point at each other end with no swatch instead of looping", () => {
  assert.equal(themeSwatches(XAML).has("LoopA"), false);
});

test("the high contrast theme gets no swatch", () => {
  assert.equal(themeSwatches(XAML).get("CardBackground")?.includes("#ff0000"), false);
});
