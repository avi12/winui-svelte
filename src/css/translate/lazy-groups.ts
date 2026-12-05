import { anchorGroups } from "./anchor-properties.ts";
import { ANIMATION_MEMBERS, animationGroups, TIMELINE_MEMBERS } from "./animation-properties.ts";
import { gradientGroups } from "./background-properties.ts";
import { buildShorthandGroups } from "./build-shorthands.ts";
import { CLIP_MEMBERS, clipGroups } from "./clip-properties.ts";
import { COMPAT_MEMBERS, compatGroups } from "./compat-properties.ts";
import { CONTAINER_MEMBERS, containerGroups } from "./container-properties.ts";
import { CURSOR_MEMBERS, cursorGroups } from "./cursor-properties.ts";
import { EFFECT_MEMBERS, effectGroups } from "./effect-properties.ts";
import { focusGroups, OUTLINE_MEMBERS } from "./focus-properties.ts";
import { POSITION_MEMBERS, positionGroups } from "./position-properties.ts";
import type { PropertyGroup } from "./property-kit.ts";
import { queryGroups } from "./query-properties.ts";
import { resourceGroups } from "./resource-properties.ts";
import { SCROLL_TIMELINE_MEMBERS, scrollTimelineGroups } from "./scroll-timeline-properties.ts";
import { SHADOW_MEMBERS, shadowGroups } from "./shadow-properties.ts";
import { SHAPE_MEMBERS, shapeGroups } from "./shape-properties.ts";
import { STATE_TARGETS, VISUAL_STATE_MEMBERS } from "./state-properties.ts";
import { stickyGroups } from "./sticky-properties.ts";
import { SURFACE_MEMBERS, surfaceGroups } from "./surface-properties.ts";
import { CONTROL_MEMBERS, controlGroups } from "./text-control-properties.ts";
import { transformGroups } from "./transform-properties.ts";
import type { Rule } from "./types.ts";
import { TYPOGRAPHY_MEMBERS, typographyGroups } from "./typography-properties.ts";
import { VIEW_TRANSITION_MEMBERS, viewTransitionGroups } from "./view-transition-properties.ts";
import { VISUAL_EFFECT_MEMBERS, visualEffectGroups } from "./visual-effect-properties.ts";
import { wrapGroups } from "./wrap-properties.ts";
import { HasMarker } from "#src/css/parse/has-markers.js";

/**
 * A set of property groups a sheet opts into, apart from the built-in ones, so
 * a window whose sheets use none of it carries none of its parser.
 */
export interface LazyGroups {
  /** Whether a rule opts its sheet in. */
  isNeededBy(rule: Rule): boolean;
  /** The subpath of the runtime module (`winui-svelte/css` + it) that exports `exportName`. */
  subpath: string;
  exportName: string;
  groups(): PropertyGroup[];
}

function usesProperties(members: readonly string[]) {
  return (rule: Rule) => rule.declarations.some(declaration => members.includes(declaration.property));
}

function usesConicGradient(rule: Rule) {
  return rule.declarations.some(({ property, value }) => property === "background-image" && value.toLowerCase().includes("conic-gradient("));
}

function usesSticky(rule: Rule) {
  return rule.declarations.some(({ property, value }) => property === "position" && value.toLowerCase().includes("sticky"));
}

function usesWrap(rule: Rule) {
  return rule.declarations.some(({ property, value }) => property === "flex-wrap" || (property === "flex-flow" && value.toLowerCase().includes("wrap")));
}

function usesStateHas(rule: Rule) {
  return rule.classes.some(name => name.startsWith(HasMarker.ON));
}

const usesVisualStateMembers = usesProperties(VISUAL_STATE_MEMBERS);

function isVisualStateRule(rule: Rule) {
  const isStateMapped = rule.state !== null && STATE_TARGETS.has(rule.state);
  return isStateMapped && usesVisualStateMembers(rule);
}

/** Every opt-in set; the one place that lists them (the build validates with them, a sheet module imports them). */
export const LAZY_GROUPS: readonly LazyGroups[] = [
  {
    isNeededBy: usesProperties(["background-image"]),
    subpath: "/gradients",
    exportName: "gradientGroups",
    groups: gradientGroups
  },
  {
    isNeededBy: usesConicGradient,
    subpath: "/conic-gradient",
    exportName: "conicGradientGroups",
    groups: () => []
  },
  {
    isNeededBy: usesProperties(["transform", "transform-origin", "translate", "scale", "rotate", "transition"]),
    subpath: "/transform",
    exportName: "transformGroups",
    groups: transformGroups
  },
  {
    isNeededBy: usesProperties(OUTLINE_MEMBERS),
    subpath: "/focus",
    exportName: "focusGroups",
    groups: focusGroups
  },
  {
    isNeededBy: usesProperties(SURFACE_MEMBERS),
    subpath: "/surface",
    exportName: "surfaceGroups",
    groups: surfaceGroups
  },
  {
    isNeededBy: usesProperties(ANIMATION_MEMBERS),
    subpath: "/animation",
    exportName: "animationGroups",
    groups: animationGroups
  },
  {
    isNeededBy: usesProperties([...SCROLL_TIMELINE_MEMBERS, ...TIMELINE_MEMBERS]),
    subpath: "/scroll-timeline",
    exportName: "scrollTimelineGroups",
    groups: scrollTimelineGroups
  },
  {
    isNeededBy: usesProperties(VIEW_TRANSITION_MEMBERS),
    subpath: "/view-transition",
    exportName: "viewTransitionGroups",
    groups: viewTransitionGroups
  },
  {
    isNeededBy: usesProperties(EFFECT_MEMBERS),
    subpath: "/effects",
    exportName: "effectGroups",
    groups: effectGroups
  },
  {
    isNeededBy: usesProperties(VISUAL_EFFECT_MEMBERS),
    subpath: "/filter",
    exportName: "visualEffectGroups",
    groups: visualEffectGroups
  },
  {
    isNeededBy: usesProperties(CLIP_MEMBERS),
    subpath: "/clip",
    exportName: "clipGroups",
    groups: clipGroups
  },
  {
    isNeededBy: usesProperties(CURSOR_MEMBERS),
    subpath: "/cursor",
    exportName: "cursorGroups",
    groups: cursorGroups
  },
  {
    isNeededBy: usesProperties(CONTROL_MEMBERS),
    subpath: "/control",
    exportName: "controlGroups",
    groups: controlGroups
  },
  {
    isNeededBy: usesProperties(TYPOGRAPHY_MEMBERS),
    subpath: "/typography",
    exportName: "typographyGroups",
    groups: typographyGroups
  },
  {
    isNeededBy: usesProperties(SHADOW_MEMBERS),
    subpath: "/shadow",
    exportName: "shadowGroups",
    groups: shadowGroups
  },
  {
    isNeededBy: isVisualStateRule,
    subpath: "/visual-states",
    exportName: "visualStateGroups",
    groups: () => []
  },
  {
    isNeededBy: usesStateHas,
    subpath: "/has",
    exportName: "hasGroups",
    groups: () => []
  },
  {
    isNeededBy: usesProperties(SHAPE_MEMBERS),
    subpath: "/shape",
    exportName: "shapeGroups",
    groups: shapeGroups
  },
  {
    isNeededBy: usesProperties(POSITION_MEMBERS),
    subpath: "/position",
    exportName: "positionGroups",
    groups: positionGroups
  },
  {
    isNeededBy: usesProperties(["right", "bottom", "inset"]),
    subpath: "/anchor",
    exportName: "anchorGroups",
    groups: anchorGroups
  },
  {
    isNeededBy: usesWrap,
    subpath: "/wrap",
    exportName: "wrapGroups",
    groups: wrapGroups
  },
  {
    isNeededBy: usesSticky,
    subpath: "/sticky",
    exportName: "stickyGroups",
    groups: stickyGroups
  },
  {
    isNeededBy: usesProperties(CONTAINER_MEMBERS),
    subpath: "/container",
    exportName: "containerGroups",
    groups: containerGroups
  },
  {
    isNeededBy: usesProperties(COMPAT_MEMBERS),
    subpath: "/compat",
    exportName: "compatGroups",
    groups: compatGroups
  },
  {
    isNeededBy: rule => rule.media !== undefined || rule.startingStyle === true,
    subpath: "/queries",
    exportName: "queryGroups",
    groups: queryGroups
  },
  {
    isNeededBy: rule => rule.media?.query !== undefined,
    subpath: "/environment",
    exportName: "environmentGroups",
    groups: () => []
  },
  {
    isNeededBy: rule => rule.resourcesXaml !== null,
    subpath: "/resources",
    exportName: "resourceGroups",
    groups: resourceGroups
  }
];

/** The groups only the build uses: what a sheet's declarations are expanded and checked with, never a window. */
export const BUILD_GROUPS: readonly (() => PropertyGroup[])[] = [buildShorthandGroups];

/** Every group a build lowers a declaration with: the opt-in ones and the build's own. */
export function buildTimeGroups() {
  return [...LAZY_GROUPS.flatMap(lazy => lazy.groups()), ...BUILD_GROUPS.flatMap(build => build())];
}
