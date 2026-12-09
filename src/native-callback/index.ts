// JavaScript functions as native function pointers, for the Win32 APIs that
// call back: window procedures, hooks, EnumWindows and the like. An opt-in
// subpath over the same type names `bindDll` of `winui-svelte/win32` takes.
import { callbackNative } from "./native.ts";
import { reportUiError } from "#src/runtime/ui-errors.js";
import { I32, I64, POINTER, U32 } from "#src/win32/win32-calls.js";
import type { ValueType } from "#src/win32/win32-calls.js";

export { I32, I64, POINTER, U32 };
export type { ValueType };

const WORD_BITS = 32;
const POINTER_BITS = 64;

interface Received {
  readonly pointer: bigint;
  readonly u32: number;
  readonly i32: number;
  readonly i64: bigint;
}

const READERS: { readonly [Type in ValueType]: (register: bigint) => Received[Type] } = {
  [POINTER]: register => register,
  [U32]: register => Number(BigInt.asUintN(WORD_BITS, register)),
  [I32]: register => Number(BigInt.asIntN(WORD_BITS, register)),
  [I64]: register => BigInt.asIntN(POINTER_BITS, register)
};

/** What the function gives Windows back; nothing means 0. */
export type CallbackResult = bigint | number | boolean | void;

/** The JavaScript values of a callback with these parameter types. */
export type CallbackArguments<Parameters extends readonly ValueType[]> = {
  -readonly [Index in keyof Parameters]: Received[Parameters[Index]];
};

/** The function Windows ends up calling. */
export type CallbackHandler<Parameters extends readonly ValueType[]> = (
  ...values: CallbackArguments<Parameters>
) => CallbackResult;

/** What `createNativeCallback` takes. */
export interface NativeCallbackOptions<Parameters extends readonly ValueType[]> {
  /** The callback's parameter types as its C declaration has them, at most eight, none floating point. */
  readonly parameters: Parameters;

  /** Runs on the thread that made the callback; there, Windows gets what it returns. */
  readonly handle: CallbackHandler<Parameters>;

  /** What Windows gets when `handle` throws, or when the call arrives on another thread. */
  readonly fallback?: bigint | number;
}

/** A function pointer that calls into JavaScript until it is released. */
export interface NativeCallback<Parameters extends readonly ValueType[]> extends Disposable {
  /** The pointer to hand to Windows. */
  readonly address: bigint;

  /** Puts another function behind the same pointer, so a hot update needs no new registration. */
  replace(handle: CallbackHandler<Parameters>): void;

  /** Frees the pointer. Unregister it from Windows first. */
  release(): void;
}

function wordOf(result: CallbackResult | undefined) {
  return BigInt.asIntN(POINTER_BITS, BigInt(result ?? 0));
}

/**
 * Makes a function pointer out of a JavaScript function. A call on the thread
 * that made it runs at once and its return value goes back to the caller. A
 * call from any other thread is queued to this one and answered with
 * `fallback`, since that thread cannot wait for JavaScript.
 *
 * @param options - The parameter types, the function and the fallback result.
 * @returns The pointer, with `replace` and `release`.
 * @throws {RangeError} for more parameters than a callback can take.
 */
export function createNativeCallback<const Parameters extends readonly ValueType[]>(
  { parameters, handle, fallback = 0 }: NativeCallbackOptions<Parameters>
) {
  const native = callbackNative();
  const isTooLong = parameters.length > native.MAXIMUM_PARAMETERS;
  if (isTooLong) {
    throw new RangeError(`a native callback takes at most ${native.MAXIMUM_PARAMETERS} parameters`);
  }

  let current = handle;
  const fallbackWord = wordOf(fallback);

  function dispatch(registers: bigint[]) {
    try {
      const values = parameters.map((type, i) => READERS[type](registers[i] ?? 0n));
      // The mapped tuple type is not what Array.map returns
      return wordOf(current(...values as CallbackArguments<Parameters>));
    } catch (error) {
      reportUiError({
        error,
        origin: "a native callback"
      });
      return fallbackWord;
    }
  }

  const address = native.createCallback(dispatch, fallbackWord);
  let isReleased = false;

  function release() {
    if (!isReleased) {
      isReleased = true;
      native.releaseCallback(address);
    }
  }

  return {
    address,
    replace(next) {
      current = next;
    },
    release,
    [Symbol.dispose]: release
  } satisfies NativeCallback<Parameters>;
}
