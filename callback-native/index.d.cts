/**
 * Reserves a function pointer that calls `dispatch` on this thread and returns
 * its address. A call from another thread is queued here and answers
 * `fallback` at once.
 */
export declare function createCallback(dispatch: (registers: bigint[]) => bigint, fallback: bigint): bigint

/** How many arguments a callback can take. */
export declare const MAXIMUM_PARAMETERS: number

/** Frees the pointer at `address`; false when this thread does not hold it. */
export declare function releaseCallback(address: bigint): boolean
