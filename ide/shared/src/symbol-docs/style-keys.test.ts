import assert from "node:assert/strict";
import { test } from "node:test";

import { winuiStyles } from "winui-svelte-ide/resources/resource-table.ts";
import { styleKeyLink } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { styleKeyDescription, styleKeySvg } from "winui-svelte-ide/symbol-docs/style-keys.ts";
import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

const GENERIC = /^The WinUI Style/u;

test("every style key has an icon, a description of its own and a page of the control it styles", () => {
  const lacking = winuiStyles().flatMap(style => {
    const description = styleKeyDescription({ name: style.name }) ?? "";
    const link = styleKeyLink({
      key: style.name,
      controlUrl: controlDocUrl
    });
    return [
      ...styleKeySvg({
        name: style.name,
        size: 16
      }) === undefined ? [`${style.name} has no icon`] : [],
      ...description === "" || GENERIC.test(description) ? [`${style.name} has no description`] : [],
      ...link.url === undefined ? [`${style.name} has no page`] : []
    ];
  });
  assert.deepEqual(lacking, []);
});

test("no two style keys share a description", () => {
  const descriptions = winuiStyles().map(style => styleKeyDescription({ name: style.name }));
  const repeated = descriptions.filter((description, index) => descriptions.indexOf(description) !== index);
  assert.deepEqual(repeated, []);
});

test("a button style draws its fill and a text style its sample, from the setters", () => {
  const accent = styleKeySvg({
    name: "AccentButtonStyle",
    size: 16
  }) ?? "";
  const body = styleKeySvg({
    name: "BodyTextBlockStyle",
    size: 16
  }) ?? "";
  assert.equal(accent.includes("<rect"), true);
  assert.equal(body.includes(">Aa</text>"), true);
});

test("a style key description speaks the words a function of the caller gives", () => {
  const description = styleKeyDescription({
    name: "AccentButtonStyle",
    words: name => `<${name}>`
  });
  assert.match(description ?? "", /<AccentButton>/u);
});
