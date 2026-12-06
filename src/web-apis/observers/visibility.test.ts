import { isClearInTree, isClearOfWindows, isUpright } from "./visibility.ts";
import type { VisualFacts, WindowStack } from "./visibility.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The visibility rules over stand-in trees and window stacks.

const BOX = {
  x: 0,
  y: 0,
  width: 10,
  height: 10
};
const ELSEWHERE = {
  ...BOX,
  x: 100
};

interface Node {
  parent: Node | null;
  children: Node[];
  box: typeof BOX;
  isDrawn: boolean;
  isPlain: boolean;
  z: number;
}

const facts = {
  parent: node => node.parent,
  children: node => node.children,
  key: node => node,
  isDrawn: node => node.isDrawn,
  isPlain: node => node.isPlain,
  zIndex: node => node.z,
  bounds: node => node.box
} satisfies VisualFacts<Node>;

function nodeOf(parent: Node | null, changes: Partial<Node> = {}) {
  const node: Node = {
    parent,
    children: [],
    box: BOX,
    isDrawn: true,
    isPlain: true,
    z: 0,
    ...changes
  };
  parent?.children.push(node);
  return node;
}

function isClear(node: Node) {
  return isClearInTree({
    facts,
    node,
    box: BOX
  });
}

test("siblings painted later, or higher, cover; earlier, undrawn and distant ones do not", () => {
  const root = nodeOf(null);
  const below = nodeOf(root);
  const target = nodeOf(root);
  nodeOf(root, { box: ELSEWHERE });
  nodeOf(root, { isDrawn: false });
  assert.equal(isClear(target), true);
  below.z = 1;
  assert.equal(isClear(target), false);
  below.z = 0;
  nodeOf(root);
  assert.equal(isClear(target), false);
});

test("an ancestor that is not plain, or an element lost from its parent, is not clear", () => {
  const root = nodeOf(null, { isPlain: false });
  assert.equal(isClear(nodeOf(root)), false);
  const orphan = nodeOf(null);
  orphan.parent = nodeOf(null);
  assert.equal(isClear(orphan), false);
});

test("only a translation or an even upscaling is upright", () => {
  const origin = {
    x: 5,
    y: 5
  };
  const check = (right: [number, number], down: [number, number]) => isUpright({
    origin,
    right: {
      x: right[0],
      y: right[1]
    },
    down: {
      x: down[0],
      y: down[1]
    }
  });
  assert.equal(check([6, 5], [5, 6]), true);
  assert.equal(check([7, 5], [5, 7]), true);
  assert.equal(check([5.5, 5], [5, 5.5]), false);
  assert.equal(check([7, 5], [5, 6]), false);
  assert.equal(check([5, 6], [4, 5]), false);
});

test("a shown window above that reaches the box covers it, and a hidden own window is not seen", () => {
  const boxes = new Map([[2n, ELSEWHERE]]);
  const hidden = new Set<bigint>();
  const stack: WindowStack = {
    isShown: window => !hidden.has(window),
    above: window => window < 3n ? window + 1n : 0n,
    screenBox: window => boxes.get(window) ?? null,
    clientOrigin: () => ({
      x: 0,
      y: 0
    })
  };
  const check = () => isClearOfWindows({
    stack,
    window: 1n,
    box: BOX
  });
  hidden.add(3n);
  assert.equal(check(), true);
  boxes.set(2n, BOX);
  assert.equal(check(), false);
  hidden.add(2n);
  assert.equal(check(), true);
  hidden.delete(3n);
  assert.equal(check(), false);
  hidden.add(1n);
  assert.equal(check(), false);
});
