import { FUNCTION } from "./transform-functions.ts";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { parseLength, parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import { type GroupInput, setter } from "#src/css/translate/engine/property-kit.js";
import { hasAnimatedTransform } from "./animated-transform.ts";
import { isTransitioned } from "#src/css/translate/animation/transition/transition-list.js";

// The order WinUI applies Scale, Rotation and Translation in (about CenterPoint)
// is CSS's `translate() rotate() scale()`: the one list a transition can animate.
const IMPLICIT_ORDER = new Map([
  ["translate", 0],
  ["translatex", 0],
  ["translatey", 0],
  ["rotate", 1],
  ["rotatez", 1],
  ["scale", 2],
  ["scalex", 2],
  ["scaley", 2]
]);

function isInOrder(names: string[]) {
  const ranks = names.map(name => IMPLICIT_ORDER.get(name));
  return ranks.every((rank, i) => rank !== undefined && (i === 0 || rank >= (ranks[i - 1] ?? 0)));
}

interface ImplicitState {
  translation: [number, number];
  scale: [number, number];
  rotation: number;
}

// How each function of the implicit forms changes the state; the second
// argument is the one a two-argument function takes.
const IMPLICIT_APPLY = new Map<string, (state: ImplicitState, amount: number, other: number | null) => void>([
  ["translate", (state, amount, other) => {
    state.translation = [amount, other ?? 0];
  }],
  ["translatex", (state, amount) => {
    state.translation[0] = amount;
  }],
  ["translatey", (state, amount) => {
    state.translation[1] = amount;
  }],
  ["rotate", (state, amount) => {
    state.rotation = amount;
  }],
  ["rotatez", (state, amount) => {
    state.rotation = amount;
  }],
  ["scale", (state, amount, other) => {
    state.scale = [amount, other ?? amount];
  }],
  ["scalex", (state, amount) => {
    state.scale[0] = amount;
  }],
  ["scaley", (state, amount) => {
    state.scale[1] = amount;
  }]
]);

function numberOrLength(token: string | undefined) {
  return token === undefined ? null : parseNumber(token) ?? parseLength(token);
}

/**
 * The same list as the Translation, Rotation and Scale properties, which
 * WinUI's implicit transitions animate (a RenderTransform they skip), or null
 * when the list is not one of translate, rotate and scale in that order.
 */
export function implicitSetters(words: string[]) {
  const calls = words.map(word => FUNCTION.exec(word));
  const names = calls.map(call => (call?.[1] ?? "").toLowerCase());
  const isImplicit = calls.every(call => call !== null) && isInOrder(names);
  if (!isImplicit) {
    return null;
  }

  const state: ImplicitState = {
    translation: [0, 0],
    scale: [1, 1],
    rotation: 0
  };
  for (const [i, call] of calls.entries()) {
    const name = names[i] ?? "";
    const [first, second] = splitCommas(call?.[2] ?? "").map(argument => argument.trim());
    const amount = name.startsWith("rotate") ? parseDegrees(first ?? "") : numberOrLength(first);
    const isAmountMissing = amount === null;
    if (isAmountMissing) {
      return null;
    }

    IMPLICIT_APPLY.get(name)?.(state, amount, numberOrLength(second));
  }

  return [
    setter({
      property: "Translation",
      value: `${state.translation.join(",")},0`
    }),
    setter({
      property: "Scale",
      value: `${state.scale.join(",")},1`
    }),
    setter({
      property: "Rotation",
      value: String(state.rotation)
    })
  ];
}

const TRANSFORM = "transform";

/** Whether a transition animates the element's `transform`; one an animation drives keeps the RenderTransform it needs. */
export function isTransformTransitioned(input: GroupInput) {
  return !hasAnimatedTransform(input) && isTransitioned({
    input,
    member: TRANSFORM
  });
}

/** Whether the element's `transform` is set as Translation, Scale and Rotation, which pivot about CenterPoint. */
export function isImplicitTransform(input: GroupInput) {
  const words = splitWords(input.computed.get(TRANSFORM)?.value ?? "");
  return words.length > 0 && isTransformTransitioned(input) && implicitSetters(words) !== null;
}
