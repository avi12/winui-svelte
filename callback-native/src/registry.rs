//! Who holds each slot, and the call into JavaScript.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use napi::bindgen_prelude::{BigInt, FunctionRef};
use napi::threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi::{Env, Error, Result, Status};

use crate::trampolines::SLOTS;
use crate::Dispatch;

/// The delivery of a call that arrived on another thread; it does not keep the
/// event loop alive.
type Queued = ThreadsafeFunction<Vec<BigInt>, BigInt, Vec<BigInt>, Status, false, true>;

#[derive(Clone)]
struct Holder {
    thread: usize,
    fallback: isize,
    queued: Arc<Queued>,
}

struct Local {
    env: Env,
    dispatch: FunctionRef<Vec<BigInt>, BigInt>,
}

struct Pool {
    holders: [Option<Holder>; SLOTS],
    /// Where the next search starts, so a freed address is reused as late as possible.
    next: usize,
}

static POOL: Mutex<Pool> = Mutex::new(Pool {
    holders: [const { None }; SLOTS],
    next: 0,
});
static THREADS: AtomicUsize = AtomicUsize::new(0);

thread_local! {
    static THREAD: usize = THREADS.fetch_add(1, Ordering::Relaxed);
    static LOCALS: RefCell<HashMap<usize, Rc<Local>>> = RefCell::new(HashMap::new());
    static HAS_CLEANUP: Cell<bool> = const { Cell::new(false) };
}

fn pool() -> std::sync::MutexGuard<'static, Pool> {
    POOL.lock().unwrap_or_else(PoisonError::into_inner)
}

fn release_thread() {
    let slots: Vec<usize> = LOCALS.with_borrow(|locals| locals.keys().copied().collect());
    for slot in slots {
        release(slot);
    }
}

fn watch_environment(env: Env) -> Result<()> {
    if HAS_CLEANUP.get() {
        return Ok(());
    }

    env.add_env_cleanup_hook((), |()| release_thread())?;
    HAS_CLEANUP.set(true);
    Ok(())
}

/// Gives `dispatch` a free slot.
pub(crate) fn reserve(env: Env, dispatch: &Dispatch<'_>, fallback: isize) -> Result<usize> {
    watch_environment(env)?;
    let queued = Arc::new(
        dispatch
            .build_threadsafe_function()
            .weak::<true>()
            .build()?,
    );
    let local = Rc::new(Local {
        env,
        dispatch: dispatch.create_ref()?,
    });
    let thread = THREAD.with(|thread| *thread);
    let mut pool = pool();
    let start = pool.next;
    let slot = (start..SLOTS)
        .chain(0..start)
        .find(|&slot| pool.holders.get(slot).is_some_and(Option::is_none))
        .ok_or_else(|| Error::from_reason("every native callback is in use; release some"))?;
    if let Some(holder) = pool.holders.get_mut(slot) {
        *holder = Some(Holder {
            thread,
            fallback,
            queued,
        });
    }

    pool.next = (slot + 1) % SLOTS;
    drop(pool);
    LOCALS.with_borrow_mut(|locals| locals.insert(slot, local));
    Ok(slot)
}

/// Frees `slot` if this thread holds it.
pub(crate) fn release(slot: usize) -> bool {
    let Some(local) = LOCALS.with_borrow_mut(|locals| locals.remove(&slot)) else {
        return false;
    };

    let holder = pool().holders.get_mut(slot).and_then(Option::take);
    drop((local, holder));
    true
}

fn registers(arguments: &[usize]) -> Vec<BigInt> {
    arguments
        .iter()
        .map(|&argument| BigInt::from(u64::try_from(argument).unwrap_or_default()))
        .collect()
}

fn call_now(local: &Local, arguments: &[usize]) -> Option<isize> {
    let dispatch = local.dispatch.borrow_back(&local.env).ok()?;
    let (value, _) = dispatch.call(registers(arguments)).ok()?.get_i64();
    isize::try_from(value).ok()
}

/// What the trampoline of `slot` does: calls the function on its own thread, or
/// queues the call for it. A call to a free slot answers 0.
pub(crate) fn invoke(slot: usize, arguments: &[usize]) -> isize {
    // The lock is not held while JavaScript runs: it may create or release callbacks
    let Some(holder) = pool().holders.get(slot).and_then(Clone::clone) else {
        return 0;
    };

    let is_other_thread = holder.thread != THREAD.with(|thread| *thread);
    if is_other_thread {
        holder.queued.call(
            registers(arguments),
            ThreadsafeFunctionCallMode::NonBlocking,
        );
        return holder.fallback;
    }

    // Cloned out so a function that releases itself outlives its own call
    let local = LOCALS.with_borrow(|locals| locals.get(&slot).cloned());
    local
        .and_then(|local| call_now(&local, arguments))
        .unwrap_or(holder.fallback)
}
