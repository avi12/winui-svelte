import { resourceOfProperty, resourceSyntaxOf, winuiResources } from "./resource-table.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("every resource links to the Microsoft Learn page of its theme resources", () => {
  for (const resource of winuiResources()) {
    const urls = (resource.docs ?? []).map(link => link.url);
    assert.ok(urls.length >= 1, resource.name);
    assert.ok(urls.every(url => url.startsWith("https://learn.microsoft.com/")), resource.name);
    assert.ok(urls.some(url => url.endsWith("/xaml-theme-resources")), resource.name);
  }
});

test("every resource says what it is for and what its value is", () => {
  const lacking = winuiResources().filter(resource => {
    const hasValue = resource.value !== undefined || resource.light !== undefined || resource.dark !== undefined;
    return !hasValue || resource.description === "";
  });
  assert.deepEqual(lacking.map(resource => resource.name), []);
});

test("each resource declares the CSS syntax of what it stands for, an alias that of its target", () => {
  function syntaxOf(property: string) {
    return resourceSyntaxOf(resourceOfProperty(property) ?? { kind: "" });
  }

  assert.equal(syntaxOf("--control-corner-radius"), "<length>{1,4}");
  assert.equal(syntaxOf("--accent-button-background"), "<color>");
  assert.equal(syntaxOf("--button-padding"), "<length>{1,4}");
  const drawable = winuiResources().filter(resource => resource.light !== undefined || resource.kind === "Thickness" || resource.kind === "CornerRadius");
  assert.deepEqual(drawable.filter(resource => resourceSyntaxOf(resource) === undefined).map(resource => resource.name), []);
});
