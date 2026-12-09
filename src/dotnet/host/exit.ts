import { bindDll, I32, POINTER, U32 } from "#src/win32/win32-calls.js";
import { createNamedEvent, openNamedEvent } from "#src/window/native.js";
import { inspect } from "node:util";
import { isMainThread } from "node:worker_threads";

// With the CLR in the process, the normal teardown crashes inside
// Microsoft.UI.Xaml.dll. The main thread therefore ends the process itself with
// TerminateProcess, once everything that had to run on exit has run.

const NO_EVENT = 0n;
const FAILURE_EXIT_CODE = 1;

function armedEventName() {
  return `Local\\winui-svelte-${process.pid}-dotnet-exit-armed`;
}

function isArmed() {
  return openNamedEvent(armedEventName()) !== NO_EVENT;
}

/** Throws unless the main thread has called `armDotnetExit()`; the CLR is loaded only after this passes. */
export function assertDotnetExitArmed() {
  const isRefused = !isArmed();
  if (isRefused) {
    throw new Error("Call armDotnetExit() from winui-svelte/dotnet on the main thread before loading a .NET library");
  }
}

function report(error: unknown) {
  process.stderr.write(`${inspect(error)}\n`);
}

// Node and Bun print a fatal error only after the exit listeners, which this
// process does not live to see.
function reportFatal(error: unknown) {
  const isFatal = process.listenerCount("uncaughtException") === 0;
  if (isFatal) {
    report(error);
  }
}

function terminate(code: number) {
  const kernel32 = bindDll({
    dll: "kernel32.dll",
    functions: {
      currentProcess: ["GetCurrentProcess", [], POINTER],
      terminateProcess: ["TerminateProcess", [POINTER, U32], I32]
    }
  });
  kernel32.terminateProcess(kernel32.currentProcess(), code >>> 0);
}

function endProcess(code: number) {
  let failureCode: number | undefined;
  try {
    const listeners = process.rawListeners("exit");
    for (const listener of listeners.slice(listeners.indexOf(endProcess) + 1)) {
      listener.call(process, code);
    }
  } catch (error) {
    report(error);
    failureCode = FAILURE_EXIT_CODE;
  }

  terminate(failureCode ?? Number(process.exitCode ?? code));
}

/**
 * Lets this process load .NET libraries: from now on it ends with
 * `TerminateProcess`, keeping its exit code. Call it once, on the main thread;
 * calling it again does nothing.
 *
 * Exit listeners, those added later too, still run. One of them must not call
 * `process.exit()`: set `process.exitCode` instead. Native teardown (finalizers
 * of .NET and of native modules) does not run, so save what matters in an exit
 * listener or earlier.
 */
export function armDotnetExit() {
  if (!isMainThread) {
    throw new Error("armDotnetExit() belongs on the main thread, which outlives the XAML thread");
  }

  const isAlreadyArmed = isArmed();
  if (isAlreadyArmed) {
    return;
  }

  process.on("uncaughtExceptionMonitor", reportFatal);
  process.on("exit", endProcess);
  createNamedEvent({
    name: armedEventName(),
    isSet: true,
    isAutoReset: false
  });
}
