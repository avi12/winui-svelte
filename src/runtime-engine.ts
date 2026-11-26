/** Whether the JavaScript runtime is Bun rather than Node.js (or Electron's Node.js). */
export function isBun() {
  return process.versions["bun"] !== undefined;
}

/** Whether the running program is the app's own exe: Node's single executable application, or one Bun compiled. */
export function isSingleExecutableApp() {
  return isBun() ? Bun.isStandaloneExecutable : process.getBuiltinModule("node:sea").isSea();
}
