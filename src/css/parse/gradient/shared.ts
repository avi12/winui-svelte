import type { ConicSpec, SizedSpec } from "./spec.ts";

/** The gradient forms. */
export const GradientSpecKind = {
  LINEAR: "linear",
  RADIAL: "radial",
  CONIC: "conic",
  SIZED: "sized"
} as const;

/** The gradient forms. */
export type GradientSpecKind = (typeof GradientSpecKind)[keyof typeof GradientSpecKind];


/** A place in an element's bounding box, as fractions of its width and height. */
export interface GradientPoint {
  readonly x: number;
  readonly y: number;
}

/** One stop of a gradient: a XAML color and where it sits along the gradient, from 0 to 1. */
export interface GradientStop {
  readonly color: string;
  readonly offset: number;
}

/**
 * A gradient in the terms of WinUI's brushes: every point and radius is a
 * fraction of the element's bounding box (the brushes' default mapping), and
 * `warnings` are the ways the result differs from what CSS draws.
 */
export type BrushGradient =
  | {
    readonly kind: typeof GradientSpecKind.LINEAR;
    readonly start: GradientPoint;
    readonly end: GradientPoint;
    readonly stops: readonly GradientStop[];
    readonly warnings: readonly string[];
    /** Set on a repeating gradient: the brush repeats the span its stops cover */
    readonly spread?: "Repeat";
    /** Set when the points and radii are px of the element, not fractions of it */
    readonly mapping?: "Absolute";
  }
  | {
    readonly kind: typeof GradientSpecKind.RADIAL;
    readonly center: GradientPoint;
    readonly radiusX: number;
    readonly radiusY: number;
    readonly stops: readonly GradientStop[];
    readonly warnings: readonly string[];
    /** Set on a repeating gradient: the brush repeats the span its stops cover */
    readonly spread?: "Repeat";
    /** Set when the points and radii are px of the element, not fractions of it */
    readonly mapping?: "Absolute";
  };

/** A brush's terms, or a gradient with px stops, or a conic one, that is painted once the element's size is known. */
export type Gradient =
  | BrushGradient
  | {
    readonly kind: typeof GradientSpecKind.SIZED;
    readonly spec: SizedSpec;
    readonly warnings: readonly string[];
  }
  | {
    readonly kind: typeof GradientSpecKind.CONIC;
    readonly spec: ConicSpec;
    readonly warnings: readonly string[];
  };

interface Failure {
  readonly isValid: false;
  readonly reason: string;
}

export const MIDDLE = 0.5;
export const MAX_STOP_POSITIONS = 2;
const FRACTION_DIGITS = 4;

/** What a stop starts with whose color is a WinUI resource, as XAML refers to one. */
export const SHOWN_RESOURCE = "{ThemeResource ";

/** Why a value is not a gradient WinUI can draw. */
export function fail(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

/** A fraction rounded to what the XAML keeps. */
// Rounded so that sin(180deg) is 0, not 1.2e-16; `+ 0` turns -0 into 0.
export function clean(value: number) {
  return Number(value.toFixed(FRACTION_DIGITS)) + 0;
}

/** A point with both fractions rounded. */
export function point({ x, y }: GradientPoint) {
  return {
    x: clean(x),
    y: clean(y)
  };
}

/** Whether a parser gave a reason instead of a value. */
export function isFailure(value: object): value is Failure {
  return "isValid" in value && value.isValid === false;
}
