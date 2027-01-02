
// Added by Dani Dex: what the paired session tells about this phone, and the clipboard for text that has
// no keys. The build appends this to app-launch.rs, so it is also a part of protocol.rs.
//
// Nothing here ends the session: each service can be missing, and then its answer is "not known".
mod phone_info {
    use std::ffi::{CStr, CString, c_char};
    use std::ptr::null_mut;
    use std::sync::Mutex;
    use std::time::Duration;

    use idevice::core_device::{AppServiceClient, GENERAL_PASTEBOARD, PasteboardServiceClient, PasteboardSnapshot};
    use idevice::dvt::{notifications::NotificationsClient, remote_server::RemoteServerClient};
    use idevice::RsdService;
    use tokio::sync::Notify;
    use tokio::time::{sleep, timeout};

    const WAIT: Duration = Duration::from_millis(2500);
    const RETRY: Duration = Duration::from_secs(2);
    const FOREGROUND: &str = "Foreground Running";

    #[derive(Clone, Debug, PartialEq)]
    struct Front { pid: u32, executable: String, name: String }
    static FRONT: Mutex<Option<Front>> = Mutex::new(None);

    enum Ask { Apps, Put(String), Restore }
    struct Call { id: u64, ask: Option<Ask>, status: i32, answer: Option<String> }
    // Whether a session serves calls, the last number, and the call. One at a time.
    static CALL: Mutex<(bool, u64, Option<Call>)> = Mutex::new((false, 0, None));
    static WAKE: Notify = Notify::const_new();

    struct Owner;
    impl Owner {
        fn register() -> Option<Self> {
            let mut slot = CALL.lock().ok()?;
            if slot.0 { return None; }
            slot.0 = true;
            Some(Self)
        }
    }
    impl Drop for Owner {
        fn drop(&mut self) {
            if let Ok(mut slot) = CALL.lock() { slot.0 = false; slot.2 = None; }
            set_front(None);
        }
    }

    fn set_front(front: Option<Front>) {
        if let Ok(mut slot) = FRONT.lock() { *slot = front; }
    }

    /// An app that leaves the front makes it unknown until the next one reports itself.
    fn next_front(now: Option<Front>, pid: u32, executable: String, name: String, state: &str) -> Option<Front> {
        if state == FOREGROUND { return Some(Front { pid, executable, name }); }
        now.filter(|front| front.pid != pid)
    }

    fn begin(ask: Ask) -> u64 {
        let Ok(mut slot) = CALL.lock() else { return 0 };
        if !slot.0 || slot.2.is_some() { return 0; }
        slot.1 = slot.1.wrapping_add(1).max(1);
        slot.2 = Some(Call { id: slot.1, ask: Some(ask), status: 0, answer: None });
        WAKE.notify_one();
        slot.1
    }

    fn take() -> Option<(u64, Ask)> {
        let mut slot = CALL.lock().ok()?;
        let call = slot.2.as_mut()?;
        Some((call.id, call.ask.take()?))
    }

    fn finish(id: u64, answer: Result<Option<String>, i32>) {
        let Ok(mut slot) = CALL.lock() else { return };
        let Some(call) = slot.2.as_mut().filter(|call| call.id == id) else { return };
        match answer {
            Ok(text) => { call.status = 1; call.answer = text; }
            Err(status) => call.status = status,
        }
    }

    fn owned(text: String) -> *mut c_char { CString::new(text).map_or(null_mut(), CString::into_raw) }

    /// JSON with `executable` and `name`, or null when it is not known. Free it with `ddx_text_free`.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_front_app() -> *mut c_char {
        let Some(front) = FRONT.lock().ok().and_then(|slot| slot.clone()) else { return null_mut() };
        owned(serde_json::json!({ "executable": front.executable, "name": front.name }).to_string())
    }

    /// Asks for the list of apps. Gives 0 when no session can take a call.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_apps_begin() -> u64 { begin(Ask::Apps) }

    /// Puts text on the clipboard and keeps what was there.
    ///
    /// # Safety
    /// `text` is null or a NUL-terminated string that stays valid during the call.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn ddx_clipboard_begin(text: *const c_char) -> u64 {
        if text.is_null() { return 0; }
        // SAFETY: the caller gives a NUL-terminated string, and it is copied before the return.
        let text = unsafe { CStr::from_ptr(text) };
        text.to_str().map_or(0, |text| begin(Ask::Put(text.to_owned())))
    }

    /// Puts back what was on the clipboard, unless something else was copied since.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_clipboard_restore_begin() -> u64 { begin(Ask::Restore) }

    /// 0 waiting, 1 done, negative failed.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_call_poll(id: u64) -> i32 {
        CALL.lock().ok().and_then(|slot| slot.2.as_ref().filter(|call| call.id == id).map(|call| call.status))
            .unwrap_or(-1)
    }

    /// Ends a call and gives its answer, or null. Free it with `ddx_text_free`.
    #[unsafe(no_mangle)]
    pub extern "C" fn ddx_call_end(id: u64) -> *mut c_char {
        let Ok(mut slot) = CALL.lock() else { return null_mut() };
        let Some(call) = slot.2.take_if(|call| call.id == id) else { return null_mut() };
        call.answer.map_or(null_mut(), owned)
    }

    /// # Safety
    /// `text` is null or comes from this module, and is not used again.
    #[unsafe(no_mangle)]
    pub unsafe extern "C" fn ddx_text_free(text: *mut c_char) {
        // SAFETY: the caller gives a pointer that `CString::into_raw` made.
        if !text.is_null() { drop(unsafe { CString::from_raw(text) }); }
    }

    pub(super) async fn serve(adapter: super::tcp::handle::AdapterHandle, handshake: super::RsdHandshake) {
        let Some(_owner) = Owner::register() else { return std::future::pending().await };
        tokio::join!(watch_front(adapter.clone(), handshake.clone()), answer_calls(adapter, handshake));
    }

    /// Follows which app is in front. After a lost connection it is unknown until the next change.
    async fn watch_front(mut adapter: super::tcp::handle::AdapterHandle, mut handshake: super::RsdHandshake) {
        loop {
            if let Ok(Ok(mut client)) = timeout(WAIT, RemoteServerClient::connect_rsd(&mut adapter, &mut handshake)).await
                && let Ok(Ok(mut events)) = timeout(WAIT, NotificationsClient::new(&mut client)).await
                && let Ok(Ok(())) = timeout(WAIT, events.start_notifications()).await
            {
                while let Ok(event) = events.get_notification().await {
                    if event.state_description.is_empty() { continue; }
                    if let Ok(mut slot) = FRONT.lock() {
                        *slot = next_front(slot.take(), event.pid, event.exec_name, event.app_name,
                                           &event.state_description);
                    }
                }
            }
            set_front(None);
            sleep(RETRY).await;
        }
    }

    enum Kept { Empty, Text(String), Image(&'static str, Vec<u8>) }
    /// None for what cannot be put back, such as a file.
    fn keep(found: &PasteboardSnapshot) -> Option<Kept> {
        if found.items.is_empty() { return Some(Kept::Empty); }
        found.text().map(Kept::Text).or_else(|| found.image().map(|(uti, bytes)| Kept::Image(uti, bytes)))
    }

    async fn answer_calls(mut adapter: super::tcp::handle::AdapterHandle, mut handshake: super::RsdHandshake) {
        // What Dash put on the clipboard, and what was there before.
        let mut swapped: Option<(String, Kept)> = None;
        loop {
            WAKE.notified().await;
            let Some((id, ask)) = take() else { continue };
            let answer = timeout(WAIT * 2, async {
                match ask {
                    Ask::Apps => {
                        let mut client = AppServiceClient::connect_rsd(&mut adapter, &mut handshake).await.map_err(|_| -2)?;
                        // Removable and built-in apps. No clips, hidden or internal ones.
                        let apps = client.list_apps(false, true, false, false, true).await.map_err(|_| -3)?;
                        let apps: Vec<_> = apps.iter().filter(|app| !app.is_hidden && !app.is_internal && !app.is_app_clip)
                            .map(|app| serde_json::json!({ "name": app.name, "bundle": app.bundle_identifier, "path": app.path }))
                            .collect();
                        Ok(Some(serde_json::Value::from(apps).to_string()))
                    }
                    Ask::Put(text) => {
                        let mut client = PasteboardServiceClient::connect_rsd(&mut adapter, &mut handshake).await.map_err(|_| -2)?;
                        let found = client.get(GENERAL_PASTEBOARD).await.map_err(|_| -3)?;
                        // Text of Dash that was never taken away is not something to keep.
                        let kept = match swapped.take() {
                            Some((ours, before)) if found.text().as_deref() == Some(&ours) => before,
                            _ => keep(&found).ok_or(-5)?,
                        };
                        // Remember it first: a call that fails half way may have changed the clipboard.
                        swapped = Some((text.clone(), kept));
                        client.set_text(&text, GENERAL_PASTEBOARD).await.map_err(|_| -3)?;
                        Ok(None)
                    }
                    Ask::Restore => {
                        let Some((ours, before)) = swapped.as_ref() else { return Ok(None) };
                        let mut client = PasteboardServiceClient::connect_rsd(&mut adapter, &mut handshake).await.map_err(|_| -2)?;
                        let found = client.get(GENERAL_PASTEBOARD).await.map_err(|_| -3)?;
                        if found.text().as_deref() == Some(ours.as_str()) {
                            match before {
                                Kept::Empty => client.set_text("", GENERAL_PASTEBOARD).await,
                                Kept::Text(text) => client.set_text(text, GENERAL_PASTEBOARD).await,
                                Kept::Image(uti, bytes) => client.set_image(bytes, uti, GENERAL_PASTEBOARD).await,
                            }.map_err(|_| -3)?;
                        }
                        swapped = None;
                        Ok(None)
                    }
                }
            }).await.unwrap_or(Err(-4));
            finish(id, answer);
        }
    }

    #[cfg(test)]
    #[test]
    fn knows_the_app_in_front_and_takes_one_call_at_a_time() {
        let up = |now, pid, state| next_front(now, pid, format!("/a/{pid}"), pid.to_string(), state);
        let mail = up(None, 1, FOREGROUND);
        assert_eq!(mail.as_ref().unwrap().pid, 1);
        assert_eq!(up(mail.clone(), 2, "Background Running"), mail);
        assert_eq!(up(mail.clone(), 1, "Suspended"), None);
        assert_eq!(up(mail, 2, FOREGROUND).unwrap().executable, "/a/2");

        assert_eq!(ddx_apps_begin(), 0);
        let owner = Owner::register().unwrap();
        assert!(Owner::register().is_none());
        assert_eq!(unsafe { ddx_clipboard_begin(std::ptr::null()) }, 0);
        let id = unsafe { ddx_clipboard_begin(c"नमस्ते".as_ptr()) };
        assert_ne!(id, 0);
        assert_eq!(ddx_apps_begin(), 0);
        assert!(matches!(take(), Some((taken, Ask::Put(text))) if taken == id && text == "नमस्ते"));
        assert!(take().is_none());
        assert_eq!(ddx_call_poll(id), 0);
        finish(id, Ok(Some("[]".into())));
        assert_eq!(ddx_call_poll(id), 1);
        let answer = ddx_call_end(id);
        assert_eq!(unsafe { CStr::from_ptr(answer) }, c"[]");
        unsafe { ddx_text_free(answer) };
        assert_eq!(ddx_call_poll(id), -1);

        set_front(up(None, 3, FOREGROUND));
        drop(owner);
        assert!(ddx_front_app().is_null());
    }
}
