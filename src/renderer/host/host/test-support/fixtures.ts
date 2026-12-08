import { registerControls } from "#src/renderer/host/host.js";
import { setClassHandler } from "#src/renderer/host/host.js";
import { registerSvelte } from "#src/vite/runtime/loader.js";
import { fakeControls } from "#src/renderer/testing/fake-controls.js";
import {
  FakeBorder,
  type FakeButton,
  FakePanel,
  FakeTextBlock,
  FakeToggle
} from "#src/renderer/testing/fake-controls.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import assert from "node:assert/strict";

registerControls(fakeControls);

setClassHandler((control, value) => {
  Object.assign(control, { className: value });
});

registerSvelte();

const { mountControl } = await import("#src/renderer/host/mount.svelte.js");
const { default: Fixture } = await import("#src/renderer/testing/Host.fixture.svelte");

export const placed = await import("#src/renderer/testing/rendering/Placed.fixture.svelte");

export interface TextProps extends Record<string, NativeValue> {
  version: string;
  status: string;
  count: number;
}

interface Props extends Record<string, NativeValue> {
  isOn: boolean;
  label: string;
  isShown: boolean;
  log: (line: string) => void;
  hosted: object;
}

export function mountFixture(overrides: Partial<Props> = {}) {
  const lines: string[] = [];
  const hosted = new FakeBorder();
  const mounted = mountControl<Props>({
    component: Fixture,
    props: {
      isOn: false,
      label: "On",
      isShown: false,
      log: line => lines.push(line),
      hosted,
      ...overrides
    }
  });
  // Typed as the WinUI control it stands in for.
  const root: object = mounted.root;
  assert.ok(root instanceof FakePanel);
  const [toggle, staticToggle] = root.children.items;
  assert.ok(toggle instanceof FakeToggle);
  assert.ok(staticToggle instanceof FakeToggle);
  return {
    mounted,
    root,
    toggle,
    staticToggle,
    lines,
    hosted
  };
}

export function textsOf(panel: FakePanel) {
  return panel.children.items.map(item => (item instanceof FakeTextBlock ? item.text : null));
}

// The fixture's last block, as a browser shows it: its line breaks and
// indentation collapse to single spaces, its no-break space stays.
export const WRAPPED_SENTENCE = "A sentence long enough to wrap over lines, indented.";

// Read afresh each time: an earlier assertion narrows the property's type.
export function flyoutOf(button: FakeButton) {
  return button.flyout;
}

export class RenamedByMinifier {}
