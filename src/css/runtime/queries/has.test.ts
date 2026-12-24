import { conditionClass, elementClass } from "#src/css/parse/selectors/has-markers.js";
import type { MarkedAsk } from "#src/css/parse/selectors/has-markers.js";
import { PseudoState } from "#src/css/translate/types.js";
import { ElementHas } from "./has.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const SCOPE = "svelte-a";
const RULE_CLASS = "wsh-on-1";

function fakeElement({ parent = null, classes }: {
  parent?: { control: object } | null;
  classes: readonly string[];
}) {
  const handlers = new Map<string, () => void>();
  const own = new Set([SCOPE, ...classes]);
  let refreshes = 0;
  const control: { parent: object | null } = { parent: parent?.control ?? null };
  const element = new ElementHas({
    control,
    native: {
      read: ({ control: target, property }) => (property === "parent" && "parent" in target && typeof target.parent === "object" ? target.parent : null),
      subscribe(_target, event, handler) {
        handlers.set(event, handler);
        return () => handlers.delete(event);
      }
    },
    refresh() {
      refreshes++;
      element.classesWith(own);
    }
  });
  element.classesWith(own);
  element.publish(new Set());
  return {
    control,
    element,
    handlers,
    refreshes: () => refreshes,
    isOn: () => element.classesWith(own).has(RULE_CLASS)
  };
}

function asking(asks: readonly MarkedAsk[]) {
  return conditionClass({
    on: RULE_CLASS,
    alternatives: [asks]
  });
}

function marked({ number, states = [], within = [] }: {
  number: number;
  states?: string[];
  within?: number[];
}) {
  return elementClass({
    number,
    states,
    within
  });
}

function stateAsk({ element, within, name = PseudoState.CHECKED, isNone = false }: {
  element: number;
  within: number;
  name?: string;
  isNone?: boolean;
}) {
  return {
    element,
    within,
    tests: [{
      isClass: false,
      name,
      isNot: false
    }],
    isNone
  } satisfies MarkedAsk;
}

test("a descendant's state turns the class of the element that holds it on and off, and dispose takes it back", () => {
  const owner = fakeElement({
    classes: [marked({ number: 1 }), asking([stateAsk({
      element: 2,
      within: 1
    })])]
  });
  const source = fakeElement({
    parent: owner,
    classes: [marked({
      number: 2,
      states: ["checked"],
      within: [1]
    })]
  });
  assert.deepEqual(source.element.wanted(), ["checked"]);
  assert.equal(owner.isOn(), false);
  source.element.publish(new Set(["checked"]));
  assert.equal(owner.isOn(), true);
  source.element.publish(new Set());
  assert.equal(owner.isOn(), false);
  source.element.publish(new Set(["checked"]));
  source.element.dispose();
  assert.equal(owner.isOn(), false);
  assert.equal(source.handlers.size, 0);
  assert.equal(owner.refreshes(), 4);
  owner.element.dispose();
});

test("an ancestor's state reaches only the elements inside that ancestor", () => {
  const rows = [1, 2].map(() => fakeElement({
    classes: [marked({
      number: 1,
      states: ["hover"],
      within: [1]
    })]
  }));
  const cells = rows.map(parent => fakeElement({
    parent,
    classes: [asking([stateAsk({
      element: 1,
      within: 1,
      name: PseudoState.HOVER
    })])]
  }));
  rows[0]?.element.publish(new Set([PseudoState.HOVER]));
  assert.deepEqual(cells.map(cell => cell.isOn()), [true, false]);
  assert.deepEqual(cells.map(cell => cell.refreshes()), [1, 0], "the other row is not asked again");
  for (const { element } of [...rows, ...cells]) {
    element.dispose();
  }
});

test("an element that is there, one that is not, and a class are asked for like a state", () => {
  const isAsked = {
    isClass: true,
    name: "open",
    isNot: false
  };
  const card = fakeElement({
    classes: [marked({ number: 1 }), asking([{
      element: 2,
      within: 1,
      tests: [],
      isNone: false
    }, {
      element: 3,
      within: 1,
      tests: [isAsked],
      isNone: true
    }])]
  });
  assert.equal(card.isOn(), false);
  const badge = fakeElement({
    parent: card,
    classes: [marked({
      number: 2,
      within: [1]
    })]
  });
  assert.equal(card.isOn(), true);
  const panel = fakeElement({
    parent: card,
    classes: ["open", marked({
      number: 3,
      within: [1]
    })]
  });
  assert.equal(card.isOn(), false);
  panel.element.dispose();
  assert.equal(card.isOn(), true);
  badge.element.dispose();
  assert.equal(card.isOn(), false);
  card.element.dispose();
});

test("an element styled before it is in its parent joins it when it loads", () => {
  const list = fakeElement({
    classes: [marked({
      number: 1,
      states: ["hover"],
      within: [1]
    })]
  });
  list.element.publish(new Set([PseudoState.HOVER]));
  const item = fakeElement({
    classes: [asking([stateAsk({
      element: 1,
      within: 1,
      name: PseudoState.HOVER
    })])]
  });
  assert.equal(item.isOn(), false);
  item.control.parent = list.control;
  item.handlers.get("Loaded")?.();
  assert.equal(item.isOn(), true);
  item.element.dispose();
  list.element.dispose();
});

test("the same numbers of another component are other elements", () => {
  const outer = new Set(["svelte-b", marked({
    number: 1,
    states: ["hover"],
    within: [1]
  })]);
  const other = fakeElement({ classes: [] });
  other.element.classesWith(outer);
  other.element.publish(new Set([PseudoState.HOVER]));
  const item = fakeElement({
    parent: other,
    classes: [asking([stateAsk({
      element: 1,
      within: 1,
      name: PseudoState.HOVER
    })])]
  });
  assert.equal(item.isOn(), false);
  item.element.dispose();
  other.element.dispose();
});
