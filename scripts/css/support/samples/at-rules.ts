import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

// The file the @import samples name is beside this one: a sample is tried as a component at the root of the repository
const BOX = "<stack-panel class=\"list\"><border class=\"x\"></border><text-block class=\"t\" text=\"a\"></text-block></stack-panel>";

/** At-rules, and the features a media or container query may ask about. */
export const AT_RULE_SAMPLES: Samples = new Map([
  ["css.at-rules.apply", sample({
    css: "@mixin --a { opacity: 0.5; } .x { @apply --a; }",
    markup: BOX
  })],
  ["css.at-rules.mixin", sample({
    css: "@mixin --a { opacity: 0.5; }",
    markup: BOX
  })],
  ["css.at-rules.contents", sample({
    css: "@mixin --a { @contents; }",
    markup: BOX
  })],
  ["css.at-rules.private", sample({
    css: "@mixin --a { @private --b: 1px; }",
    markup: BOX
  })],
  ["css.at-rules.charset", sample({
    css: "@charset \"utf-8\"; .x { opacity: 0.5; }",
    markup: BOX
  })],
  ["css.at-rules.container", sample({
    css: ".list { container-type: inline-size; } @container (width > 100px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.container-query_optional", sample({
    css: ".list { container: side / inline-size; } @container side { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.anchor_position_queries", sample({
    css: ".list { container-type: anchored; } @container anchored(fallback: flip-block) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.scroll-state_queries", sample({
    css: ".list { container-type: scroll-state; } @container scroll-state(stuck: top) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.scroll-state_queries.stuck", sample({
    css: ".list { container-type: scroll-state; } @container scroll-state(stuck: top) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.scroll-state_queries.scrollable", sample({
    css: ".list { container-type: scroll-state; } @container scroll-state(scrollable: top) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.scroll-state_queries.scrolled", sample({
    css: ".list { container-type: scroll-state; } @container scroll-state(scrolled: top) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.scroll-state_queries.snapped", sample({
    css: ".list { container-type: scroll-state; } @container scroll-state(snapped: x) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.style_queries_for_custom_properties", sample({
    css: ".list { --kind: 1; } @container style(--kind: 1) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.container.style_queries_for_custom_properties.range_syntax", sample({
    css: ".list { --kind: 1; } @container style(--kind > 0) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.counter-style", sample({
    css: "@counter-style a { system: cyclic; symbols: \"a\"; }",
    markup: BOX
  })],
  ["css.at-rules.custom-media", sample({
    css: "@custom-media --wide (width > 100px); @media (--wide) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.font-face", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.WOFF", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.woff\"); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.WOFF_2", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.woff2\"); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values", sample({
    css: "@font-feature-values Gabriola { @styleset { fancy: 6; } } .t { font-family: Gabriola; font-variant-alternates: styleset(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.annotation", sample({
    css: "@font-feature-values Gabriola { @annotation { fancy: 1; } } .t { font-family: Gabriola; font-variant-alternates: annotation(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.character-variant", sample({
    css: "@font-feature-values Gabriola { @character-variant { fancy: 6; } } .t { font-family: Gabriola; font-variant-alternates: character-variant(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.ornaments", sample({
    css: "@font-feature-values Gabriola { @ornaments { fancy: 1; } } .t { font-family: Gabriola; font-variant-alternates: ornaments(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.styleset", sample({
    css: "@font-feature-values Gabriola { @styleset { fancy: 6; } } .t { font-family: Gabriola; font-variant-alternates: styleset(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.stylistic", sample({
    css: "@font-feature-values Gabriola { @stylistic { fancy: 2; } } .t { font-family: Gabriola; font-variant-alternates: stylistic(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.swash", sample({
    css: "@font-feature-values Gabriola { @swash { fancy: 1; } } .t { font-family: Gabriola; font-variant-alternates: swash(fancy); }",
    markup: BOX
  })],
  ["css.at-rules.font-feature-values.historical-forms", sample({
    css: "@font-feature-values Gabriola { @historical-forms { old: 1; } } .t { font-family: Gabriola; font-variant-alternates: historical-forms; }",
    markup: BOX
  })],
  ["css.at-rules.font-palette-values", sample({
    css: "@font-palette-values --a { font-family: A; base-palette: 1; }",
    markup: BOX
  })],
  ["css.at-rules.function", sample({
    css: "@function --twice(--a) { result: calc(var(--a) * 2); } .x { width: --twice(1px); }",
    markup: BOX
  })],
  ["css.at-rules.function.result", sample({
    css: "@function --one() { result: 1px; } .x { width: --one(); }",
    markup: BOX
  })],
  ["css.at-rules.import", sample({
    css: "@import \"./scripts/css/support/samples/imported.css\"; .x { opacity: 0.5; }",
    markup: BOX
  })],
  ["css.at-rules.import.layer", sample({
    css: "@import \"./scripts/css/support/samples/imported.css\" layer(base);",
    markup: BOX
  })],
  ["css.at-rules.import.supports", sample({
    css: "@import \"./scripts/css/support/samples/imported.css\" supports(display: grid);",
    markup: BOX
  })],
  ["css.at-rules.keyframes", sample({
    css: "@keyframes a { from { opacity: 0; } to { opacity: 1; } } .x { animation: a 1s; }",
    markup: BOX
  })],
  ["css.at-rules.keyframes.ignore_important_declarations", sample({
    css: "@keyframes a { from { opacity: 0 !important; } to { opacity: 1; } } .x { animation: a 1s; }",
    markup: BOX
  })],
  ["css.at-rules.keyframes.named_range_keyframes", sample({
    css: "@keyframes a { entry 0% { opacity: 0; } entry 100% { opacity: 1; } } .x { animation: a linear; animation-timeline: view(); }",
    markup: BOX
  })],
  ["css.at-rules.layer", sample({
    css: "@layer a { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.namespace", sample({
    css: "@namespace url(\"a\");",
    markup: BOX
  })],
  ["css.at-rules.page", sample({
    css: "@page { margin: 1px; }",
    markup: BOX
  })],
  ["css.at-rules.position-try", sample({
    css: "@position-try --a { top: 0; }",
    markup: BOX
  })],
  ["css.at-rules.property", sample({
    css: "@property --x { syntax: \"<length>\"; inherits: false; initial-value: 3px; } .x { width: var(--x); }",
    markup: BOX
  })],
  ["css.at-rules.property.inherits", sample({
    css: "@property --x { syntax: \"<length>\"; inherits: true; initial-value: 3px; }",
    markup: BOX
  })],
  ["css.at-rules.property.initial-value", sample({
    css: "@property --x { syntax: \"<length>\"; inherits: false; initial-value: 3px; }",
    markup: BOX
  })],
  ["css.at-rules.property.syntax", sample({
    css: "@property --x { syntax: \"<color>\"; inherits: false; initial-value: red; }",
    markup: BOX
  })],
  ["css.at-rules.scope", sample({
    css: "@scope (.list) to (.t) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.starting-style", sample({
    css: ".x { opacity: 1; transition: opacity 0.2s; @starting-style { opacity: 0; } }",
    markup: BOX
  })],
  ["css.at-rules.supports", sample({
    css: "@supports (display: grid) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.supports.at-rule", sample({
    css: "@supports at-rule(@layer) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.supports.font-format", sample({
    css: "@supports font-format(woff2) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.supports.font-tech", sample({
    css: "@supports font-tech(variations) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.supports.named-feature", sample({
    css: "@supports named-feature(a) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.supports.selector", sample({
    css: "@supports selector(:hover) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.view-transition", sample({
    css: "@view-transition { navigation: auto; }",
    markup: BOX
  })],
  ["css.at-rules.media", sample({
    css: "@media screen { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.font-face.ascent-override", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); ascent-override: 90%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.descent-override", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); descent-override: 10%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-display", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-display: swap; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-feature-settings", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-feature-settings: \"liga\" 1; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-stretch", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-stretch: 75% 125%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-style", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-style: italic; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-variant", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-variant: normal; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-variation-settings", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-variation-settings: \"wght\" 400; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-weight", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-weight: 100 900; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-width", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); font-width: 100%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.line-gap-override", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); line-gap-override: 0%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.size-adjust", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); size-adjust: 90%; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.unicode-range", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); unicode-range: U+0025-00FF; }",
    markup: BOX
  })],
  ["css.at-rules.font-face.font-family", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.src", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\"); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.src.format_keyword", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\") format(truetype); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.src.tech_keyword", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\") tech(variations); }",
    markup: BOX
  })],
  ["css.at-rules.font-face.src.format_variations", sample({
    css: "@font-face { font-family: \"A\"; src: url(\"./a.ttf\") format(\"truetype-variations\"); }",
    markup: BOX
  })],
  ["css.at-rules.media.-webkit-device-pixel-ratio", sample({
    css: "@media (-webkit-device-pixel-ratio: 2) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.-webkit-max-device-pixel-ratio", sample({
    css: "@media (-webkit-max-device-pixel-ratio: 2) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.-webkit-min-device-pixel-ratio", sample({
    css: "@media (-webkit-min-device-pixel-ratio: 2) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.-webkit-transform-3d", sample({
    css: "@media (-webkit-transform-3d) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.any-hover", sample({
    css: "@media (any-hover: hover) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.any-pointer", sample({
    css: "@media (any-pointer: fine) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.aspect-ratio", sample({
    css: "@media (aspect-ratio > 1/1) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.calc", sample({
    css: "@media (width > calc(10px + 1px)) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color", sample({
    css: "@media (color) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color-gamut", sample({
    css: "@media (color-gamut: p3) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color-gamut.p3", sample({
    css: "@media (color-gamut: p3) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color-gamut.rec2020", sample({
    css: "@media (color-gamut: rec2020) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color-gamut.srgb", sample({
    css: "@media (color-gamut: srgb) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.color-index", sample({
    css: "@media (color-index) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.device-aspect-ratio", sample({
    css: "@media (device-aspect-ratio > 1/1) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.device-height", sample({
    css: "@media (device-height > 1px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.device-width", sample({
    css: "@media (device-width > 1px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.device-posture", sample({
    css: "@media (device-posture: folded) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode", sample({
    css: "@media (display-mode: fullscreen) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-state", sample({
    css: "@media (display-state: maximized) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.dynamic-range", sample({
    css: "@media (dynamic-range: high) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.forced-colors", sample({
    css: "@media (forced-colors: active) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.grid", sample({
    css: "@media (grid: 0) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.height", sample({
    css: "@media (height > 1px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.horizontal-viewport-segments", sample({
    css: "@media (horizontal-viewport-segments: 1) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.vertical-viewport-segments", sample({
    css: "@media (vertical-viewport-segments: 1) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.hover", sample({
    css: "@media (hover: hover) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.inverted-colors", sample({
    css: "@media (inverted-colors: inverted) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.monochrome", sample({
    css: "@media (monochrome) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.nested-queries", sample({
    css: "@media ((width > 1px) and (height > 1px)) or (hover) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.or_syntax", sample({
    css: "@media (width > 1px) or (height > 1px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.orientation", sample({
    css: "@media (orientation: landscape) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.overflow-block", sample({
    css: "@media (overflow-block: scroll) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.overflow-inline", sample({
    css: "@media (overflow-inline: scroll) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.pointer", sample({
    css: "@media (pointer: fine) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.prefers-color-scheme", sample({
    css: "@media (prefers-color-scheme: dark) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  // The scheme of an element is the one the elements around it give it
  ["css.at-rules.media.prefers-color-scheme.respects-inherited-scheme", sample({
    css: ".list { color-scheme: dark; } @media (prefers-color-scheme: dark) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.prefers-contrast", sample({
    css: "@media (prefers-contrast: more) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.prefers-reduced-data", sample({
    css: "@media (prefers-reduced-data: reduce) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.prefers-reduced-motion", sample({
    css: "@media (prefers-reduced-motion: reduce) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.prefers-reduced-transparency", sample({
    css: "@media (prefers-reduced-transparency: reduce) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.range_syntax", sample({
    css: "@media (100px < width <= 200px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.resizable", sample({
    css: "@media (resizable: true) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.resolution", sample({
    css: "@media (resolution >= 2dppx) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.scripting", sample({
    css: "@media (scripting: enabled) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.update", sample({
    css: "@media (update: fast) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.video-dynamic-range", sample({
    css: "@media (video-dynamic-range: high) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.width", sample({
    css: "@media (width >= 100px) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.browser", sample({
    css: "@media (display-mode: browser) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.fullscreen", sample({
    css: "@media (display-mode: fullscreen) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.minimal-ui", sample({
    css: "@media (display-mode: minimal-ui) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.picture-in-picture", sample({
    css: "@media (display-mode: picture-in-picture) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.standalone", sample({
    css: "@media (display-mode: standalone) { .x { opacity: 0.5; } }",
    markup: BOX
  })],
  ["css.at-rules.media.display-mode.window-controls-overlay", sample({
    css: "@media (display-mode: window-controls-overlay) { .x { opacity: 0.5; } }",
    markup: BOX
  })]
]);
