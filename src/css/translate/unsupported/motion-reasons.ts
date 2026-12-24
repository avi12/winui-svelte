import type { UnsupportedArea } from "./area.ts";

const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";
const WHOLE_BOX = "WinUI pivots about the element's whole box, its border and padding included; write border-box, or a transform-origin in px";
const ONE_OWNER = "WinUI gives a touch to the scroll viewer or to the element, never one direction or the pinch alone; write auto or none, or set the manipulationMode prop";
const TRIGGERS = "WinUI starts an animation when its rule applies; run it by the scroll position itself with animation-timeline: view(), or give the element a class from the scroll viewer's onviewchanged";

/** Transforms, transitions, animations, scrolling and view transitions. */
export const MOTION_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["transform"],
      reason: `a transform ${OPT_IN}`
    },
    {
      names: ["transition"],
      reason: `a transition ${OPT_IN}`
    },
    {
      names: ["animation"],
      reason: `an animation ${OPT_IN}`
    },
    {
      names: ["offset", "offset-path"],
      reason: `a motion path ${OPT_IN}`
    },
    {
      names: ["will-change"],
      reason: "WinUI composes every element on the graphics card already; leave it out"
    },
    {
      names: [
        "animation-trigger",
        "timeline-trigger",
        "timeline-trigger-activation-range",
        "timeline-trigger-activation-range-end",
        "timeline-trigger-activation-range-start",
        "timeline-trigger-active-range",
        "timeline-trigger-active-range-end",
        "timeline-trigger-active-range-start",
        "timeline-trigger-name",
        "timeline-trigger-source",
        "trigger-scope"
      ],
      reason: TRIGGERS
    },
    {
      names: ["scrollbar-gutter"],
      reason: "WinUI's scroll bars lie over the content and take no room; give the content a padding on that side"
    },
    {
      names: ["scroll-marker-group", "scroll-target-group"],
      reason: "WinUI makes no scroll markers from a style; write a <pips-pager>, a <selector-bar> or an <annotated-scroll-bar> and scroll with changeView"
    },
    {
      names: ["view-transition-class"],
      reason: "the picture a WinUI connected animation flies is no element a rule can match; view-transition-name pairs the elements"
    },
    {
      names: ["view-transition-scope"],
      reason: "a view transition is of the whole window: document.startViewTransition pairs the elements by their view-transition-name wherever they are"
    },
    {
      names: ["overlay"],
      reason: "WinUI keeps a flyout, a popup or a dialog on top until its own closing animation ends; there is nothing to hold there"
    },
    {
      names: ["interest-delay", "interest-delay-end", "interest-delay-start"],
      reason: "WinUI decides how long the pointer rests before a tooltip shows; open a flyout from onpointerentered for a delay of your own"
    }
  ],
  values: [
    {
      properties: ["transform-style"],
      values: ["flat"],
      reason: "WinUI keeps an element in the 3D space of the one around it, as preserve-3d does; leave the declaration out"
    },
    {
      properties: ["transform-box"],
      values: ["content-box", "fill-box"],
      reason: WHOLE_BOX
    },
    {
      properties: ["offset-path"],
      values: ["content-box", "fill-box", "margin-box", "padding-box"],
      reason: "a path is laid in the whole box of the element around, its border and padding included; write border-box"
    },
    {
      properties: ["scrollbar-width"],
      values: ["thin"],
      reason: "WinUI's scroll bar is a thin line until the pointer is over it, and its full width is fixed in its template; write auto or none"
    },
    {
      properties: ["touch-action"],
      values: ["pan-x", "pan-y", "pan-left", "pan-right", "pan-up", "pan-down", "pinch-zoom"],
      reason: ONE_OWNER
    },
    {
      properties: ["offset-path", "offset"],
      values: ["url("],
      reason: "a WinUI element cannot name an SVG shape; write its data in path()"
    }
  ]
};
