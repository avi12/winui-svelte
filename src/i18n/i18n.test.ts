import "#src/state/test-support/svelte-runes.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { createI18n, flowDirectionOf } = await import("./i18n.svelte.ts");
const { flushSync } = await import("svelte");
const { track } = await import("#src/state/test-support/track.svelte.js");

const messages = {
  en: {
    hello: "Hello, {name}",
    items: "{count, plural, =0 {No items} one {# item} other {# items}}",
    onlyEnglish: "English only"
  },
  "fr-CA": {
    hello: "Salut, {name}"
  },
  fr: {
    hello: "Bonjour, {name}",
    items: "{count, plural, one {# article} other {# articles}}"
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

test("picks plural branches, exact matches first", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.t("items", { count: 0 }), "No items");
  assert.equal(i18n.t("items", { count: 1 }), "1 item");
  assert.equal(i18n.t("items", { count: 1200 }), "1,200 items");
  i18n.locale = "fr";
  assert.equal(i18n.t("items", { count: 0 }), "0 article");
});

test("falls back from the region to the language to the fallback locale", () => {
  const i18n = createI18n({
    locale: "fr-CA",
    fallbackLocale: "en",
    messages
  });
  assert.equal(i18n.t("hello", { name: "A" }), "Salut, A");
  assert.equal(i18n.t("items", { count: 2 }), "2 articles");
  assert.equal(i18n.t("onlyEnglish"), "English only");
  assert.equal(i18n.t("missing"), "missing");
});

test("direction and flow direction follow the locale", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.direction, "ltr");
  i18n.locale = "he";
  assert.equal(i18n.direction, "rtl");
  assert.equal(i18n.flowDirection, "RightToLeft");
  assert.equal(flowDirectionOf("ltr"), "LeftToRight");
});

test("format reads the current locale", () => {
  const i18n = createI18n({
    locale: "en",
    messages
  });
  assert.equal(i18n.format.number(1234.5), "1,234.5");
  assert.equal(i18n.format.list(["a", "b", "c"]), "a, b, and c");
  const ago = i18n.format.relativeTime({
    value: -1,
    unit: "day"
  });
  assert.equal(ago, "1 day ago");
  const date = i18n.format.date(Date.UTC(2020, 0, 2), {
    timeZone: "UTC"
  });
  assert.equal(date, "1/2/2020");
  i18n.locale = "de";
  assert.equal(i18n.format.number(1234.5), "1.234,5");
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
