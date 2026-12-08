import { ANIMATION_TICKS, BEGIN_TICKS, BOLD_WEIGHT, DASH_COUNT, DATE_TOLERANCE_MILLISECONDS, DURATION_TYPE_TIME_SPAN, PICKED_DATE, PNG_BYTES, POLYGON_POINT_COUNT, REPEAT_TYPE_FOREVER, SUGGESTION_COUNT, SVG_TEXT } from "#test/mount/harness/behaviour-constants.ts";
import type { BehaviourKit } from "#test/mount/harness/behaviour-kit.ts";
import * as bindings from "#src/components/generated/bindings.js";
import { ticksDate } from "#src/components/values/values.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { read } from "#src/renderer/host/values/reflect.js";
import assert from "node:assert/strict";
import { flushSync } from "svelte";
import { boundOver, open } from "#test/mount/harness/samples.svelte.ts";
import { sizeOf } from "#test/mount/harness/slots.svelte.ts";

/** Values the props are converted into. */
export function checkValueBehaviours({ check, connectorFor, checkProps }: BehaviourKit) {
  const animation = new bindings.DoubleAnimation();
  checkProps({
    name: "a duration text is a time span (DoubleAnimation.duration)",
    component: "DoubleAnimation",
    control: animation,
    props: {
      duration: "0.3s"
    },
    verify() {
      assert.ok(animation.duration.timeSpan.duration === ANIMATION_TICKS, "duration \"0.3s\" is not 3,000,000 ticks");
      assert.ok(animation.duration.type === DURATION_TYPE_TIME_SPAN, "duration \"0.3s\" is not a time span");
    }
  });
  const repeating = new bindings.DoubleAnimation();
  checkProps({
    name: "a repeat text is a repeat behavior (DoubleAnimation.repeatBehavior)",
    component: "DoubleAnimation",
    control: repeating,
    props: {
      repeatBehavior: "forever"
    },
    verify() {
      assert.ok(repeating.repeatBehavior.type === REPEAT_TYPE_FOREVER, "repeatBehavior \"forever\" is not Forever");
    }
  });
  const delayed = new bindings.DoubleAnimation();
  checkProps({
    name: "a nullable time span text is written (DoubleAnimation.beginTime)",
    component: "DoubleAnimation",
    control: delayed,
    props: {
      beginTime: "100ms"
    },
    verify() {
      assert.ok(delayed.beginTime?.duration === BEGIN_TICKS, "beginTime \"100ms\" did not reach the animation");
    }
  });
  const block = new bindings.TextBlock();
  checkProps({
    name: "a font weight name is a weight (TextBlock.fontWeight)",
    component: "TextBlock",
    control: block,
    props: {
      fontWeight: "bold"
    },
    verify() {
      assert.ok(block.fontWeight.weight === BOLD_WEIGHT, "fontWeight \"bold\" is not 700");
    }
  });
  const polygon = new bindings.Polygon();
  checkProps({
    name: "text of coordinate pairs is a point collection (Polygon.points)",
    component: "Polygon",
    control: polygon,
    props: {
      points: "0,0 10,0 10,10"
    },
    verify() {
      assert.ok(
        sizeOf({
          control: polygon,
          property: "points"
        }) === POLYGON_POINT_COUNT, "points \"0,0 10,0 10,10\" are not three points"
      );
    }
  });
  const rectangle = new bindings.Rectangle();
  checkProps({
    name: "an array of numbers is a double collection (Rectangle.strokeDashArray)",
    component: "Rectangle",
    control: rectangle,
    props: {
      strokeDashArray: [4, 2]
    },
    verify() {
      assert.ok(
        sizeOf({
          control: rectangle,
          property: "strokeDashArray"
        }) === DASH_COUNT, "strokeDashArray [4, 2] is not two numbers"
      );
    }
  });
  const suggest = new bindings.AutoSuggestBox();
  checkProps({
    name: "an array is a collection of boxed items (AutoSuggestBox.itemsSource)",
    component: "AutoSuggestBox",
    control: suggest,
    props: {
      itemsSource: ["one", "two"]
    },
    verify() {
      const items = bindings.IVector_Object.from(read(suggest, "itemsSource"));
      assert.ok(items.size === SUGGESTION_COUNT, "itemsSource [\"one\", \"two\"] is not a collection of two");
    }
  });
  const path = new bindings.Path();
  checkProps({
    name: "path data makes a geometry (Path.data)",
    component: "Path",
    control: path,
    props: {
      data: "M0,0 L10,10"
    },
    verify() {
      assert.ok(path.data !== null, "the path data made no geometry");
    }
  });

  check({
    name: "an .svg source string makes an SvgImageSource (Image.source)",
    action() {
      const image = new bindings.Image();
      const close = open({
        connect: connectorFor("Image"),
        control: image,
        props: {
          source: "ms-appx:///Assets/missing.svg"
        },
        bound: {}
      });
      flushSync();
      const source = bindings.projectAs(image.source, bindings.SvgImageSource);
      assert.ok(source.uriSource.absoluteUri.endsWith(".svg"), "the source is not an SVG image of that URI");
      close();
    }
  });

  check({
    name: "SVG bytes make an SvgImageSource, other bytes a BitmapImage (Image.source)",
    action() {
      const svgImage = new bindings.Image();
      const bitmapImage = new bindings.Image();
      const closeSvg = open({
        connect: connectorFor("Image"),
        control: svgImage,
        props: {
          source: new TextEncoder().encode(SVG_TEXT)
        },
        bound: {}
      });
      const closeBitmap = open({
        connect: connectorFor("Image"),
        control: bitmapImage,
        props: {
          source: PNG_BYTES
        },
        bound: {}
      });
      flushSync();
      assert.ok(
        bindings.projectAs(svgImage.source, bindings.SvgImageSource) !== null,
        "SVG bytes made no SvgImageSource"
      );
      assert.ok(
        bindings.projectAs(bitmapImage.source, bindings.BitmapImage) !== null,
        "PNG bytes made no BitmapImage"
      );
      closeSvg();
      closeBitmap();
    }
  });

  const player = new bindings.MediaPlayerElement();
  checkProps({
    name: "a URI string makes a MediaSource (MediaPlayerElement.source)",
    component: "MediaPlayerElement",
    control: player,
    props: {
      source: "https://example.com/clip.mp4"
    },
    verify() {
      assert.ok(read(player, "source") !== null, "the URI made no media source");
    }
  });

  check({
    name: "a bindable date reaches the picker (DatePicker.date)",
    action() {
      const picker = new bindings.DatePicker();
      const state = $state<Record<string, NativeValue>>({ date: PICKED_DATE });
      const close = open({
        connect: connectorFor("DatePicker"),
        control: picker,
        props: {},
        bound: boundOver({
          state,
          name: "DatePicker"
        })
      });
      flushSync();
      const shown = ticksDate(picker.date.universalTime);
      const isNearPicked = Math.abs(shown.getTime() - PICKED_DATE.getTime()) < DATE_TOLERANCE_MILLISECONDS;
      assert.ok(isNearPicked, `the state's Date reached the picker as ${shown.toISOString()}`);
      close();
    }
  });

  check({
    name: "a string is boxed for an object property (Button.content)",
    action() {
      const button = new bindings.Button();
      const close = open({
        connect: connectorFor("Button"),
        control: button,
        props: {
          content: "OK"
        },
        bound: {}
      });
      flushSync();
      assert.ok(button.content !== null, "the content was not written");
      close();
    }
  });
}
