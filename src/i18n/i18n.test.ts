import "#src/state/test-support/svelte-runes.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { createI18n } = await import("./i18n.svelte.ts");
const { flushSync } = await import("svelte");
const { track } = await import("#src/state/test-support/track.svelte.js");

const messages = {
  en: {
    hello: "Hello, {name}",
    "items.one": "{count} item",
    "items.other": "{count} items",
    onlyEnglish: "English only"
  },
  "fr-CA": {
    hello: "Salut, {name}"
  },
  fr: {
    hello: "Bonjour, {name}",
    "items.one": "{count} article",
    "items.other": "{count} articles"
  },
  he: {
    hello: "Shalom, {name}"
  }
};

test("interpolates names and keeps an unknown parameter as written", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.t("hello", { name: "Ann" }), "Hello, Ann");
  assert.equal(i18n.t("hello"), "Hello, {name}");
});

test("picks the plural variant for a count", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.t("items", { count: 1 }), "1 item");
  assert.equal(i18n.t("items", { count: 3 }), "3 items");
  i18n.locale = "fr";
  assert.equal(i18n.t("items", { count: 0 }), "0 article");
});

test("falls back from the region to the language, then to the key", () => {
  const i18n = createI18n({
    locale: "fr-CA",
    messages
  });
  assert.equal(i18n.t("hello", { name: "A" }), "Salut, A");
  assert.equal(i18n.t("items", { count: 2 }), "2 articles");
  assert.equal(i18n.t("onlyEnglish"), "English only");
  assert.equal(i18n.t("missing"), "missing");
});

test("a locale without a catalog resolves to the default locale", () => {
  const i18n = createI18n({
    locale: "ja-JP",
    defaultLocale: "fr",
    messages
  });
  assert.equal(i18n.t("hello", { name: "A" }), "Bonjour, A");
  const first = createI18n({
    locale: "ja",
    messages
  });
  assert.equal(first.t("hello", { name: "A" }), "Hello, A");
});

test("assigning an unknown locale at run time falls back and re-renders", () => {
  const i18n = createI18n({
    locale: "fr",
    messages
  });
  const tracked = track(() => i18n.t("hello", { name: "A" }));
  i18n.locale = "ja";
  flushSync();
  assert.deepEqual(tracked.values, ["Bonjour, A", "Hello, A"]);
  tracked.stop();
});

test("flow direction follows the locale", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.flowDirection, "LeftToRight");
  i18n.locale = "he";
  assert.equal(i18n.flowDirection, "RightToLeft");
});

test("a bound read updates when the locale changes", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  const tracked = track(() => i18n.t("hello", { name: "A" }));
  i18n.locale = "fr";
  flushSync();
  assert.deepEqual(tracked.values, ["Hello, A", "Bonjour, A"]);
  tracked.stop();
});

test("a malformed catalog is rejected", () => {
  assert.throws(() => createI18n({
    locale: "en",
    messages: {
      en: {
        hello: 3
      }
    } as never
  }));
});

test("the system locale is the default", () => {
  const i18n = createI18n({ messages });
  assert.equal(i18n.locale, new Intl.DateTimeFormat().resolvedOptions().locale);
});

test("loads a _locales folder lazily, with $1, placeholders and the manifest default", () => {
  const read: string[] = [];
  const files = new Map([
    ["app/manifest.json", "{\"default_locale\": \"en\"}"],
    ["app/_locales/en/messages.json", JSON.stringify({
      greet: {
        message: "Hi $1, $COUNT$ items, $$",
        placeholders: {
          count: {
            content: "$2"
          }
        }
      },
      only: {
        message: "English only"
      }
    })],
    ["app/_locales/fr_CA/messages.json", JSON.stringify({
      greet: {
        message: "Salut $1"
      }
    })]
  ]);
  const i18n = createI18n({
    locale: "fr-CA",
    folder: "app/_locales",
    readText(file) {
      read.push(file);
      return files.get(file.replaceAll("\\", "/"));
    }
  });
  assert.equal(i18n.t("greet", ["Ann", "3"]), "Salut Ann");
  assert.equal(i18n.t("only"), "English only");
  assert.equal(i18n.has("nope"), false);
  i18n.locale = "en";
  assert.equal(i18n.t("greet", ["Ann", "3"]), "Hi Ann, 3 items, $");
  assert.ok(!read.some(file => file.includes("de")));
});
