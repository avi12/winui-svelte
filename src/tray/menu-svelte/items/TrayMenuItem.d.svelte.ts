import type { TrayMenuItemProps } from "#src/tray/menu-svelte/menu-props.js";
import type { Component } from "svelte";

declare const TrayMenuItem: Component<TrayMenuItemProps, Record<string, never>, "">;
export default TrayMenuItem;
