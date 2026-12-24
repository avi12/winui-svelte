import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

const PANEL = "<stack-panel class=\"list\"><border class=\"x\"></border><button class=\"b\">hi</button><check-box class=\"c\"></check-box><text-box class=\"f\" header=\"Name\"></text-box><text-block class=\"t\" text=\"a\"></text-block></stack-panel>";
const PLAYER = "<media-player-element class=\"x\"></media-player-element>";
const EXPANDER = "<stack-panel class=\"list\"><expander class=\"x\" header=\"a\"></expander></stack-panel>";
const NUMBER = "<number-box class=\"n\" minimum=\"0\" maximum=\"10\"></number-box>";
const POPUP = "<popup class=\"x\"><border></border></popup>";
const FORM = "<script>import { Form } from \"winui-svelte/forms\";</script><Form class=\"x\"></Form>";
const ONLY_CHILD = "<stack-panel class=\"list\"><border id=\"one\" class=\"x\"></border></stack-panel>";

/** Selectors, each against markup that has something for it to match. */
export const SELECTOR_SAMPLES: Samples = new Map([
  ["css.selectors.active", sample({
    css: ".b:active { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.active-view-transition", sample({
    css: ".x:active-view-transition { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.active-view-transition-type", sample({
    css: ".x:active-view-transition-type(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.after", sample({
    css: ".x::after { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.any-link", sample({
    css: ".x:any-link { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.attribute", sample({
    css: "[header] { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.attribute.case_insensitive_modifier", sample({
    css: "[header=\"name\" i] { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.attribute.case_sensitive_modifier", sample({
    css: "[header=\"Name\" s] { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.autofill", sample({
    css: ".f:autofill { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.backdrop", sample({
    css: ".x::backdrop { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.before", sample({
    css: ".x::before { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.buffering", sample({
    css: ".x:buffering { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.checked", sample({
    css: ".c:checked { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.checkmark", sample({
    css: ".x::checkmark { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.child", sample({
    css: ".list > .x { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.class", sample({
    css: ".x { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.column", sample({
    css: ".x::column { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.cue", sample({
    css: ".x::cue { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.default", sample({
    css: ".b:default { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.defined", sample({
    css: ".x:defined { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.descendant", sample({
    css: ".list .x { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.details-content", sample({
    css: ".x::details-content { opacity: 0.5; }",
    markup: EXPANDER
  })],
  ["css.selectors.dir", sample({
    css: ".x:dir(rtl) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.disabled", sample({
    css: ".b:disabled { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.empty", sample({
    css: ".x:empty { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.enabled", sample({
    css: ".b:enabled { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.field-content", sample({
    css: ".f::field-content { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.file-selector-button", sample({
    css: ".f::file-selector-button { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.first", sample({
    css: "@page :first { margin: 1px; }",
    markup: PANEL
  })],
  ["css.selectors.first-child", sample({
    css: ".x:first-child { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.first-letter", sample({
    css: ".t::first-letter { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.first-line", sample({
    css: ".t::first-line { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.first-of-type", sample({
    css: "border:first-of-type { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.focus", sample({
    css: ".f:focus { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.focus-visible", sample({
    css: ".f:focus-visible { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.focus-within", sample({
    css: ".list:focus-within { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.fullscreen", sample({
    css: ".x:fullscreen { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.future", sample({
    css: ".x:future { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.grammar-error", sample({
    css: ".x::grammar-error { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.has", sample({
    css: ".list:has(> .x) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.has-slotted", sample({
    css: ".x:has-slotted { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.heading", sample({
    css: ".x:heading { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.headingfunction", sample({
    css: ".x:heading(1) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.highlight", sample({
    css: ".x::highlight(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.host", sample({
    css: ":host { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.host-context", sample({
    css: ":host-context(.a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.hostfunction", sample({
    css: ":host(.a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.hover", sample({
    css: ".x:hover { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.id", sample({
    css: "#one { opacity: 0.5; }",
    markup: ONLY_CHILD
  })],
  ["css.selectors.in-range", sample({
    css: ".n:in-range { opacity: 0.5; }",
    markup: NUMBER
  })],
  ["css.selectors.indeterminate", sample({
    css: ".c:indeterminate { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.indeterminate.checkbox", sample({
    css: ".c:indeterminate { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.indeterminate.progress", sample({
    css: ".x:indeterminate { opacity: 0.5; }",
    markup: "<progress-bar class=\"x\"></progress-bar>"
  })],
  ["css.selectors.indeterminate.radio", sample({
    css: ".x:indeterminate { opacity: 0.5; }",
    markup: "<radio-button class=\"x\"></radio-button>"
  })],
  ["css.selectors.interest-button", sample({
    css: ".x::interest-button { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.interest-source", sample({
    css: ".x:interest-source { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.interest-target", sample({
    css: ".x:interest-target { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.invalid", sample({
    css: ".f:invalid { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.invalid.form", sample({
    css: ".x:invalid { opacity: 0.5; }",
    markup: FORM
  })],
  ["css.selectors.is", sample({
    css: ".list :is(.x, .b) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.lang", sample({
    css: ".x:lang(en) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.lang.argument_list", sample({
    css: ".x:lang(en, fr) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.lang.wildcards", sample({
    css: ".x:lang(\\*-US) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.last-child", sample({
    css: ".t:last-child { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.last-of-type", sample({
    css: "border:last-of-type { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.left", sample({
    css: "@page :left { margin: 1px; }",
    markup: PANEL
  })],
  ["css.selectors.link", sample({
    css: ".x:link { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.list", sample({
    css: ".x, .b { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.marker", sample({
    css: ".x::marker { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.modal", sample({
    css: ".x:modal { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.muted", sample({
    css: ".x:muted { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.navigation-source", sample({
    css: ".x:navigation-source { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nesting", sample({
    css: ".list { & .x { opacity: 0.5; } }",
    markup: PANEL
  })],
  ["css.selectors.nesting.at-scope", sample({
    css: "@scope (.list) { & .x { opacity: 0.5; } }",
    markup: PANEL
  })],
  ["css.selectors.next-sibling", sample({
    css: ".x + .b { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.not", sample({
    css: ".x:not(.b) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.not.selector_list", sample({
    css: ".x:not(.b, .c) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-child", sample({
    css: ".x:nth-child(2n + 1) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-child.of_syntax", sample({
    css: ".b:nth-child(1 of .b) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-last-child", sample({
    css: ".t:nth-last-child(1) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-last-child.of_syntax", sample({
    css: ".b:nth-last-child(1 of .b) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-last-of-type", sample({
    css: "border:nth-last-of-type(1) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.nth-of-type", sample({
    css: "border:nth-of-type(1) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.only-child", sample({
    css: ".x:only-child { opacity: 0.5; }",
    markup: ONLY_CHILD
  })],
  ["css.selectors.only-of-type", sample({
    css: "border:only-of-type { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.open", sample({
    css: ".x:open { opacity: 0.5; }",
    markup: EXPANDER
  })],
  ["css.selectors.optional", sample({
    css: ".f:optional { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.out-of-range", sample({
    css: ".n:out-of-range { opacity: 0.5; }",
    markup: NUMBER
  })],
  ["css.selectors.part", sample({
    css: ".x::part(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.past", sample({
    css: ".x:past { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.paused", sample({
    css: ".x:paused { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.picker", sample({
    css: ".x::picker(select) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.picker-icon", sample({
    css: ".x::picker-icon { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.picture-in-picture", sample({
    css: ".x:picture-in-picture { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.placeholder", sample({
    css: ".f::placeholder { color: red; }",
    markup: PANEL
  })],
  ["css.selectors.placeholder-shown", sample({
    css: ".f:placeholder-shown { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.playing", sample({
    css: ".x:playing { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.popover-open", sample({
    css: ".x:popover-open { opacity: 0.5; }",
    markup: POPUP
  })],
  ["css.selectors.read-only", sample({
    css: ".f:read-only { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.read-write", sample({
    css: ".f:read-write { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.required", sample({
    css: ".f:required { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.right", sample({
    css: "@page :right { margin: 1px; }",
    markup: PANEL
  })],
  ["css.selectors.root", sample({
    css: ":root { --a: 1px; }",
    markup: PANEL
  })],
  ["css.selectors.scope", sample({
    css: "@scope (.list) { :scope { opacity: 0.5; } }",
    markup: PANEL
  })],
  ["css.selectors.scroll-button", sample({
    css: ".x::scroll-button(*) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.scroll-marker", sample({
    css: ".x::scroll-marker { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.scroll-marker-group", sample({
    css: ".x::scroll-marker-group { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.seeking", sample({
    css: ".x:seeking { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.selection", sample({
    css: ".f::selection { background-color: red; }",
    markup: PANEL
  })],
  ["css.selectors.selection.text-decoration", sample({
    css: ".f::selection { text-decoration: underline; }",
    markup: PANEL
  })],
  ["css.selectors.slotted", sample({
    css: ".x::slotted(b) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.spelling-error", sample({
    css: ".x::spelling-error { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.stalled", sample({
    css: ".x:stalled { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.state", sample({
    css: ".x:state(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.subsequent-sibling", sample({
    css: ".x ~ .t { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.target", sample({
    css: ".x:target { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.target-after", sample({
    css: ".x:target-after { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.target-before", sample({
    css: ".x:target-before { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.target-current", sample({
    css: ".x:target-current { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.target-text", sample({
    css: ".x::target-text { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.type", sample({
    css: "border { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.universal", sample({
    css: ".list > * { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.user-invalid", sample({
    css: ".f:user-invalid { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.user-valid", sample({
    css: ".f:user-valid { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.valid", sample({
    css: ".f:valid { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.valid.form", sample({
    css: ".x:valid { opacity: 0.5; }",
    markup: FORM
  })],
  ["css.selectors.view-transition", sample({
    css: ".x::view-transition { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.view-transition-group", sample({
    css: ".x::view-transition-group(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.view-transition-image-pair", sample({
    css: ".x::view-transition-image-pair(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.view-transition-new", sample({
    css: ".x::view-transition-new(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.view-transition-old", sample({
    css: ".x::view-transition-old(a) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.visited", sample({
    css: ".x:visited { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.volume-locked", sample({
    css: ".x:volume-locked { opacity: 0.5; }",
    markup: PLAYER
  })],
  ["css.selectors.where", sample({
    css: ".list :where(.x) { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.xr-overlay", sample({
    css: ".x:xr-overlay { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.namespace", sample({
    css: "svg|a { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.type.namespaces", sample({
    css: "*|border { opacity: 0.5; }",
    markup: PANEL
  })],
  ["css.selectors.universal.namespaces", sample({
    css: "*|* { opacity: 0.5; }",
    markup: PANEL
  })]
]);
