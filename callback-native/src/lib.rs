//! Native function pointers that call JavaScript: window procedures, hooks and
//! enumeration callbacks, for `winui-svelte/native-callback`.

#![expect(
    clippy::needless_pass_by_value,
    reason = "napi hands every argument over by value"
)]

mod registry;
mod trampolines;

use napi::bindgen_prelude::{BigInt, Function};
use napi::{Env, Error, Result};
use napi_derive::napi;

/// How many arguments a callback can take.
#[napi]
pub const MAXIMUM_PARAMETERS: u32 = 8;

/// The JavaScript function a native call is handed to: it takes every argument
/// register as one array and answers with the native return value.
pub(crate) type Dispatch<'scope> = Function<'scope, Vec<BigInt>, BigInt>;

/// The 64 bits of `value`, in two's complement for a negative one.
fn low_word(value: BigInt) -> Result<u64> {
    let BigInt { sign_bit, words } = value;
    let [word] = words
        .try_into()
        .map_err(|_| Error::from_reason("the value does not fit in 64 bits"))?;
    Ok(if sign_bit {
        u64::wrapping_neg(word)
    } else {
        word
    })
}

/// Reserves a function pointer that calls `dispatch` on this thread and returns
/// its address. A call from another thread is queued here and answers
/// `fallback` at once.
#[napi(ts_args_type = "dispatch: (registers: bigint[]) => bigint, fallback: bigint")]
pub fn create_callback(env: Env, dispatch: Dispatch<'_>, fallback: BigInt) -> Result<BigInt> {
    let fallback = isize::try_from(low_word(fallback)?.cast_signed())
        .map_err(|error| Error::from_reason(error.to_string()))?;
    let slot = registry::reserve(env, &dispatch, fallback)?;
    let address = trampolines::address_of(slot)
        .ok_or_else(|| Error::from_reason("no trampoline for the reserved slot"))?;
    u64::try_from(address)
        .map(BigInt::from)
        .map_err(|error| Error::from_reason(error.to_string()))
}

/// Frees the pointer at `address`; false when this thread does not hold it.
#[napi]
pub fn release_callback(address: BigInt) -> bool {
    low_word(address)
        .ok()
        .and_then(|address| usize::try_from(address).ok())
        .and_then(trampolines::slot_of)
        .is_some_and(registry::release)
}
