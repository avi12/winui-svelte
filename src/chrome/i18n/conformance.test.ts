import "#src/state/test-support/svelte-runes.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { CATALOGS, DETECT_CASES, EXTENSION_ID, MESSAGE_CASES, UI_LANGUAGE_CASES } from "./conformance.cases.ts";

// The cases intellij-svelte and vscode-svelte pass as well (conformance.cases.ts is the same file in all three)

const { ChromeI18n } = await import("./chrome-i18n.ts");
const FILES = new Map([["app/manifest.json", JSON.stringify({ default_locale: "en" })]]);
for (const [folder, catalog] of Object.entries(CATALOGS)) {
  FILES.set(`app/_locales/${folder}/messages.json`, JSON.stringify(catalog));
}

function made(uiLanguage: string) {
  return new ChromeI18n({
    root: "app",
    extensionId: EXTENSION_ID,
    uiLanguage,
    readText: file => FILES.get(file.replaceAll("\\", "/"))
  });
}

for (const [title, locale, name, substitutions, expected] of MESSAGE_CASES) {
  test(`chrome.i18n conformance: ${title}`, () => {
    assert.equal(made(locale).getMessage(name, substitutions), expected);
  });
}

for (const [given, expected] of UI_LANGUAGE_CASES) {
  test(`chrome.i18n conformance: getUILanguage of ${given}`, async () => {
    const i18n = made(given);
    assert.equal(i18n.getUILanguage(), expected);
    assert.deepEqual(await i18n.getAcceptLanguages(), [expected]);
  });
}

for (const [text, language] of DETECT_CASES) {
  test(`chrome.i18n conformance: detectLanguage of ${language}`, async () => {
    assert.equal((await made("en").detectLanguage(text)).languages[0]?.language, language);
  });
}
