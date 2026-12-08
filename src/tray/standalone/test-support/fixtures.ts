import type { NativeChoice, NativeMenu } from "#src/tray/standalone/native.js";
import { createStandaloneTray } from "#src/tray/standalone/standalone-tray.js";
import type { StandaloneTrayOptions } from "#src/tray/standalone/standalone-tray.js";
import { resolveMenu } from "#src/tray/menu/resolve/resolve.js";
import { MenuItemKind } from "#src/tray/menu/types.js";
import type { MenuItem, ResolvedMenuItem } from "#src/tray/menu/types.js";
import type { ButtonSample, PointerSample, ScreenRect, TrayIdentity, TrayNative } from "#src/tray/native.js";

// The tray-only icon against a fake Win32 layer and a fake popup menu: which
// lines the menu is given, what a pick runs and when, and what is made when.
export 
const OWNER = 5n;

export const ICON_RECT: ScreenRect = {
  left: 100,
  top: 100,
  right: 132,
  bottom: 132
};

const RELEASED: ButtonSample = {
  isDown: false,
  wasPressed: false
};

const DOWN: ButtonSample = {
  isDown: true,
  wasPressed: true
};

const CLICK_SPACING_MILLISECONDS = 1000;

/** Does nothing. */
export function noop() {}

const POINTER_X = 110;
const POINTER_Y = 112;

/** A tray Win32 layer that records its calls. */
export function fakeNative() {
  const calls: string[] = [];
  let isFocusable = true;
  let pointer: PointerSample = {
    x: POINTER_X,
    y: POINTER_Y,
    left: RELEASED,
    right: RELEASED,
    middle: RELEASED,
    isOnTray: true
  };
  const native: TrayNative = {
    createOwnerWindow() {
      calls.push("createOwnerWindow");
      return OWNER;
    },
    destroyWindow: hwnd => calls.push(`destroyWindow ${hwnd}`),
    loadIcon: () => 1n,
    destroyIcon() {},
    iconSize: () => 16,
    notify: () => true,
    iconRect: (_identity: TrayIdentity) => ICON_RECT,
    readPointer: () => pointer,
    readMessages: () => [],
    focusWindow(hwnd) {
      calls.push(`focusWindow ${hwnd}`);
      return isFocusable;
    },
    allowForeground() {
      calls.push("allowForeground");
    }
  };
  return {
    native,
    calls,
    refuseFocus() {
      isFocusable = false;
    },
    press(button: "left" | "right") {
      pointer = {
        ...pointer,
        [button]: DOWN
      };
    },
    release() {
      pointer = {
        ...pointer,
        left: RELEASED,
        right: RELEASED
      };
    }
  };
}

function find({ items, id }: {
  readonly items: readonly ResolvedMenuItem[];
  readonly id: string;
}): NativeChoice | undefined {
  for (const item of items) {
    const isSubmenu = item.kind === MenuItemKind.SUBMENU;
    if (isSubmenu) {
      const inner = find({
        items: item.items,
        id
      });
      if (inner) {
        return inner;
      }

      continue;
    }

    const isPickable = item.kind !== MenuItemKind.SEPARATOR && item.kind !== MenuItemKind.HEADER;
    const isWanted = isPickable && item.id === id;
    if (isWanted) {
      return item;
    }
  }

  return undefined;
}

/** The ids of a resolved menu's items. */
export function names(items: readonly ResolvedMenuItem[]): string[] {
  return items.map(item => (item.kind === MenuItemKind.SUBMENU ? `${item.id}[${names(item.items).join(",")}]` : item.id));
}

/** A standalone tray over the fakes. */
export function start<const ItemId extends string>({ menu, picks, profile, hold }: {
  readonly hold?: Promise<void>;
  readonly menu: StandaloneTrayOptions<ItemId>["menu"];
  readonly picks: readonly (string | undefined)[];
  readonly profile?: NonNullable<Extract<StandaloneTrayOptions<ItemId>, { readonly resolve: unknown }>["profile"]>;
}) {
  const fake = fakeNative();
  let tick = noop;
  const shown: {
    readonly point: {
      readonly x: number;
      readonly y: number;
    };
    readonly items: readonly ResolvedMenuItem[];
  }[] = [];
  const deferred: (() => void)[] = [];
  const nativeMenu: NativeMenu = {
    async choose(options) {
      fake.calls.push("menuOwnerCreated");
      try {
        if (!options.focus(OWNER)) {
          return undefined;
        }

        fake.calls.push("choose");
        shown.push(options);
        await hold;
        const pick = picks[shown.length - 1];
        return pick === undefined ? undefined : find({
          items: options.items,
          id: pick
        });
      } finally {
        fake.calls.push("menuOwnerDestroyed");
      }
    }
  };
  let clock = 0;
  const seams = {
    native: fake.native,
    now: () => clock,
    nativeMenu,
    menuTheme: {
      apply: noop
    },
    defer: (run: () => void) => deferred.push(run),
    schedule({ onTick }: { readonly onTick: () => void }) {
      tick = onTick;
      return () => {};
    }
  };
  const handle = profile ? createStandaloneTray({
    icon: "a.ico",
    menu,
    resolve: resolveMenu,
    profile,
    ...seams
  }) : createStandaloneTray({
    icon: "a.ico",
    menu,
    ...seams
  });
  async function rightClick({ gapMilliseconds = CLICK_SPACING_MILLISECONDS }: { readonly gapMilliseconds?: number } = {}) {
    clock += gapMilliseconds;
    fake.press("right");
    tick();
    fake.release();
    tick();
    await new Promise(resolve => setImmediate(resolve));
  }
  return {
    ...fake,
    shown,
    deferred,
    handle,
    rightClick
  };
}

/** A command item for a test menu. */
export function command<const ItemId extends string>({ id, onselect = noop }: {
  readonly id: ItemId;
  readonly onselect?: () => void;
}) {
  return {
    kind: MenuItemKind.COMMAND,
    id,
    label: id,
    onselect
  } satisfies MenuItem;
}
