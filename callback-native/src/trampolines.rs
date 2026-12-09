//! One compiled function per slot, so no code is generated at run time (the
//! same on x64 and arm64). Each takes the eight arguments a Windows callback can
//! need as pointer-sized integers: the caller owns the stack, so one that passes
//! fewer leaves the rest unread by the JavaScript side.

use crate::registry;

/// How many argument registers and stack slots a trampoline reads.
const ARGUMENTS: usize = 8;

/// The signature every trampoline has.
type Trampoline =
    extern "system" fn(usize, usize, usize, usize, usize, usize, usize, usize) -> isize;

extern "system" fn trampoline<const SLOT: usize>(
    first: usize,
    second: usize,
    third: usize,
    fourth: usize,
    fifth: usize,
    sixth: usize,
    seventh: usize,
    eighth: usize,
) -> isize {
    let arguments: [usize; ARGUMENTS] =
        [first, second, third, fourth, fifth, sixth, seventh, eighth];
    registry::invoke(SLOT, &arguments)
}

macro_rules! row {
    ($base:literal: $($offset:literal)*) => {
        [$(trampoline::<{ $base + $offset }>),*]
    };
}

macro_rules! table {
    ($($base:literal)*) => {
        [$(row!($base: 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15)),*]
    };
}

static TABLE: [[Trampoline; 16]; 16] =
    table!(0 16 32 48 64 80 96 112 128 144 160 176 192 208 224 240);

/// How many callbacks can be alive at once.
pub(crate) const SLOTS: usize = 256;

#[expect(
    clippy::as_conversions,
    reason = "a function pointer has no other way to an integer"
)]
fn address(function: Trampoline) -> usize {
    function as usize
}

/// The address Windows is given for `slot`.
pub(crate) fn address_of(slot: usize) -> Option<usize> {
    TABLE.as_flattened().get(slot).copied().map(address)
}

/// The slot whose trampoline is at `target`.
pub(crate) fn slot_of(target: usize) -> Option<usize> {
    TABLE
        .as_flattened()
        .iter()
        .position(|&function| address(function) == target)
}
