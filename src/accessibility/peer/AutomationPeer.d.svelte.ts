import type { AutomationPeerProps } from "./automation-peer-props.ts";
import type { Component } from "svelte";

/** Content that screen readers see as one control; needs `loadDotnet`. */
declare const AutomationPeer: Component<AutomationPeerProps>;
export default AutomationPeer;
