/** Whether the JavaScript runtime is Bun rather than Node.js (or Electron's Node.js). */
export function isBun() {
  return process.versions["bun"] !== undefined;
}
