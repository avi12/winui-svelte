import assert from "node:assert/strict";
import { test } from "node:test";

import { escapeHtml, markdownToHtml } from "#src/language/markdown-html.ts";

test("a paragraph, bold text and code become HTML", () => {
  assert.equal(markdownToHtml("**Save** `U+E74E`"), "<p><b>Save</b> <code>U+E74E</code></p>");
});

test("a blank line starts a new paragraph and a rule is a rule", () => {
  assert.equal(markdownToHtml("one\n\n---\n\ntwo"), "<p>one</p><hr><p>two</p>");
});

test("a data URI image becomes an img element", () => {
  assert.equal(
    markdownToHtml("![Save](data:image/svg+xml;base64,AAAA)"),
    '<p><img src="data:image/svg+xml;base64,AAAA" alt="Save"></p>'
  );
});

test("text that looks like markup is shown as text", () => {
  assert.equal(markdownToHtml('a <b> & "c"'), "<p>a &lt;b&gt; &amp; &quot;c&quot;</p>");
  assert.equal(escapeHtml('<>&"'), "&lt;&gt;&amp;&quot;");
});

test("a line break inside a paragraph stays one", () => {
  assert.equal(markdownToHtml("a\nb"), "<p>a<br>b</p>");
});

test("an https link becomes an anchor, and any other scheme stays text", () => {
  assert.equal(
    markdownToHtml("[MDN Reference](https://developer.mozilla.org/docs/Web/CSS/cursor)"),
    '<p><a href="https://developer.mozilla.org/docs/Web/CSS/cursor">MDN Reference</a></p>'
  );
  assert.equal(markdownToHtml("[x](javascript:alert(1))"), "<p>[x](javascript:alert(1))</p>");
});

test("an SVG picture carries its own size on the tag, so the popup is laid out around it before it loads", () => {
  function encode(svg: string) {
    return Buffer.from(svg).toString("base64");
  }
  const cursor = encode('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24"></svg>');
  assert.equal(
    markdownToHtml(`![move](data:image/svg+xml;base64,${cursor})\n\n**move**`),
    `<p><img src="data:image/svg+xml;base64,${cursor}" width="64" height="64" alt="move"></p><p><b>move</b></p>`
  );
  const sample = encode('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="40"><text/></svg>');
  assert.match(markdownToHtml(`![f](data:image/svg+xml;base64,${sample})`), /width="320" height="20"/u);
  assert.match(markdownToHtml("![p](data:image/png;base64,AAAA)"), /<img src="data:image\/png;base64,AAAA" alt="p">/u);
});
