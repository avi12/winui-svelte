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

// Each `_` doubles the list of slots: from [0] to [0, 1], then [0, 1, 2, 3], and so on
macro_rules! table {
    ([]; $step:expr; $($slot:expr),*) => {
        [$(trampoline::<{ $slot }>),*]
    };
    ([$_level:tt $($levels:tt)*]; $step:expr; $($slot:expr),*) => {
        table!([$($levels)*]; $step + $step; $($slot,)* $($slot + $step),*)
    };
}

static TABLE: [Trampoline; SLOTS] = table!([_ _ _ _ _ _ _ _]; 1; 0);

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
    TABLE.get(slot).copied().map(address)
}

/// The slot whose trampoline is at `target`.
pub(crate) fn slot_of(target: usize) -> Option<usize> {
    TABLE
        .iter()
        .position(|&function| address(function) == target)
}
