import { foldMath } from "./fold.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function assertFolds(cases: readonly (readonly [string, string])[]) {
  for (const [written, folded] of cases) {
    assert.equal(foldMath(written), folded, written);
  }
}

function assertKept(values: readonly string[]) {
  assertFolds(values.map(value => [value, value] as const));
}

test("round() takes a strategy, and a number's step is 1 when left out", () => {
  assertFolds([
    ["round(13px, 5px)", "15px"],
    ["round(nearest, 12px, 5px)", "10px"],
    ["round(12.5px, 5px)", "15px"],
    ["round(-12.5px, 5px)", "-10px"],
    ["round(up, 11px, 5px)", "15px"],
    ["round(down, 14px, 5px)", "10px"],
    ["round(to-zero, -14px, 5px)", "-10px"],
    ["round(down, -11px, 5px)", "-15px"],
    ["round(2.5)", "3"],
    ["round(up, 1px, infinity * 1px)", "33554400px"],
    ["round(1px, infinity * 1px)", "0px"],
    ["round(5px, 0px)", "0px"]
  ]);
  assertKept(["round(13px)", "round(13px, 5)", "round(sideways, 13px, 5px)", "round(up, 13px, 5px, 1px)"]);
});

test("mod() takes the sign of the step and rem() that of the value", () => {
  assertFolds([
    ["mod(13px, 5px)", "3px"],
    ["mod(-13px, 5px)", "2px"],
    ["mod(13px, -5px)", "-2px"],
    ["rem(-13px, 5px)", "-3px"],
    ["rem(13px, -5px)", "3px"],
    ["mod(3px, infinity * 1px)", "3px"],
    ["mod(-3px, infinity * 1px)", "0px"]
  ]);
});

test("abs(), sign() and hypot() keep or drop the unit as CSS does", () => {
  assertFolds([
    ["abs(-5px)", "5px"],
    ["abs(3px - 5px)", "2px"],
    ["calc(10px * sign(-3px))", "-10px"],
    ["hypot(3px, 4px)", "5px"],
    ["hypot(3deg, 4deg)", "5deg"]
  ]);
});

test("trigonometry reads an angle or radians, and its inverses give degrees", () => {
  assertFolds([
    ["calc(10px * sin(90deg))", "10px"],
    ["calc(10px * sin(180deg))", "0px"],
    ["calc(10px * cos(60deg))", "5px"],
    ["calc(10px * sin(pi / 2))", "10px"],
    ["calc(10px * tan(45deg))", "10px"],
    ["calc(1px * tan(90deg))", "33554400px"],
    ["calc(10px * cos(-90deg))", "0px"],
    ["asin(1)", "90deg"],
    ["acos(0)", "90deg"],
    ["atan(1)", "45deg"],
    ["atan2(1px, 1px)", "45deg"],
    ["atan2(1, -1)", "135deg"]
  ]);
  assertKept(["sin(10px)", "asin(1deg)", "atan2(1px, 1)"]);
});

test("powers, roots, logarithms and exponents are of plain numbers", () => {
  assertFolds([
    ["calc(1px * pow(2, 3))", "8px"],
    ["calc(1px * sqrt(16))", "4px"],
    ["calc(1px * log(8, 2))", "3px"],
    ["log(e)", "1"],
    ["exp(0)", "1"]
  ]);
  assertKept(["pow(2px, 2)", "sqrt(4px)", "log(8, 2, 1)"]);
});

test("progress() is clamped from 0 to 1 unless it says no-clamp", () => {
  assertFolds([
    ["progress(5px, 0px, 10px)", "0.5"],
    ["progress(15, 0, 10)", "1"],
    ["progress(-5, 0, 10)", "0"],
    ["progress(no-clamp 15, 0, 10)", "1.5"],
    ["progress(5, 5, 5)", "0"]
  ]);
});

test("the constants, in any case", () => {
  assertFolds([
    ["calc(1px * pi)", "3.141593px"],
    ["calc(1px * E)", "2.718282px"],
    ["min(10px, 1px * infinity)", "10px"],
    ["max(10px, 1px * -infinity)", "10px"],
    ["calc(1px * infinity)", "33554400px"],
    ["calc(1px * NaN)", "0px"]
  ]);
});

test("clamp() takes none for a bound", () => {
  assertFolds([
    ["clamp(none, 5px, 3px)", "3px"],
    ["clamp(8px, 5px, none)", "8px"],
    ["clamp(none, 5px, none)", "5px"],
    ["clamp(8px, 5px, 3px)", "8px"]
  ]);
});

test("measures divide out, and a square length is no value", () => {
  assertFolds([
    ["calc(10px / 2px)", "5"],
    ["calc(10px * 4px / 2px)", "20px"],
    ["calc(100ms * (10px / 5px))", "200ms"]
  ]);
  assertKept(["calc(10px * 2px)", "calc(1 / 2px)"]);
});

test("times, angles and percentages fold wherever they are", () => {
  assertFolds([
    ["opacity calc(1s / 4) ease calc(2 * 50ms)", "opacity 250ms ease 100ms"],
    ["linear-gradient(calc(45deg * 2), red calc(10% + 10%), blue)", "linear-gradient(90deg, red 20%, blue)"],
    ["rgb(calc(255 / 2) 0 0)", "rgb(127.5 0 0)"],
    ["cubic-bezier(calc(1 / 4), 0, 1, 1)", "cubic-bezier(0.25, 0, 1, 1)"]
  ]);
});

test("nested parentheses and functions fold to one value", () => {
  assertFolds([
    ["calc(10px + calc(2 * 3px))", "16px"],
    ["calc((1px + (2px * (3 + 1))) * 2)", "18px"],
    ["max(1px, min(5px, calc(2px * 2)), 3px)", "4px"]
  ]);
});

test("a sum needs spaces around its sign, as in CSS", () => {
  assertKept(["calc(1px -2px)", "calc(1px+2px)", "calc(1px +)", "calc()"]);
  assertFolds([["calc(1px - -2px)", "3px"]]);
});

test("what only the running app knows stays as written", () => {
  assertKept(["calc(100% - 8px)", "calc(var(--a) * 2)", "calc(1rem + 1px)", "oklch(from red calc(l * 0.5) c h)"]);
});

test("strings and urls are left alone", () => {
  assertKept(["\"calc(1px + 1px) 5e-1\"", "url(calc(1px).png)", "url(\"5e-1.png\")"]);
});

test("numbers are written out, and colors and names are not numbers", () => {
  assertFolds([["5e-1", "0.5"], ["1.5E2px", "150px"], ["+5px", "5px"], ["translate(+1px, 1e1px)", "translate(1px, 10px)"]]);
  assertKept(["#1e3", "#5e1e10", "red", "a1e3", "--a-1e3", "1px"]);
});

test("calc-size() is its basis, or a size computed from a known one", () => {
  assertFolds([
    ["calc-size(auto, size)", "auto"],
    ["calc-size(10px, size * 2)", "20px"],
    ["calc-size(any, 5px)", "5px"]
  ]);
  assertKept(["calc-size(auto, size + 10px)", "calc-size(any, size)"]);
});
