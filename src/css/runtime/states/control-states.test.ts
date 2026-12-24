import { controlStateSupport } from "./control-states.ts";
import { ControlState } from "#src/css/parse/selectors/parts/control-state.js";
import { control, fake, fakeNative } from "#src/css/runtime/runtime/test-support/fixtures.js";
import type { PseudoState } from "#src/css/translate/types.js";
import { reportField } from "#src/forms/fields/field-report.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// A control whose class has the dependency properties given, and what WinUI calls when one changes.
function watchedControl({ properties, watched = [] }: {
  properties: Record<string, NativeValue>;
  watched?: readonly string[];
}) {
  const callbacks = new Map<number, () => void>();
  let tokens = 0;
  const keys = Object.fromEntries(watched.map(name => [`${name}Property`, { name }]));
  const target = control({
    ...properties,
    constructor: control(keys),
    registerPropertyChangedCallback(_key: object, callback: () => void) {
      tokens++;
      callbacks.set(tokens, callback);
      return tokens;
    },
    unregisterPropertyChangedCallback: (_key: object, token: number) => callbacks.delete(token)
  });
  return {
    target,
    watching: () => callbacks.size,
    change(values: Record<string, NativeValue>) {
      Object.assign(target.properties, values);
      for (const callback of callbacks.values()) {
        callback();
      }
    }
  };
}

function plainControl(properties: Record<string, NativeValue>) {
  return watchedControl({ properties }).target;
}

// Follows a state of a control: whether it is in it now, and each answer after a change.
function follow({ target, state }: {
  target: object;
  state: PseudoState;
}) {
  const support = controlStateSupport({
    state,
    control: target
  });
  const read = (property: string) => fake(target).properties[property];
  const answers: boolean[] = [];
  const stops = support?.watch?.({
    control: target,
    native: fakeNative,
    changed: () => answers.push(support.initially?.(read) === true)
  }) ?? [];
  return {
    isNow: () => support?.initially?.(read) === true,
    answers,
    stop() {
      for (const stop of stops) {
        stop();
      }
    },
    listening: stops.length
  };
}

test("a property with no event of its own is followed through its dependency property", () => {
  const { target, change, watching } = watchedControl({
    properties: {
       isReadOnly: false 
    },
    watched: ["isReadOnly"]
  });
  const readOnly = follow({
    target,
    state: ControlState.READ_ONLY
  });
  assert.equal(readOnly.isNow(), false);
  change({ isReadOnly: true });
  assert.deepEqual(readOnly.answers, [true]);
  readOnly.stop();
  assert.equal(watching(), 0);
});

test("whatever cannot be written into is read-only, and a disabled field too", () => {
  for (const [properties, isWritable] of [
    [{}, false],
    [{ isReadOnly: false }, true],
    [{ placeholderText: "" }, true],
    [{
      placeholderText: "",
      isEditable: false
    }, false],
    [{
      isReadOnly: false,
      isEnabled: false
    }, false]
  ] as const) {
    const target = plainControl(properties);
    assert.equal(
      follow({
      target,
      state: ControlState.READ_WRITE
    }).isNow(), isWritable, JSON.stringify(properties)
    );
    assert.equal(
      follow({
      target,
      state: ControlState.READ_ONLY
    }).isNow(), !isWritable
    );
  }
});

test("a placeholder shows while its field is blank", () => {
  for (const [properties, isShown] of [
    [{
      placeholderText: "Name",
      text: ""
    }, true],
    [{
      placeholderText: "Name",
      text: "a"
    }, false],
    [{
      placeholderText: "",
      text: ""
    }, false],
    [{
      placeholderText: "Secret",
      password: ""
    }, true],
    [{
      placeholderText: "Pick",
      selectedIndex: -1
    }, true],
    [{
      placeholderText: "Pick",
      selectedIndex: 0
    }, false],
    [{
      placeholderText: "Day",
      date: null
    }, true]
  ] as const) {
    assert.equal(
      follow({
      target: plainControl(properties),
      state: ControlState.PLACEHOLDER_SHOWN
    }).isNow(), isShown, JSON.stringify(properties)
    );
  }
});

test("a range is the control's own limits, and none without a limit", () => {
  const limits = {
    minimum: 0,
    maximum: 10
  };
  for (const [properties, isIn, isOut] of [
    [{
      ...limits,
      value: 5
    }, true, false],
    [{
      ...limits,
      value: 12
    }, false, true],
    [{
      ...limits,
      value: Number.NaN
    }, false, false],
    [{
      value: 5,
      minimum: -Number.MAX_VALUE,
      maximum: Number.MAX_VALUE
    }, false, false]
  ] as const) {
    const target = plainControl(properties);
    const answers = [ControlState.IN_RANGE, ControlState.OUT_OF_RANGE].map(state => follow({
      target,
      state
    }).isNow());
    assert.deepEqual(answers, [isIn, isOut], JSON.stringify(properties));
  }
});

test("a player's states follow the player it is given, and the next one", () => {
  const session = Object.assign(control({}), { playbackState: 4 });
  const { target, change } = watchedControl({
    properties: {
       mediaPlayer: null 
    },
    watched: ["mediaPlayer"]
  });
  const playing = follow({
    target,
    state: ControlState.PLAYING
  });
  const paused = follow({
    target,
    state: ControlState.PAUSED
  });
  assert.equal(paused.isNow(), true, "with nothing to play it does not play");
  const player = Object.assign(control({}), {
    playbackSession: session,
    isMuted: false
  });
  change({ mediaPlayer: player });
  assert.deepEqual(playing.answers, [false]);
  session.playbackState = 3;
  session.handlers.get("PlaybackStateChanged")?.();
  assert.equal(playing.isNow(), true);
  assert.equal(paused.isNow(), false);
  playing.stop();
  paused.stop();
  assert.equal(session.handlers.size, 0);
  assert.equal(
    follow({
    target: plainControl({}),
    state: ControlState.PAUSED
  }).listening, 0, "a border has no player"
  );
});

test("a form's answers reach the states of its fields, before and after the field joins", () => {
  const target = plainControl({});
  const states = [ControlState.REQUIRED, ControlState.INVALID, ControlState.USER_INVALID, ControlState.VALID, ControlState.OUT_OF_RANGE];
  const followed = states.map(state => follow({
    target,
    state
  }));
  assert.deepEqual(followed.map(each => each.isNow()), [false, false, false, false, false]);
  const report = {
    isRequired: true,
    isValid: false,
    isAnswered: false,
    isOutOfRange: null
  };
  reportField({
    control: target,
    report
  });
  assert.deepEqual(followed.map(each => each.isNow()), [true, true, false, false, false]);
  reportField({
    control: target,
    report: {
      ...report,
      isAnswered: true,
      isOutOfRange: true
    }
  });
  assert.deepEqual(followed.map(each => each.isNow()), [true, true, true, false, true]);
  reportField({
    control: target,
    report: null
  });
  assert.deepEqual(followed.map(each => each.isNow()), [false, false, false, false, false]);
  assert.deepEqual(followed[0]?.answers, [true, true, false]);
});

test("a language is in a range as :lang() takes it", () => {
  for (const [language, range, isIn] of [
    ["en-US", "en", true],
    ["de-Latn-CH", "de-CH", true],
    ["de-CH", "*-CH", true],
    ["en-US", "e", false],
    ["de", "de-CH", false],
    ["de-x-CH", "de-CH", false],
    ["", "*", false]
  ] as const) {
    assert.equal(
      follow({
      target: plainControl({ language }),
      state: `lang-${range}`
    }).isNow(), isIn, `${language} in ${range}`
    );
  }
});

test("an inherited property is watched on every element that holds the one asked", () => {
  const holder = watchedControl({
    properties: {
       flowDirection: 0 
    },
    watched: ["flowDirection"]
  });
  const { target } = watchedControl({
    properties: {
      flowDirection: 0,
      parent: holder.target
    },
    watched: ["flowDirection"]
  });
  const direction = follow({
    target,
    state: ControlState.RIGHT_TO_LEFT
  });
  assert.equal(holder.watching(), 1);
  target.properties["flowDirection"] = 1;
  holder.change({ flowDirection: 1 });
  assert.deepEqual(direction.answers, [true]);
  direction.stop();
  assert.equal(holder.watching(), 0);
});
