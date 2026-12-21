import { FRAME, mountFixture, PAST_THE_END, setIsReduced, STATIC_PANELS, staticPanelsOf } from "#src/renderer/host/animation/element-animation/test-support/fixtures.js";
import { FakeMotionPanel, Line } from "#src/renderer/testing/fake-controls.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Svelte's own transition: / in: / out: / animate: directives and its
// svelte/transition, svelte/animate and svelte/motion helpers on the WinUI
// renderer, run on stand-in controls and a clock the test moves by hand: an
// element that leaves stays until its outro has run, the control's properties
// step with the keyframes Svelte samples and go back, and what WinUI cannot
// animate is said once.



const FLY_DISTANCE = 20;

// A frame is 16 of the fade's 100 milliseconds.
const ONE_FRAME_OF_THE_FADE = 0.17;

const FAKE_ROW_HEIGHT = 20;

// The fake line runs from (0, 0) to (30, 40), with a stroke 2 thick.
const LINE_LENGTH = 50;

const STROKE_THICKNESS = 2;

// What the fixture shows by itself: its panels, less the three that are always there.
function panelsOf(panel: FakeMotionPanel) {
  return panel.children.items.filter(item => item instanceof FakeMotionPanel).slice(0, -STATIC_PANELS);
}

function isNonDecreasing(values: number[]) {
  return values.every((value, index) => index === 0 || value >= (values[index - 1] ?? 0));
}

test("transition:fade fades in, and the element leaves only once its outro has run", () => {
  const { clock, root, mounted, finish } = mountFixture();
  mounted.set({ isShown: true });
  const [shown] = panelsOf(root);
  assert.ok(shown);
  assert.equal(shown.opacity, 0, "the intro starts hidden, not flashing visible");

  clock.advance(PAST_THE_END);
  assert.equal(shown.opacity, 1, "the intro ends on the control's own opacity");
  const rising = shown.opacities.slice(shown.opacities.indexOf(0));
  assert.ok(rising.length > 3, `${rising.length} opacities set`);
  assert.ok(isNonDecreasing(rising), "the opacity only rises ");
  assert.equal(clock.isRunning, false, "the clock stops when nothing moves");

  shown.opacities.length = 0;
  mounted.set({ isShown: false });
  assert.deepEqual(panelsOf(root), [shown], "still there while it fades out");
  assert.equal(shown.isHitTestVisible, false, "and out of reach");

  clock.advance(FRAME * 3);
  assert.deepEqual(panelsOf(root), [shown]);
  assert.ok(shown.opacity > 0 && shown.opacity < 1, `${shown.opacity} part-way`);

  clock.advance(PAST_THE_END);
  assert.deepEqual(panelsOf(root), [], "gone once the outro ended");
  assert.equal(shown.opacity, 0, "faded to nothing, not left half-visible");
  assert.equal(clock.isRunning, false);
  finish();
});

test("reduced motion makes a transition skip to its end", () => {
  setIsReduced(true);
  const { clock, root, mounted, finish } = mountFixture();
  mounted.set({ isShown: true });
  const [shown] = panelsOf(root);
  assert.ok(shown);
  clock.advance(FRAME * 2);
  assert.equal(shown.opacity, 1, "the intro is over within a frame");

  mounted.set({ isShown: false });
  clock.advance(FRAME * 2);
  assert.deepEqual(panelsOf(root), [], "and so is the outro");
  setIsReduced(false);
  finish();
});

test("an element shown again during its outro comes back, as the same one, and stays", () => {
  const { clock, root, mounted, finish } = mountFixture();
  mounted.set({ isShown: true });
  clock.advance(PAST_THE_END);
  const [leaving] = panelsOf(root);
  assert.ok(leaving);

  mounted.set({ isShown: false });
  clock.advance(FRAME * 3);
  mounted.set({ isShown: true });
  clock.advance(PAST_THE_END);
  assert.deepEqual(panelsOf(root), [leaving]);
  assert.equal(leaving.opacity, 1);
  assert.equal(leaving.isHitTestVisible, true, "and in reach again");
  finish();
});

test("an outro that interrupts an intro goes on from where the intro had got to", () => {
  const { clock, root, mounted, finish } = mountFixture();
  mounted.set({ isShown: true });
  const [shown] = panelsOf(root);
  assert.ok(shown);
  clock.advance(FRAME * 3);
  const midway = shown.opacity;
  assert.ok(midway > 0 && midway < 1, `${midway} part-way`);

  shown.opacities.length = 0;
  mounted.set({ isShown: false });
  clock.advance(PAST_THE_END);
  assert.ok(Math.max(...shown.opacities) <= midway + ONE_FRAME_OF_THE_FADE, "it does not jump back up to full");
  assert.deepEqual(panelsOf(root), []);
  finish();
});

test("out:fly moves the control, and an element removed with its block is not held", () => {
  const { clock, root, mounted, finish } = mountFixture({ isFlying: true });
  const [flying] = panelsOf(root);
  assert.ok(flying);
  assert.deepEqual(flying.translation, {
    x: 0,
    y: 0,
    z: 0
  }, "no intro: it is where it is");

  mounted.set({ isFlying: false });
  assert.deepEqual(panelsOf(root), [flying]);
  clock.advance(FRAME * 3);
  assert.ok(flying.translation.y > 0 && flying.translation.y < FLY_DISTANCE, `${flying.translation.y} part-way`);

  clock.advance(PAST_THE_END);
  assert.deepEqual(panelsOf(root), []);
  assert.equal(flying.translation.y, FLY_DISTANCE, "it ends where the outro sends it");
  finish();
});

test("in:scale scales about the middle and gives the control's own center point back", () => {
  const { clock, root, mounted, finish } = mountFixture();
  mounted.set({ isScaling: true });
  const [scaling] = panelsOf(root);
  assert.ok(scaling);
  assert.equal(scaling.scale.x, 0);
  assert.deepEqual(scaling.centerPoint, {
    x: 50,
    y: 10,
    z: 0
  });

  clock.advance(PAST_THE_END);
  assert.deepEqual(scaling.scale, {
    x: 1,
    y: 1,
    z: 1
  });
  assert.deepEqual(scaling.centerPoint, {
    x: 0,
    y: 0,
    z: 0
  });
  finish();
});

test("transition:slide grows and shrinks the height, and gives the control's own back", () => {
  const { clock, warnings, root, mounted, finish } = mountFixture();
  mounted.set({ isSliding: true });
  const [sliding] = panelsOf(root);
  assert.ok(sliding);
  assert.equal(sliding.height, 0, "it starts collapsed");

  clock.advance(FRAME * 3);
  assert.ok(sliding.height > 0 && sliding.height < FAKE_ROW_HEIGHT, `${sliding.height} part-way`);
  assert.ok(sliding.opacities.some(opacity => opacity > 0 && opacity < 1), "its opacity steps too");

  clock.advance(PAST_THE_END);
  assert.ok(Number.isNaN(sliding.height), "back to the height its content gives");
  assert.equal(sliding.opacity, 1);

  mounted.set({ isSliding: false });
  clock.advance(FRAME * 3);
  assert.ok(sliding.height > 0 && sliding.height < FAKE_ROW_HEIGHT, "collapsing");
  clock.advance(PAST_THE_END);
  assert.deepEqual(panelsOf(root), [], "and it leaves when its outro ends");
  assert.deepEqual(warnings, [], "nothing it says is lost");
  finish();
});

test("slide's intro grows to the height of a control that WinUI has not laid out yet", () => {
  FakeMotionPanel.isLaidOutLate = true;
  try {
    const { clock, root, mounted, finish } = mountFixture();
    mounted.set({ isSliding: true });
    const [sliding] = panelsOf(root);
    assert.ok(sliding);
    clock.advance(FRAME * 3);
    assert.ok(sliding.height > 0 && sliding.height < FAKE_ROW_HEIGHT, `${sliding.height} part-way`);
    clock.advance(PAST_THE_END);
    finish();
  } finally {
    FakeMotionPanel.isLaidOutLate = false;
  }
});

test("a property WinUI cannot animate (blur's filter) is named once and the rest still runs", () => {
  const { clock, warnings, root, mounted, finish } = mountFixture();
  mounted.set({ isBlurring: true });
  const [blurring] = panelsOf(root);
  assert.ok(blurring);
  clock.advance(PAST_THE_END);
  assert.equal(warnings.length, 1);
  assert.match(warnings.join(), /filter/u);
  assert.ok(blurring.opacities.some(opacity => opacity > 0 && opacity < 1), "the opacity of a blur still steps");
  assert.equal(blurring.opacity, 1);
  finish();
});

test("a blur transition blurs the control through setBlur, and lets go of the blur at its end", () => {
  const blurs: (number | null)[] = [];
  const { clock, root, mounted, finish } = mountFixture({ blurs });
  mounted.set({ isBlurring: true });
  const [blurring] = panelsOf(root);
  assert.ok(blurring);
  clock.advance(FRAME * 3);
  const radii = blurs.filter(radius => radius !== null);
  assert.ok(radii.length > 0 && radii.every(radius => radius > 0), `the blur stepped: ${blurs.join()}`);
  assert.ok((radii[0] ?? 0) > (radii.at(-1) ?? 0), "and shrinks as the element comes in");
  clock.advance(PAST_THE_END);
  assert.equal(blurs.at(-1), null, "and there is none at the end");
  finish();
});

test("in:draw sets the dashes of a shape's stroke and takes them off again", () => {
  const { clock, dashes, root, mounted, finish } = mountFixture();
  mounted.set({ isDrawing: true });
  const [drawing] = panelsOf(root);
  assert.ok(drawing instanceof Line);
  assert.deepEqual(dashes[0], [LINE_LENGTH / STROKE_THICKNESS, LINE_LENGTH / STROKE_THICKNESS], "dashes as long as the line, in strokes");
  assert.equal(drawing.strokeDashOffset, LINE_LENGTH / STROKE_THICKNESS, "none of it drawn at first");

  clock.advance(FRAME * 3);
  assert.ok(drawing.strokeDashOffset > 0 && drawing.strokeDashOffset < LINE_LENGTH / STROKE_THICKNESS, `${drawing.strokeDashOffset} part-way`);

  clock.advance(PAST_THE_END);
  assert.equal(drawing.strokeDashOffset, 0, "all of it drawn");
  assert.equal(drawing.strokeDashArray, null, "and solid again");
  finish();
});

test("animate:flip moves an element that changed place from where it was", () => {
  const { clock, root, mounted, finish } = mountFixture({
    ids: [1, 2, 3]
  });
  const { list } = staticPanelsOf(root);
  const [first, second, third] = list.children.items;
  assert.ok(first instanceof FakeMotionPanel && second instanceof FakeMotionPanel && third instanceof FakeMotionPanel);

  mounted.set({ ids: [3, 1, 2] });
  assert.deepEqual(list.children.items, [third, first, second]);
  assert.equal(third.translation.y, FAKE_ROW_HEIGHT * 2, "the third starts two rows below where it now is");
  assert.equal(first.translation.y, -FAKE_ROW_HEIGHT, "the first starts a row above");

  clock.advance(FRAME * 3);
  assert.ok(third.translation.y > 0 && third.translation.y < FAKE_ROW_HEIGHT * 2, `${third.translation.y} on its way`);
  clock.advance(PAST_THE_END);
  assert.equal(third.translation.y, 0, "and it ends in its place");
  assert.equal(first.translation.y, 0);
  finish();
});

test("animate:flip moves the siblings of a leaving element into place while it leaves", () => {
  const { clock, root, mounted, finish } = mountFixture({
    rows: [1, 2, 3]
  });
  const { rows } = staticPanelsOf(root);
  const [leaving, second, third] = rows.children.items;
  assert.ok(leaving instanceof FakeMotionPanel);
  assert.ok(second instanceof FakeMotionPanel && third instanceof FakeMotionPanel);

  mounted.set({ rows: [2, 3] });
  assert.deepEqual(rows.children.items, [leaving, second, third], "the leaving element is still shown");
  assert.equal(leaving.margin.bottom, -FAKE_ROW_HEIGHT, "but takes no room along the panel");
  assert.equal(second.top, 0, "so the second is already where it will stay");
  assert.equal(second.translation.y, FAKE_ROW_HEIGHT, "and starts a row below, as flip moves it");
  assert.equal(third.translation.y, FAKE_ROW_HEIGHT);

  clock.advance(FRAME * 3);
  assert.ok(second.translation.y > 0 && second.translation.y < FAKE_ROW_HEIGHT, `${second.translation.y} on its way while the first fades`);
  assert.ok(leaving.opacity < 1 && leaving.opacity > 0, `${leaving.opacity} fading`);

  clock.advance(PAST_THE_END);
  assert.deepEqual(rows.children.items, [second, third], "the leaving element is removed");
  assert.equal(second.translation.y, 0, "and nothing jumps when it is");
  finish();
});

test("a leaving element that comes back gives its room back", () => {
  const { clock, root, mounted, finish } = mountFixture({
    rows: [1, 2]
  });
  const { rows } = staticPanelsOf(root);
  const [first, second] = rows.children.items;
  assert.ok(first instanceof FakeMotionPanel && second instanceof FakeMotionPanel);

  mounted.set({ rows: [2] });
  assert.equal(first.margin.bottom, -FAKE_ROW_HEIGHT);
  clock.advance(FRAME * 2);
  mounted.set({ rows: [1, 2] });
  assert.equal(first.margin.bottom, 0, "its own margin is back at once");
  assert.equal(second.top, FAKE_ROW_HEIGHT);
  clock.advance(PAST_THE_END);
  assert.deepEqual(rows.children.items, [first, second]);
  finish();
});

test("introstart, introend, outrostart and outroend reach the element's handlers", () => {
  const events: string[] = [];
  const { clock, mounted, finish } = mountFixture({
    log: event => events.push(event)
  });
  mounted.set({ isLogged: true });
  clock.advance(FRAME);
  assert.deepEqual(events, ["introstart"], "once the intro begins");
  clock.advance(PAST_THE_END);
  assert.deepEqual(events, ["introstart", "introend"]);

  mounted.set({ isLogged: false });
  clock.advance(FRAME);
  assert.deepEqual(events.slice(2), ["outrostart"]);
  clock.advance(PAST_THE_END);
  assert.deepEqual(events.slice(2), ["outrostart", "outroend"]);
  finish();
});

test("{intro: false} keeps a global in: and transition: from playing on the first render, {intro: true} plays them", () => {
  const waiting = mountFixture({
    isLogged: true,
    intro: false
  });
  const [still] = panelsOf(waiting.root);
  assert.ok(still);
  assert.deepEqual(still.opacities, [1], "no intro when told not to");
  waiting.finish();

  const byDefault = mountFixture({
    isLogged: true
  });
  const [playing] = panelsOf(byDefault.root);
  assert.equal(playing?.opacity, 0, "Svelte's default is to play it");
  byDefault.finish();

  const events: string[] = [];
  const introduced = mountFixture({
    isLogged: true,
    log: event => events.push(event),
    intro: true
  });
  const [fading] = panelsOf(introduced.root);
  assert.ok(fading);
  assert.equal(fading.opacity, 0, "the intro starts hidden");
  introduced.clock.advance(FRAME);
  assert.deepEqual(events, ["introstart"]);
  introduced.clock.advance(PAST_THE_END);
  assert.equal(fading.opacity, 1);
  assert.deepEqual(events, ["introstart", "introend"]);
  introduced.finish();
});

test("|local plays only when its own block comes in, |global whenever an ancestor does", () => {
  const { clock, root, mounted, finish } = mountFixture();
  const { nesting } = staticPanelsOf(root);

  mounted.set({ isNested: true });
  const [outer] = nesting.children.items;
  assert.ok(outer instanceof FakeMotionPanel);
  const [local, global] = outer.children.items;
  assert.ok(local instanceof FakeMotionPanel && global instanceof FakeMotionPanel);
  assert.deepEqual(local.opacities, [1], "the local one waits: its own block did not change");
  assert.equal(global.opacity, 0, "the global one plays");
  clock.advance(PAST_THE_END);

  mounted.set({ isInner: false });
  mounted.set({ isInner: true });
  const [again] = outer.children.items;
  assert.ok(again instanceof FakeMotionPanel);
  assert.equal(again.opacity, 0, "and now its own block came in, the local one plays");
  clock.advance(PAST_THE_END);
  finish();
});
