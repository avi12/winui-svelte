// The host side of a Svelte app's link to web content in a WebView2 control.
// Opt-in: nothing here loads until it is imported.

export type {
  ControllerOptionsLike,
  CoreWebView2Like,
  EnvironmentLike,
  ProcessFailedArguments,
  WebView2Like
} from "./core.ts";
export { addDocumentCreatedScript, executeScript, openDevTools, waitForCoreWebView2 } from "./core.ts";
export type { WebView2EnvironmentInit } from "./requests/environment.ts";
export { createWebView2Environment, startWebView2 } from "./requests/environment.ts";
export type { Cookie, CookieInit } from "./requests/cookies.ts";
export { CookieSameSite, deleteCookie, getCookies, setCookie } from "./requests/cookies.ts";
export type { PermissionRequest } from "./requests/policy.ts";
export { onDownloadStarting, onNavigationStarting, onPermissionRequested, PermissionKind, PermissionState } from "./requests/policy.ts";
export type { WebView2Transport } from "./transport.ts";
export { webView2Transport } from "./transport.ts";
export type { RequestFilter, WebRequest, WebResponse } from "./requests/requests.ts";
export { blockRequests, onWebResourceRequested, ResourceContext, StatusCode } from "./requests/requests.ts";
export { callDevToolsMethod, onDevToolsEvent } from "./protocol.ts";
export { dispatchKey, dispatchMouseClick, keyEventParameters, KeyEventType, MouseButton, TypeMode, typeText } from "./requests/input.ts";
export type { WebView2Guard } from "./requests/recovery.ts";
export { keepWebView2Alive, ProcessFailureKind } from "./requests/recovery.ts";
