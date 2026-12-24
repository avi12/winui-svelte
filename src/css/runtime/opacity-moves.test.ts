import { createOpacityMoves } from "./opacity-moves.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// A control as WinUI keeps its opacity: a value of its own wins over its
// Style's, and an implicit transition writes one as it ends.

const ROUNDED = 0.000001;

class Card {
  own: number | null = null;
  styled = 1;

  get opacity() {
    return this.own ?? this.styled;
  }

  endMove() {
    this.own = this.opacity - ROUNDED;
  }
}

function setUp() {
  const card = new Card();
  const moves = createOpacityMoves(() => {
    card.own = null;
  });
  function restyle(opacity: number) {
    moves.change({
      control: card,
      run() {
        card.styled = opacity;
      }
    });
  }

  return {
    card,
    moves,
    restyle
  };
}

test("each Style moves an opacity a transition moved before", () => {
  const { card, moves, restyle } = setUp();
  moves.start(card);
  for (const opacity of [0.4, 0.9, 0.2, 1]) {
    restyle(opacity);
    assert.equal(card.opacity, opacity);
    card.endMove();
  }
});

test("a Style that keeps the opacity while it moves leaves the next one in charge", () => {
  const { card, moves, restyle } = setUp();
  moves.start(card);
  restyle(0.4);
  restyle(0.4);
  card.endMove();
  restyle(0.9);
  assert.equal(card.opacity, 0.9);
});

test("a move under way as its transition is taken off ends without holding the element", () => {
  const { card, moves, restyle } = setUp();
  moves.start(card);
  restyle(0.4);
  moves.stop(card);
  card.endMove();
  restyle(0.9);
  assert.equal(card.opacity, 0.9);
});

test("an opacity a prop set stays", () => {
  const { card, moves, restyle } = setUp();
  moves.start(card);
  restyle(0.4);
  card.own = 0.7;
  restyle(0.9);
  restyle(0.2);
  assert.equal(card.opacity, 0.7);
});

test("an element with no transition is changed as it is", () => {
  const { card, restyle } = setUp();
  card.own = 0.7;
  restyle(0.9);
  assert.equal(card.opacity, 0.7);
});
