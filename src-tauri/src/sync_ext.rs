//! Lock helpers that keep a poisoned mutex usable instead of panicking.
//!
//! A panic while holding one of the job bookkeeping locks must not abort the
//! whole backup process: the protected values are plain counters and maps, so
//! recovering the inner guard is safe and lets the job report the failure.

use std::sync::{Mutex, MutexGuard};

pub(crate) trait MutexRecover<T: ?Sized> {
    fn lock_recover(&self) -> MutexGuard<'_, T>;
}

impl<T: ?Sized> MutexRecover<T> for Mutex<T> {
    fn lock_recover(&self) -> MutexGuard<'_, T> {
        self.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

pub(crate) fn into_inner_recover<T>(mutex: Mutex<T>) -> T {
    mutex
        .into_inner()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::{into_inner_recover, MutexRecover};
    use std::sync::{Arc, Mutex};

    #[test]
    fn poisoned_mutex_remains_usable() {
        let mutex = Arc::new(Mutex::new(7));
        let poisoned = Arc::clone(&mutex);
        let _ = std::thread::spawn(move || {
            let _guard = poisoned.lock().unwrap();
            panic!("poison on purpose");
        })
        .join();
        assert!(mutex.is_poisoned());
        assert_eq!(*mutex.lock_recover(), 7);
        let owned = Arc::try_unwrap(mutex).expect("sole owner");
        assert_eq!(into_inner_recover(owned), 7);
    }
}
