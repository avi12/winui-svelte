import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { docLinks } from "#src/hover/doc-link.ts";

describe("docLinks", () => {
  it("shows MDN and the WinUI page of a mapped cursor, MDN first", () => {
    const links = docLinks({
       subject: {
       domain: "css",
       name: "move",
       parent: "cursor" 
    } 
    });
    assert.deepEqual(links.map(link => link.label), ["MDN: cursor", "WinUI: InputSystemCursorShape.SizeAll"]);
  });

  it("shows only MDN for a drag cursor and for a value WinUI does not name", () => {
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "copy",
       parent: "cursor" 
    } 
    }).map(link => link.label), ["MDN: cursor"]
    );
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "sticky",
       parent: "position" 
    } 
    }).map(link => link.label), ["MDN: position sticky"]
    );
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "flex",
       parent: "display" 
    } 
    }).map(link => link.label), ["MDN: display flex", "WinUI: Visibility.Visible"]
    );
  });

  it("gives a -winui property no MDN link", () => {
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "x",
       parent: "-winui-shadow" 
    } 
    }), []
    );
  });
});

describe("docLinks of the library's own symbols", () => {
  it("links the WinUI page of -winui-based-on and of a style key it takes", () => {
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "-winui-based-on" 
    } 
    }).map(link => link.label), ["Style.BasedOn"]
    );
    assert.deepEqual(
      docLinks({
       subject: {
       domain: "css",
       name: "BodyTextBlockStyle",
       parent: "-winui-based-on" 
    } 
    }).map(link => link.label), ["WinUI typography"]
    );
  });
});
