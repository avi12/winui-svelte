import assert from "node:assert/strict";
import { describe, it } from "node:test";

import raw from "../../../webstorm/src/main/resources/winui-ide-data.json" with { type: "json" };
import { enumLearnLink } from "winui-svelte-ide/symbol-docs/script-docs.ts";

import {
  cssPropertyLink,
  learnApiUrl,
  learnLink,
  styleKeyLink,
} from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

describe("the Microsoft Learn links", () => {
  it("builds an API page from a type and a member", () => {
    assert.equal(
      learnApiUrl({
        type: "Microsoft.UI.Xaml.Style",
        member: "BasedOn",
      }),
      "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.style.basedon",
    );
  });

  it("links only Microsoft's own pages", () => {
    assert.deepEqual(learnLink("https://github.com/avi12/winui-svelte/blob/main/API.md"), {});
    assert.deepEqual(learnLink(undefined), {});
    assert.ok(learnLink("https://learn.microsoft.com/windows/apps/x").url);
  });

  it("maps a -winui property to its WinUI member and leaves an unmapped property bare", () => {
    assert.match(cssPropertyLink("-winui-shadow-receiver").url ?? "", /themeshadow\.receivers$/u);
    assert.deepEqual(cssPropertyLink("margin"), {});
  });

  it("sends type ramp styles to typography and control styles to their control", () => {
    const controlUrl = controlDocUrl;
    assert.match(
      styleKeyLink({
        key: "TitleLargeTextBlockStyle",
        controlUrl,
      }).url ?? "",
      /typography$/u,
    );
    assert.match(
      styleKeyLink({
        key: "AccentButtonStyle",
        controlUrl,
      }).url ?? "",
      /controls\.button$/u,
    );
    assert.match(
      styleKeyLink({
        key: "DefaultAppBarButtonStyle",
        controlUrl,
      }).url ?? "",
      /controls\.appbarbutton$/u,
    );
    assert.match(
      styleKeyLink({
        key: "ExpanderHeaderDownStyle",
        controlUrl,
      }).url ?? "",
      /primitives\.togglebutton$/u,
    );
  });
});

describe("the cursor shape table", () => {
  it("only links shapes the Learn enum page lists", async () => {
    const { cursorShapes } = await import("winui-svelte-ide/completions/css-ide-data.ts");
    const links = await import("winui-svelte-ide/symbol-docs/learn-links.ts");
    const unlisted = [...cursorShapes().values()].filter(shape => !links.INPUT_SYSTEM_CURSOR_SHAPES.has(shape));
    assert.deepEqual([...new Set(unlisted)].sort(), ["DragCopy", "DragLink"]);
  });
});

describe("the audited pages", () => {
  it("drops a page that is gone and links only fonts the typography page names", async () => {
    const links = await import("winui-svelte-ide/symbol-docs/learn-links.ts");
    const fonts = await import("../../../../src/components/values/font-family-name.ts");
    assert.equal(links.learnUrl("https://microsoft.github.io/Win2D/WinUI3/html/P_Microsoft_Graphics_Canvas_UI_Xaml_CanvasAnimatedControl_SyncInterval.htm"), undefined);
    assert.deepEqual([...links.TYPOGRAPHY_FONTS].filter(name => !(name in fonts.SystemFont)), []);
  });
});

// A locale segment or a version query: the long form no link may take
const LONG_FORM = /learn\.microsoft\.com\/[a-z]{2}-[a-z]{2}\/|[?&]view=/u;
const SDK = "https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/";

describe("the links of a prop and its values", () => {
  it("links a Microsoft.UI.Xaml enum prop to its property page and its values to the enum's page", async () => {
    const { propLinks } = await import("winui-svelte-ide/symbol-docs/web-types-docs.ts");
    const links = propLinks({
      tag: "TextBlock",
      name: "textReadingOrder"
    });
    const expected = {
      prop: {
        url: `${SDK}microsoft.ui.xaml.controls.textblock.textreadingorder`,
        label: "TextBlock.TextReadingOrder"
      },
      value: {
        url: `${SDK}microsoft.ui.xaml.textreadingorder`,
        label: "TextReadingOrder"
      }
    };
    assert.deepEqual(links, expected);
  });

  it("links a Microsoft.UI.Xaml.Controls enum and sends a Windows.* enum to the UWP reference", async () => {
    const { propLinks } = await import("winui-svelte-ide/symbol-docs/web-types-docs.ts");
    const orientation = propLinks({
      tag: "StackPanel",
      name: "orientation"
    });
    const fontStyle = propLinks({
      tag: "TextBlock",
      name: "fontStyle"
    });
    assert.equal(orientation.value.url, `${SDK}microsoft.ui.xaml.controls.orientation`);
    assert.equal(fontStyle.value.url, "https://learn.microsoft.com/uwp/api/windows.ui.text.fontstyle");
  });
});

describe("the short link form", () => {
  it("never carries a locale or a version, in a built link or in the generated data", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const built = [
      learnApiUrl({ type: "Microsoft.UI.Xaml.TextReadingOrder" }),
      learnApiUrl({ type: "Windows.UI.Text.FontStyle" })
    ];
    const generated = ["../../../webstorm/src/main/resources/winui-ide-data.json", "../../../../web-types.json"]
      .map(file => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8"));
    assert.deepEqual([...built, ...generated].filter(text => LONG_FORM.test(text)), []);
  });
});

describe("closed sets", () => {
  it("every closed set has a page its values link to, and every member a description", () => {
    const lacking = raw.enums.filter(set => enumLearnLink(set.name).url === undefined || set.members.some(member => ("description" in member ? member.description : "") === ""));
    assert.deepEqual(lacking.map(set => set.name), []);
  });
});
