import { winuiResources } from "./resource-table.ts";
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
