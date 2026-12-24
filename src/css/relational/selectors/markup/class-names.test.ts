import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import { templateElements } from "#src/css/relational/selectors/template-elements.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function classesOf(attribute: string) {
  const source = `<border ${attribute}></border>`;
  const [element] = templateElements({
    root: templateAst(source),
    source
  });
  return {
    always: element?.classes,
    sometimes: element?.conditionalClasses,
    hasOthers: element?.hasDynamicClass
  };
}

test("a class written as a text, an array, an object or a condition is read", () => {
  assert.deepEqual(classesOf("class={'card wide'}"), {
    always: ["card", "wide"],
    sometimes: [],
    hasOthers: false
  });
  assert.deepEqual(classesOf("class={['card', isOpen && 'open', { busy: isBusy, 'big': true }]}"), {
    always: ["card", "big"],
    sometimes: ["busy", "open"],
    hasOthers: false
  });
  assert.deepEqual(classesOf("class={isOpen ? 'open' : ['shut', isLocked && 'locked']}"), {
    always: [],
    sometimes: ["open", "shut", "locked"],
    hasOthers: false
  });
});

test("a value only the app knows may give any class, beside those it surely gives", () => {
  assert.deepEqual(classesOf("class={['card', name]}"), {
    always: ["card"],
    sometimes: [],
    hasOthers: true
  });
  assert.equal(classesOf("class={{ [name]: true }}").hasOthers, true);
  assert.equal(classesOf("class={[...names]}").hasOthers, true);
  assert.equal(classesOf("class={`row${index}`}").hasOthers, true);
});

test("an expression beside a text may be part of the same name", () => {
  assert.equal(classesOf("class=\"row{isWide ? '-wide' : ''}\"").hasOthers, true);
});
