import { anchorGroups } from "#src/css/translate/anchor/anchor-properties.js";
import { anchoredGroups, usesAnchors } from "#src/css/translate/anchor/anchored/anchored-properties.js";
import { borderSideGroups, usesBorderSides } from "#src/css/translate/layout/border/border-side-properties.js";
import { gridFlowGroups, usesGridFlow } from "#src/css/translate/layout/grid/grid-flow-properties.js";
import { overflowClipGroups, usesOverflowClip } from "#src/css/translate/layout/sizing/overflow-clip-properties.js";
import { sizingGroups, usesSizing } from "#src/css/translate/layout/sizing/sizing-properties.js";
import { ANIMATION_MEMBERS, animationGroups, COMPOSITION, TIMELINE_MEMBERS } from "#src/css/translate/animation/animation-properties.js";
import { isRollback } from "#src/css/translate/functions/keywords/wide-keywords.js";
import { gradientGroups } from "#src/css/translate/paint/background-properties.js";
import { backgroundGroups } from "#src/css/translate/paint/background/background-group.js";
import { backgroundBuildGroups } from "#src/css/translate/paint/background/background-shorthand.js";
import { usesBackground, usesBackgroundLayers } from "#src/css/translate/paint/background/background-usage.js";
import { buildShorthandGroups } from "#src/css/translate/shorthand/build-shorthands.js";
import { BORDER_IMAGE_MEMBERS, borderImageGroups } from "#src/css/translate/shape/image/border-image-properties.js";
import { CLIP_MEMBERS, clipGroups } from "#src/css/translate/shape/clip/clip-properties.js";
import { COMPAT_MEMBERS, compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
import { CONTAINER_MEMBERS, containerGroups } from "#src/css/translate/layout/container-properties.js";
import { CURSOR_MEMBERS, cursorGroups } from "#src/css/translate/state/cursor-properties.js";
import { EFFECT_MEMBERS, effectGroups } from "#src/css/translate/paint/effect-properties.js";
import { focusGroups, OUTLINE_MEMBERS } from "#src/css/translate/state/focus-properties.js";
import { paintShorthandGroups } from "#src/css/translate/shape/paint-shorthands.js";
import { OBJECT_MEMBERS, objectGroups } from "#src/css/translate/shape/image/object-properties.js";
import { POSITION_MEMBERS, positionGroups } from "#src/css/translate/layout/position-properties.js";
import type { PropertyGroup } from "./property-kit.ts";
import { queryGroups } from "#src/css/translate/state/query-properties.js";
import { resourceGroups } from "#src/css/translate/state/resource-properties.js";
import { INERT_MEMBERS, inertGroups } from "#src/css/translate/interaction/inert-properties.js";
import { TOUCH_MEMBERS, touchGroups } from "#src/css/translate/interaction/touch-properties.js";
import { WINDOW_DRAG_MEMBERS, windowDragGroups } from "#src/css/translate/interaction/window-drag-properties.js";
import { INTO_VIEW_MEMBERS, INTO_VIEW_SHORTHANDS, intoViewGroups } from "#src/css/translate/scroll/scroller/into-view-properties.js";
import { SCROLLBAR_COLOR_MEMBERS, scrollbarColorGroups } from "#src/css/translate/scroll/scroller/scrollbar-color.js";
import { SCROLLER_MEMBERS, SCROLLER_SHORTHANDS, scrollerGroups } from "#src/css/translate/scroll/scroller/scroller-properties.js";
import { SCROLL_TIMELINE_MEMBERS, scrollTimelineGroups } from "#src/css/translate/scroll/scroll-timeline-properties.js";
import { isInsetShadow, SHADOW_MEMBERS, shadowGroups } from "#src/css/translate/shape/shadow/shadow-properties.js";
import { SHAPE_MEMBERS, shapeGroups } from "#src/css/translate/shape/svg/shape-properties.js";
import { SVG_GEOMETRY_MEMBERS, svgGeometryGroups } from "#src/css/translate/shape/svg/svg-geometry-properties.js";
import { STATE_TARGETS, VISUAL_STATE_MEMBERS } from "#src/css/translate/state/state-properties.js";
import { stickyGroups } from "#src/css/translate/sticky/sticky-properties.js";
import { SURFACE_MEMBERS, surfaceGroups } from "#src/css/translate/paint/surface-properties.js";
import { CONTROL_MEMBERS, controlGroups } from "#src/css/translate/text/text-control-properties.js";
import { OFFSET } from "#src/css/translate/transform/path/offset-members.js";
import { OFFSET_MEMBERS, offsetGroups } from "#src/css/translate/transform/path/offset-properties.js";
import { offsetBuildGroups } from "#src/css/translate/transform/path/offset-values.js";
import { settledGroups } from "#src/css/translate/transform/settled-properties.js";
import { solidTransformGroups, usesSolidTransforms } from "#src/css/translate/transform/solid/solid-properties.js";
import { easedTransitionGroups, usesEasedTransforms } from "#src/css/translate/animation/transition/eased-transition.js";
import { TRANSITION_MEMBERS } from "#src/css/translate/animation/transition/transition-list.js";
import { transformGroups } from "#src/css/translate/transform/transform-properties.js";
import type { Rule } from "#src/css/translate/types.js";
import { textLinesGroups, usesTextLines } from "#src/css/translate/text/text-lines-properties.js";
import { textShorthandGroups } from "#src/css/translate/text/build/text-shorthands.js";
import { TYPOGRAPHY_MEMBERS, typographyGroups } from "#src/css/translate/text/typography-properties.js";
import { VIEW_TRANSITION_MEMBERS, viewTransitionGroups } from "#src/css/translate/scroll/view-transition-properties.js";
import { VISUAL_EFFECT_MEMBERS, visualEffectGroups } from "#src/css/translate/paint/visual-effect-properties.js";
import { wrapGroups } from "#src/css/translate/wrap/wrap-properties.js";
import { conditionsIn } from "#src/css/parse/conditions/media.js";
import { HasMarker } from "#src/css/parse/selectors/has-markers.js";
import { PART_MEMBERS, partGroups } from "#src/css/translate/state/part-properties.js";
import { asksControlState } from "#src/css/translate/state/control-states.js";

/**
 * A set of property groups a sheet opts into, apart from the built-in ones, so
 * a window whose sheets use none of it carries none of its parser.
 */
export interface LazyGroups {
  /** Whether a rule opts its sheet in; the sheet's rules, for one that depends on the others. */
  isNeededBy(rule: Rule, sheet: readonly Rule[]): boolean;
  /** The subpath of the runtime module (`winui-svelte/css` + it) that exports `exportName`. */
  subpath: string;
  exportName: string;
  /** Whether the groups read files a rule names, so the runtime module is told where the sheet is. */
  namesFiles?: true;
  groups(): PropertyGroup[];
}

function usesProperties(members: readonly string[]) {
  return (rule: Rule) => rule.declarations.some(declaration => members.includes(declaration.property) && !isRollback(declaration));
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

function asksContainerState({ media, customs }: Rule) {
  const isAsked = media !== undefined && conditionsIn(media).some(({ scroll, style }) => scroll !== undefined || style !== undefined);
  return isAsked || customs !== undefined;
}

const usesShadowMembers = usesProperties(SHADOW_MEMBERS);
const usesVisualStateMembers = usesProperties(VISUAL_STATE_MEMBERS);

function isVisualStateRule(rule: Rule) {
  const isStateMapped = [rule.state ?? [], rule.moreStates ?? []].flat().some(state => STATE_TARGETS.has(state));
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
    isNeededBy: usesBackground,
    subpath: "/background",
    exportName: "backgroundGroups",
    groups: backgroundGroups,
    namesFiles: true
  },
  {
    isNeededBy: usesBackgroundLayers,
    subpath: "/background-layers",
    exportName: "backgroundLayerGroups",
    groups: () => []
  },
  {
    isNeededBy: usesConicGradient,
    subpath: "/conic-gradient",
    exportName: "conicGradientGroups",
    groups: () => []
  },
  {
    isNeededBy: usesProperties(["transform", "transform-origin", "translate", "scale", "rotate", "transition", ...TRANSITION_MEMBERS]),
    subpath: "/transform",
    exportName: "transformGroups",
    groups: transformGroups
  },
  {
    isNeededBy: usesSolidTransforms,
    subpath: "/transform-3d",
    exportName: "solidTransformGroups",
    groups: () => solidTransformGroups()
  },
  {
    isNeededBy: usesProperties([OFFSET, ...OFFSET_MEMBERS]),
    subpath: "/motion-path",
    exportName: "offsetGroups",
    groups: offsetGroups
  },
  {
    isNeededBy: (rule, sheet) => usesEasedTransforms({
      rule,
      sheet
    }),
    subpath: "/transition-easing",
    exportName: "easedTransitionGroups",
    groups: () => easedTransitionGroups()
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
    isNeededBy: usesProperties([...ANIMATION_MEMBERS, COMPOSITION]),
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
    isNeededBy: usesProperties([...SCROLLER_MEMBERS, ...SCROLLER_SHORTHANDS]),
    subpath: "/scroller",
    exportName: "scrollerGroups",
    groups: scrollerGroups
  },
  {
    isNeededBy: usesProperties([...INTO_VIEW_MEMBERS, ...INTO_VIEW_SHORTHANDS]),
    subpath: "/into-view",
    exportName: "intoViewGroups",
    groups: () => intoViewGroups()
  },
  {
    isNeededBy: usesProperties(SCROLLBAR_COLOR_MEMBERS),
    subpath: "/scrollbar-color",
    exportName: "scrollbarColorGroups",
    groups: scrollbarColorGroups
  },
  {
    isNeededBy: usesProperties(TOUCH_MEMBERS),
    subpath: "/touch",
    exportName: "touchGroups",
    groups: touchGroups
  },
  {
    isNeededBy: usesProperties(INERT_MEMBERS),
    subpath: "/inert",
    exportName: "inertGroups",
    groups: () => inertGroups()
  },
  {
    isNeededBy: usesProperties(WINDOW_DRAG_MEMBERS),
    subpath: "/window-drag",
    exportName: "windowDragGroups",
    groups: () => windowDragGroups()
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
    groups: visualEffectGroups,
    namesFiles: true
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
    groups: cursorGroups,
    namesFiles: true
  },
  {
    isNeededBy: usesProperties(CONTROL_MEMBERS),
    subpath: "/control",
    exportName: "controlGroups",
    groups: controlGroups
  },
  {
    isNeededBy: usesTextLines,
    subpath: "/text-lines",
    exportName: "textLinesGroups",
    groups: textLinesGroups
  },
  {
    isNeededBy: usesProperties(TYPOGRAPHY_MEMBERS),
    subpath: "/typography",
    exportName: "typographyGroups",
    groups: typographyGroups
  },
  {
    isNeededBy: rule => usesShadowMembers(rule) || rule.declarations.some(isInsetShadow),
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
    isNeededBy: asksControlState,
    subpath: "/states",
    exportName: "stateGroups",
    groups: () => []
  },
  {
    isNeededBy: usesProperties(PART_MEMBERS),
    subpath: "/parts",
    exportName: "partGroups",
    groups: partGroups
  },
  {
    isNeededBy: usesProperties(SHAPE_MEMBERS),
    subpath: "/shape",
    exportName: "shapeGroups",
    groups: shapeGroups
  },
  {
    isNeededBy: usesProperties(OBJECT_MEMBERS),
    subpath: "/object-fit",
    exportName: "objectGroups",
    groups: objectGroups
  },
  {
    isNeededBy: usesProperties(BORDER_IMAGE_MEMBERS),
    subpath: "/border-image",
    exportName: "borderImageGroups",
    groups: borderImageGroups
  },
  {
    isNeededBy: usesProperties(SVG_GEOMETRY_MEMBERS),
    subpath: "/svg-geometry",
    exportName: "svgGeometryGroups",
    groups: svgGeometryGroups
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
    isNeededBy: usesAnchors,
    subpath: "/anchor-position",
    exportName: "anchoredGroups",
    groups: () => anchoredGroups()
  },
  {
    isNeededBy: usesGridFlow,
    subpath: "/grid-flow",
    exportName: "gridFlowGroups",
    groups: () => gridFlowGroups()
  },
  {
    isNeededBy: usesSizing,
    subpath: "/sizing",
    exportName: "sizingGroups",
    groups: sizingGroups
  },
  {
    isNeededBy: usesOverflowClip,
    subpath: "/overflow-clip",
    exportName: "overflowClipGroups",
    groups: () => overflowClipGroups()
  },
  {
    isNeededBy: usesBorderSides,
    subpath: "/border-sides",
    exportName: "borderSideGroups",
    groups: borderSideGroups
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
    isNeededBy: rule => rule.media !== undefined || rule.startingStyle === true || rule.customs !== undefined,
    subpath: "/queries",
    exportName: "queryGroups",
    groups: queryGroups
  },
  {
    isNeededBy: ({ media }) => media !== undefined && conditionsIn(media).some(({ query }) => query !== undefined),
    subpath: "/environment",
    exportName: "environmentGroups",
    groups: () => []
  },
  {
    isNeededBy: asksContainerState,
    subpath: "/container-states",
    exportName: "containerStateGroups",
    groups: () => []
  },
  {
    isNeededBy: rule => rule.layer !== undefined,
    subpath: "/layers",
    exportName: "layerGroups",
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
export const BUILD_GROUPS: readonly (() => PropertyGroup[])[] = [buildShorthandGroups, backgroundBuildGroups, paintShorthandGroups, textShorthandGroups, settledGroups, offsetBuildGroups];

/** Every group a build lowers a declaration with: the opt-in ones and the build's own. */
export function buildTimeGroups() {
  return [...LAZY_GROUPS.flatMap(lazy => lazy.groups()), ...BUILD_GROUPS.flatMap(build => build())];
}
