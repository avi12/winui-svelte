import { kept } from "winui-svelte/dev/runtime";

export const connection = kept("connection", () => ({ opened: true }));
