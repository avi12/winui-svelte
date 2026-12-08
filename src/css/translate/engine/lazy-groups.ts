import { anchorGroups } from "#src/css/translate/anchor/anchor-properties.js";
import { ANIMATION_MEMBERS, animationGroups, TIMELINE_MEMBERS } from "#src/css/translate/animation/animation-properties.js";
import { gradientGroups } from "#src/css/translate/paint/background-properties.js";
import { buildShorthandGroups } from "#src/css/translate/shorthand/build-shorthands.js";
import { CLIP_MEMBERS, clipGroups } from "#src/css/translate/shape/clip-properties.js";
import { COMPAT_MEMBERS, compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
import { CONTAINER_MEMBERS, containerGroups } from "#src/css/translate/layout/container-properties.js";
import { CURSOR_MEMBERS, cursorGroups } from "#src/css/translate/state/cursor-properties.js";
import { EFFECT_MEMBERS, effectGroups } from "#src/css/translate/paint/effect-properties.js";
import { focusGroups, OUTLINE_MEMBERS } from "#src/css/translate/state/focus-properties.js";
import { POSITION_MEMBERS, positionGroups } from "#src/css/translate/layout/position-properties.js";
import type { PropertyGroup } from "./property-kit.ts";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import { resourceGroups } from "#src/css/translate/state/resource-properties.js";
import { SCROLL_TIMELINE_MEMBERS, scrollTimelineGroups } from "#src/css/translate/scroll/scroll-timeline-properties.js";
import { SHADOW_MEMBERS, shadowGroups } from "#src/css/translate/shape/shadow-properties.js";
import { SHAPE_MEMBERS, shapeGroups } from "#src/css/translate/shape/shape-properties.js";
import { STATE_TARGETS, VISUAL_STATE_MEMBERS } from "#src/css/translate/state/state-properties.js";
import { stickyGroups } from "#src/css/translate/sticky/sticky-properties.js";
import { SURFACE_MEMBERS, surfaceGroups } from "#src/css/translate/paint/surface-properties.js";
import { CONTROL_MEMBERS, controlGroups } from "#src/css/translate/text/text-control-properties.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import type { Rule } from "#src/css/translate/types.js";
import { TYPOGRAPHY_MEMBERS, typographyGroups } from "#src/css/translate/text/typography-properties.js";
import { VIEW_TRANSITION_MEMBERS, viewTransitionGroups } from "#src/css/translate/scroll/view-transition-properties.js";
import { VISUAL_EFFECT_MEMBERS, visualEffectGroups } from "#src/css/translate/paint/visual-effect-properties.js";
import { wrapGroups } from "#src/css/translate/wrap/wrap-properties.js";
import { HasMarker } from "#src/css/parse/selectors/has-markers.js";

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
