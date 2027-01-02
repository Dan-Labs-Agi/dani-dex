// Opens an app through the paired session of this phone.
//
// From Patches/quick-launch.rs of cell-use (Apache-2.0), changed for Dani Dex: the caller names the
// bundle identifier, and the timing counters are gone. The build includes this file at the end of
// protocol.rs in the place of the original, so the module keeps the name `quick_launch`.
//
// Only the active paired session takes a request, one at a time. The caller gives a bundle identifier
// and nothing else: no arguments, no environment and no control of a process.
mod quick_launch {
    use std::ffi::{CStr, c_char};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};

    use tokio::sync::Notify;
    static WAKE: Notify = Notify::const_new();

    struct Request {
        id: u64,
        bundle: String,
        created: Instant,
        status: i32,
    }
    // Whether a session owns the slot, the last request number, and the request.
    static SLOT: Mutex<(bool, u64, Option<Request>)> = Mutex::new((false, 0, None));

    pub(super) struct Owner;
    impl Owner {
        pub(super) fn register() -> Option<Self> {
            let mut slot = SLOT.lock().ok()?;
            if slot.0 { return None; }
            slot.0 = true;
            Some(Self)
        }

        pub(super) fn next(&self) -> Option<(u64, String)> {
            let mut slot = SLOT.lock().ok()?;
            let r = slot.2.as_mut()?;
            if r.status != 0 { return None; }
            if r.created.elapsed() > Duration::from_millis(1200) {
                r.status = -1;
                return None;
            }
            r.status = 2;
            Some((r.id, r.bundle.clone()))
        }
    }
    impl Drop for Owner {
        fn drop(&mut self) {
            if let Ok(mut slot) = SLOT.lock() {
                slot.0 = false;
                slot.2 = None;
            }
        }
    }

    fn valid_bundle(bundle: &str) -> bool {
        // Most identifiers have a dot, but not all: Pinterest is `pinterest`.
        (1..=255).contains(&bundle.len())
            && bundle.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
    }

    fn begin(bundle: &str) -> u64 {
        if !valid_bundle(bundle) { return 0; }
        let Ok(mut slot) = SLOT.lock() else { return 0 };
        if !slot.0 || slot.2.is_some() { return 0; }
        slot.1 = slot.1.wrapping_add(1).max(1);
        slot.2 = Some(Request { id: slot.1, bundle: bundle.to_owned(), created: Instant::now(), status: 0 });
        WAKE.notify_one();
        slot.1
    }

    /// Returns zero when no session can take the request.
    ///
    /// # Safety
    /// `bundle` is null or a NUL-terminated string that stays valid during the call.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn ddx_launch_begin(bundle: *const c_char) -> u64 {
        if bundle.is_null() { return 0; }
        // SAFETY: the caller gives a NUL-terminated string, and it is copied before the return.
        let bundle = unsafe { CStr::from_ptr(bundle) };
        bundle.to_str().map_or(0, begin)
    }

    /// Zero pending, one accepted, negative unavailable/connection/rejection/timeout.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_launch_poll(id: u64, clear: bool) -> i32 {
        let Ok(mut slot) = SLOT.lock() else { return -1 };
        let Some(r) = slot.2.as_ref().filter(|r| r.id == id) else { return -1 };
        let status = r.status;
        if clear { slot.2 = None; }
        if status == 2 { 0 } else { status }
    }

    pub(super) fn finish(id: u64, status: i32) {
        if let Ok(mut slot) = SLOT.lock() {
            if let Some(r) = slot.2.as_mut().filter(|r| r.id == id) { r.status = status; }
        }
    }

    /// Only true when this phone has the app service and a session serves it.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_launch_available() -> bool {
        SLOT.lock().is_ok_and(|slot| slot.0)
    }

    pub(super) async fn serve(mut adapter: super::tcp::handle::AdapterHandle,
                              mut handshake: super::RsdHandshake) {
        use idevice::{RsdService, core_device::AppServiceClient};
        use tokio::time::timeout;
        if super::require_prepared_service(&handshake, &AppServiceClient::rsd_service_name()).is_err() {
            return std::future::pending().await;
        }
        let Some(owner) = Owner::register() else { return std::future::pending().await };
        let mut client = None;
        loop {
            // Connect before the first request. Never send a command again that was possibly
            // delivered: drop an interrupted stream before the next use.
            if client.is_none() {
                client = timeout(Duration::from_millis(850),
                    AppServiceClient::connect_rsd(&mut adapter, &mut handshake)).await.ok().and_then(Result::ok);
            }
            WAKE.notified().await;
            let Some((id, bundle)) = owner.next() else { continue };
            let Some(active) = client.as_mut() else {
                finish(id, -2);
                continue;
            };
            let result = timeout(Duration::from_millis(2500),
                active.launch_application(bundle, &[], false, false, None, None, None)).await;
            let status = match result {
                Ok(Ok(_)) => 1,
                Ok(Err(_)) => -3,
                Err(_) => -4,
            };
            if status != 1 { client = None; }
            finish(id, status);
        }
    }

    #[cfg(test)]
    #[test]
    fn one_request_at_a_time_for_the_owner() {
        assert_eq!(begin("com.apple.Maps"), 0);
        let owner = Owner::register().unwrap();
        assert!(Owner::register().is_none());
        assert!(ddx_launch_available());
        for bad in ["", "com.apple.Maps --flag", "com.apple/../x", "com.äpple.Maps"] {
            assert_eq!(begin(bad), 0);
        }
        assert_eq!(unsafe { ddx_launch_begin(std::ptr::null()) }, 0);
        let first = unsafe { ddx_launch_begin(c"com.apple.Maps".as_ptr()) };
        assert_ne!(first, 0);
        assert_eq!(begin("com.spotify.client"), 0);
        assert_eq!(owner.next(), Some((first, "com.apple.Maps".to_owned())));
        assert_eq!(owner.next(), None);
        assert_eq!(ddx_launch_poll(first, false), 0);
        ddx_launch_poll(first, true);
        let second = begin("com.spotify.client");
        finish(first, 1);
        assert_eq!(ddx_launch_poll(second, false), 0);
        assert_eq!(owner.next(), Some((second, "com.spotify.client".to_owned())));
        finish(second, 1);
        assert_eq!(ddx_launch_poll(second, false), 1);
        drop(owner);
        assert!(!ddx_launch_available());
        assert_eq!(ddx_launch_poll(second, false), -1);
    }
}
