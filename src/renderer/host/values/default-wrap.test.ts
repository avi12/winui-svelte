import { chooseWrapping, setDefaultWrap, wrapByDefault } from "./default-wrap.ts";
import { TextWrapping } from "#src/enums.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const UNSET = null;

class Block {
  static readonly textWrappingProperty = "TextWrapping";
  textWrapping: number | null = UNSET;

  clearValue(property: string) {
    assert.equal(property, Block.textWrappingProperty);
    this.textWrapping = UNSET;
  }
}

test("the default wrapping gives way to a stylesheet's, and comes back after it", () => {
  const block = new Block();
  wrapByDefault(block);
  assert.equal(block.textWrapping, TextWrapping.Wrap);

  setDefaultWrap({
    control: block,
    isStyled: true
  });
  assert.equal(block.textWrapping, UNSET);

  setDefaultWrap({
    control: block,
    isStyled: false
  });
  assert.equal(block.textWrapping, TextWrapping.Wrap);
});

test("the wrapping a prop chose stays, whatever a stylesheet sets", () => {
  const block = new Block();
  wrapByDefault(block);
  block.textWrapping = TextWrapping.NoWrap;
  chooseWrapping(block);

  setDefaultWrap({
    control: block,
    isStyled: true
  });
  assert.equal(block.textWrapping, TextWrapping.NoWrap);
});
