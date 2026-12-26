//! Signing in to Tencent's site (`poe.game.qq.com`) in a window of POBT's, in place of copying the `POESESSID` out of a
//! browser's developer tools: the site's own sign-in page, by QQ or WeChat, in a WebView2 of its own. The cookie is
//! `HttpOnly`, which no script of a page can read and NSH's web view does not give, so the window is made here. Once
//! the sign-in comes back to the site, its `POESESSID` is read, and kept as one entered by hand is: when the site takes
//! it (`account::keep_tencent_session`).
//!
//! The web view is private: it knows nothing of the user's browser, and what the sign-in leaves in it (QQ's cookies) is
//! gone with the window. Of its cookies only the `POESESSID` of this one host has its value read; it is never logged,
//! nor given to the UI. The window goes to Tencent's own pages alone (`https`, `qq.com`). Windows only: elsewhere the
//! `POESESSID` is entered by hand.
#![cfg_attr(not(windows), allow(dead_code))]

/// The host whose session it is.
const HOST: &str = "poe.game.qq.com";
/// The site's page to choose QQ or WeChat on.
const SIGN_IN: &str = "https://poe.game.qq.com/login/tencent";
/// Where QQ and WeChat send the browser back to.
const RETURN: &str = "/login/tencent/auth/";

/// The host and path of an `https` address with no user or port in it; None for any other.
fn https(url: &str) -> Option<(&str, &str)> {
    let rest = url.strip_prefix("https://")?;
    let (host, path) = rest.split_at(rest.find(['/', '?', '#', '\\']).unwrap_or(rest.len()));
    let plain = !host.is_empty() && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.');
    (plain && !path.starts_with('\\')).then_some((host, path))
}

/// Whether the window may go to `url`: Tencent's site, and QQ's and WeChat's sign-in (`graph.qq.com`,
/// `open.weixin.qq.com`, …).
fn allowed(url: &str) -> bool {
    https(url).is_some_and(|(host, _)| host == "qq.com" || host.ends_with(".qq.com"))
}

/// Whether `url` is QQ or WeChat sending the browser back to the site.
fn returns(url: &str) -> bool {
    https(url).is_some_and(|(host, path)| host == HOST && path.starts_with(RETURN))
}

/// Whether `url` is a page of the site past its sign-in ones: only there can its session be signed in. (The site gives
/// every visitor a `POESESSID`, so having one says nothing.)
fn past_sign_in(url: &str) -> bool {
    https(url).is_some_and(|(host, path)| {
        let path = path.split(['?', '#']).next().unwrap_or("");
        host == HOST && path != "/login" && !path.starts_with("/login/")
    })
}

/// Whether a cookie is the site's session.
fn is_session(name: &str, domain: &str) -> bool {
    name == "POESESSID" && domain.trim_start_matches('.') == HOST
}

/// Whether signing in with a window can be done here.
pub fn available() -> bool {
    #[cfg(windows)]
    return window::runtime();
    #[cfg(not(windows))]
    false
}

/// Opens the window, titled `title`, and waits until the user has signed in or closed it (call it off the UI thread).
/// Ok once the session is kept; Err `cancelled` (closed before), `busy` (the window is open already: it is brought to
/// the front), `unavailable` (no WebView2), or why the session was not kept, as `account::keep_tencent_session` says.
pub fn sign_in(title: &str) -> Result<(), String> {
    #[cfg(windows)]
    return window::run(title, SIGN_IN, true, crate::account::keep_tencent_session);
    #[cfg(not(windows))]
    {
        let _ = title;
        Err("unavailable".into())
    }
}

/// Closes the window, if it is open.
pub fn cancel() {
    #[cfg(windows)]
    window::close();
}

#[cfg(windows)]
mod window {
    use std::{
        cell::{Cell, RefCell},
        rc::Rc,
        sync::{
            atomic::{AtomicBool, AtomicIsize, Ordering},
            mpsc::{Receiver, Sender, channel},
        },
    };

    use webview2_com::{
        CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler,
        DownloadStartingEventHandler, GetCookiesCompletedHandler, Microsoft::Web::WebView2::Win32::*,
        NavigationCompletedEventHandler, NavigationStartingEventHandler, NewWindowRequestedEventHandler, take_pwstr,
    };
    use windows::{
        Win32::{
            Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM},
            Graphics::Gdi::{COLOR_WINDOW, HBRUSH},
            System::{
                Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
                LibraryLoader::GetModuleHandleW,
            },
            UI::{HiDpi::GetDpiForSystem, WindowsAndMessaging::*},
        },
        core::{HSTRING, Interface, PCWSTR, PWSTR, w},
    };

    use super::{HOST, allowed, https, is_session, past_sign_in, returns};

    type Check = fn(&str) -> Result<(), String>;

    /// The check of a session is done: its answer is in `State::answers`.
    const CHECKED: u32 = WM_APP + 1;

    /// A sign-in is under way (one at a time), and its window once made (0 before).
    static OPEN: AtomicBool = AtomicBool::new(false);
    static WINDOW: AtomicIsize = AtomicIsize::new(0);

    struct State {
        hwnd: HWND,
        title: String,
        shown: bool,
        check: Check,
        controller: RefCell<Option<ICoreWebView2Controller>>,
        /// QQ or WeChat sent the browser back since the last check.
        returned: Cell<bool>,
        /// The session the site refused last: not asked about again until a sign-in comes back.
        refused: RefCell<Option<String>>,
        /// The session being checked.
        checking: RefCell<Option<String>>,
        answer: Sender<Result<(), String>>,
        answers: Receiver<Result<(), String>>,
        outcome: RefCell<Result<(), String>>,
    }

    /// Whether WebView2 is installed (Windows 11 has it).
    pub fn runtime() -> bool {
        let mut version = PWSTR::null();
        // SAFETY: `version` is written by the call, and freed by `take_pwstr`.
        unsafe { GetAvailableCoreWebView2BrowserVersionString(PCWSTR::null(), &mut version).is_ok() && !take_pwstr(version).is_empty() }
    }

    pub fn close() {
        post(WM_CLOSE);
    }

    fn post(message: u32) {
        let hwnd = WINDOW.load(Ordering::SeqCst);
        if hwnd != 0 {
            // SAFETY: a message to a window of ours; one gone by now only makes the call fail.
            unsafe { _ = PostMessageW(Some(HWND(hwnd as _)), message, WPARAM(0), LPARAM(0)) };
        }
    }

    /// The window from `start` until the site's session is kept by `check`, or the user closes it. Not `shown`, it is a
    /// test's.
    pub fn run(title: &str, start: &str, shown: bool, check: Check) -> Result<(), String> {
        if OPEN.swap(true, Ordering::SeqCst) {
            let hwnd = WINDOW.load(Ordering::SeqCst);
            if hwnd != 0 {
                // SAFETY: plain calls on a window of ours.
                unsafe {
                    _ = ShowWindow(HWND(hwnd as _), SW_RESTORE);
                    _ = SetForegroundWindow(HWND(hwnd as _));
                }
            }
            return Err("busy".into());
        }
        // A thread of its own: WebView2 needs one with a message loop, in COM's single-threaded apartment.
        let (title, start) = (title.to_owned(), start.to_owned());
        let result = std::thread::spawn(move || {
            // SAFETY: COM is started and ended on this thread, around all that uses it.
            unsafe {
                _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                let result = open(title, start, shown, check).unwrap_or_else(|e| {
                    log::warn!("sign-in: no window: {e}");
                    Err("unavailable".into())
                });
                CoUninitialize();
                result
            }
        })
        .join()
        .unwrap_or_else(|_| Err("unavailable".into()));
        WINDOW.store(0, Ordering::SeqCst);
        OPEN.store(false, Ordering::SeqCst);
        result
    }

    /// SAFETY: on a thread of its own, with COM started.
    unsafe fn open(title: String, start: String, shown: bool, check: Check) -> windows::core::Result<Result<(), String>> {
        unsafe {
            let module = GetModuleHandleW(None)?;
            let class = w!("POBTSignIn");
            // Registered again by a second sign-in, it is refused, and the first stands.
            RegisterClassW(&WNDCLASSW {
                lpfnWndProc: Some(procedure),
                hInstance: module.into(),
                lpszClassName: class,
                hCursor: LoadCursorW(None, IDC_ARROW)?,
                hbrBackground: HBRUSH((COLOR_WINDOW.0 + 1) as _),
                ..Default::default()
            });
            let scale = |n: i32| n * GetDpiForSystem() as i32 / 96;
            let (screen_width, screen_height) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
            let (width, height) = (scale(1000).min(screen_width), scale(760).min(screen_height));
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                class,
                &HSTRING::from(&title),
                WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN,
                (screen_width - width) / 2,
                (screen_height - height) / 2,
                width,
                height,
                None,
                None,
                Some(module.into()),
                None,
            )?;
            let (answer, answers) = channel();
            let state = Rc::new(State {
                hwnd,
                title,
                shown,
                check,
                controller: RefCell::default(),
                returned: Cell::new(false),
                refused: RefCell::default(),
                checking: RefCell::default(),
                answer,
                answers,
                outcome: RefCell::new(Err("cancelled".into())),
            });
            // The window reads it until its loop ends, below, which `state` outlives.
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, Rc::as_ptr(&state) as isize);
            WINDOW.store(hwnd.0 as isize, Ordering::SeqCst);
            if shown {
                _ = ShowWindow(hwnd, SW_SHOW);
                _ = SetForegroundWindow(hwnd);
            }
            if let Err(e) = browse(&state, start) {
                state.fail(&e);
            }
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).0 > 0 {
                _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
            // Closed while a session was being checked: it may be kept by now.
            let checking = state.checking.borrow_mut().take();
            if checking.is_some() && state.answers.recv().is_ok_and(|r| r.is_ok()) {
                return Ok(Ok(()));
            }
            Ok(state.outcome.borrow().clone())
        }
    }

    /// Starts the web view in the window.
    fn browse(state: &Rc<State>, start: String) -> windows::core::Result<()> {
        // Apart from the profile of NSH's web views; a private one leaves no website data in it.
        let folder = dirs::cache_dir().unwrap_or_else(std::env::temp_dir).join("com.huacnlee.pobt").join("SignIn");
        let state = state.clone();
        let made = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |result, environment| {
            let ready = result
                .and_then(|()| environment.ok_or_else(windows::core::Error::empty))
                .and_then(|e| with_environment(&state, &e, start));
            if let Err(e) = ready {
                state.fail(&e);
            }
            Ok(())
        }));
        // SAFETY: valid strings, and a handler WebView2 keeps until it calls it.
        unsafe { CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &HSTRING::from(folder.as_os_str()), None, &made) }
    }

    fn with_environment(state: &Rc<State>, environment: &ICoreWebView2Environment, start: String) -> windows::core::Result<()> {
        let hwnd = state.hwnd;
        let state = state.clone();
        let made = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |result, controller| {
            let ready = result
                .and_then(|()| controller.ok_or_else(windows::core::Error::empty))
                .and_then(|c| with_controller(&state, c, &start));
            if let Err(e) = ready {
                state.fail(&e);
            }
            Ok(())
        }));
        // SAFETY: calls on this thread's WebView2.
        unsafe {
            let environment: ICoreWebView2Environment10 = environment.cast()?;
            let options = environment.CreateCoreWebView2ControllerOptions()?;
            options.SetIsInPrivateModeEnabled(true)?;
            environment.CreateCoreWebView2ControllerWithOptions(hwnd, &options, &made)
        }
    }

    /// Sets the web view up: no developer tools, saved passwords, downloads or messages from pages, and Tencent's
    /// pages alone.
    fn with_controller(state: &Rc<State>, controller: ICoreWebView2Controller, start: &str) -> windows::core::Result<()> {
        // SAFETY: calls on this thread's WebView2; the handlers live as long as the web view, which `procedure` closes
        // with the window. They hold the state weakly, as it holds the web view.
        unsafe {
            let view = controller.CoreWebView2()?;
            let settings = view.Settings()?;
            settings.SetAreDevToolsEnabled(false)?;
            settings.SetIsWebMessageEnabled(false)?;
            settings.SetAreHostObjectsAllowed(false)?;
            if let Ok(settings) = settings.cast::<ICoreWebView2Settings4>() {
                settings.SetIsPasswordAutosaveEnabled(false)?;
                settings.SetIsGeneralAutofillEnabled(false)?;
            }
            let mut token = 0;
            let this = Rc::downgrade(state);
            let starting = NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let (Some(state), Some(args)) = (this.upgrade(), args) else { return Ok(()) };
                let url = text(|p| args.Uri(p));
                if !allowed(&url) {
                    log::info!("sign-in: kept from {}", https(&url).map_or("a page not on https", |(host, _)| host));
                    return args.SetCancel(true);
                }
                if returns(&url) {
                    state.returned.set(true);
                }
                state.name(&url);
                Ok(())
            }));
            view.add_NavigationStarting(&starting, &mut token)?;
            let this = Rc::downgrade(state);
            let completed = NavigationCompletedEventHandler::create(Box::new(move |view, _| {
                let (Some(state), Some(view)) = (this.upgrade(), view) else { return Ok(()) };
                look(&state, &view)
            }));
            view.add_NavigationCompleted(&completed, &mut token)?;
            // A link that opens a window opens here, as the sign-in is one path.
            let popup = NewWindowRequestedEventHandler::create(Box::new(move |view, args| {
                let (Some(view), Some(args)) = (view, args) else { return Ok(()) };
                args.SetHandled(true)?;
                let url = text(|p| args.Uri(p));
                if allowed(&url) { view.Navigate(&HSTRING::from(url)) } else { Ok(()) }
            }));
            view.add_NewWindowRequested(&popup, &mut token)?;
            if let Ok(view) = view.cast::<ICoreWebView2_4>() {
                let download = DownloadStartingEventHandler::create(Box::new(move |_, args| match args {
                    Some(args) => args.SetCancel(true),
                    None => Ok(()),
                }));
                view.add_DownloadStarting(&download, &mut token)?;
            }
            let mut area = RECT::default();
            GetClientRect(state.hwnd, &mut area)?;
            controller.SetBounds(area)?;
            controller.SetIsVisible(state.shown)?;
            if state.shown {
                _ = controller.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            }
            *state.controller.borrow_mut() = Some(controller);
            view.Navigate(&HSTRING::from(start))
        }
    }

    /// On a page of the site past its sign-in ones: its session read, and checked.
    fn look(state: &Rc<State>, view: &ICoreWebView2) -> windows::core::Result<()> {
        // SAFETY: calls on this thread's WebView2.
        unsafe {
            if state.checking.borrow().is_some() || !past_sign_in(&text(|p| view.Source(p))) {
                return Ok(());
            }
            let this = Rc::downgrade(state);
            let got = GetCookiesCompletedHandler::create(Box::new(move |result, list| {
                result?;
                let (Some(state), Some(list)) = (this.upgrade(), list) else { return Ok(()) };
                if let Some(session) = session_of(&list)? {
                    state.start_check(session);
                }
                Ok(())
            }));
            view.cast::<ICoreWebView2_2>()?.CookieManager()?.GetCookies(&HSTRING::from(format!("https://{HOST}/")), &got)
        }
    }

    /// The site's session among the cookies it is sent: the others' values are not read.
    ///
    /// SAFETY: on the web view's thread.
    unsafe fn session_of(list: &ICoreWebView2CookieList) -> windows::core::Result<Option<String>> {
        unsafe {
            let mut count = 0;
            list.Count(&mut count)?;
            for i in 0..count {
                let cookie = list.GetValueAtIndex(i)?;
                if is_session(&text(|p| cookie.Name(p)), &text(|p| cookie.Domain(p))) {
                    return Ok(Some(text(|p| cookie.Value(p))).filter(|s| !s.is_empty()));
                }
            }
            Ok(None)
        }
    }

    /// A string WebView2 gives ("" when it does not).
    fn text(get: impl FnOnce(*mut PWSTR) -> windows::core::Result<()>) -> String {
        let mut value = PWSTR::null();
        match get(&mut value) {
            Ok(()) => take_pwstr(value),
            Err(_) => String::new(),
        }
    }

    impl State {
        /// The window's title, with the host it shows, as it has no address bar to tell the site by.
        fn name(&self, url: &str) {
            let host = https(url).map_or("", |(host, _)| host);
            // SAFETY: a window of this thread's.
            unsafe { _ = SetWindowTextW(self.hwnd, &HSTRING::from(format!("{} · {host}", self.title))) };
        }

        /// Asks the site whether it takes `session`, off this thread, unless it refused it and no sign-in came since.
        fn start_check(&self, session: String) {
            if self.checking.borrow().is_some() {
                return;
            }
            let returned = self.returned.replace(false);
            if !returned && self.refused.borrow().as_ref() == Some(&session) {
                return;
            }
            *self.checking.borrow_mut() = Some(session.clone());
            let (check, answer) = (self.check, self.answer.clone());
            std::thread::spawn(move || {
                _ = answer.send(check(&session));
                post(CHECKED);
            });
        }

        /// The site's answer, and whether the window is done: it stays for the user to sign in when the session is
        /// refused; kept, or not for another reason (the network, too many requests), it ends.
        fn checked(&self) -> bool {
            let Ok(result) = self.answers.try_recv() else { return false };
            let session = self.checking.borrow_mut().take();
            if result.as_ref().is_err_and(|e| e == "login") {
                *self.refused.borrow_mut() = session;
                return false;
            }
            *self.outcome.borrow_mut() = result;
            true
        }

        fn fail(&self, e: &windows::core::Error) {
            log::warn!("sign-in: no WebView2: {e}");
            *self.outcome.borrow_mut() = Err("unavailable".into());
            // SAFETY: a message to this thread's window.
            unsafe { _ = PostMessageW(Some(self.hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) };
        }
    }

    unsafe extern "system" fn procedure(hwnd: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
        // SAFETY: the state `open` gave the window, which it keeps until the window's loop has ended; null before.
        unsafe {
            let state = (GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const State).as_ref();
            let controller = || state.and_then(|s| s.controller.borrow().clone());
            match message {
                WM_SIZE => {
                    let mut area = RECT::default();
                    if let Some(c) = controller()
                        && GetClientRect(hwnd, &mut area).is_ok()
                    {
                        _ = c.SetBounds(area);
                    }
                }
                WM_MOVE => {
                    if let Some(c) = controller() {
                        _ = c.NotifyParentWindowPositionChanged();
                    }
                }
                WM_SETFOCUS => {
                    if let Some(c) = controller() {
                        _ = c.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                    }
                }
                WM_DPICHANGED => {
                    let r = *(l.0 as *const RECT);
                    _ = SetWindowPos(hwnd, None, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE);
                }
                CHECKED => {
                    if let Some(state) = state {
                        if state.checked() {
                            _ = DestroyWindow(hwnd);
                        } else if state.returned.get()
                            && let Some(view) = controller().and_then(|c| c.CoreWebView2().ok())
                            && let Some(state) = kept(state)
                        {
                            // A sign-in came back while the one before it was being checked.
                            _ = look(&state, &view);
                        }
                    }
                }
                WM_DESTROY => {
                    let c = state.and_then(|s| s.controller.borrow_mut().take());
                    if let Some(c) = c {
                        _ = c.Close();
                    }
                    PostQuitMessage(0);
                }
                _ => return DefWindowProcW(hwnd, message, w, l),
            }
            LRESULT(0)
        }
    }

    /// The state behind the window's pointer, counted again.
    ///
    /// SAFETY: `state` is the pointer `open` took of its `Rc`, still held.
    unsafe fn kept(state: &State) -> Option<Rc<State>> {
        let state: *const State = state;
        unsafe {
            Rc::increment_strong_count(state);
            Some(Rc::from_raw(state))
        }
    }

    #[cfg(test)]
    mod tests {
        use std::sync::Mutex;

        /// The two tests share the one window.
        static ONE: Mutex<()> = Mutex::new(());
        static SEEN: Mutex<Vec<String>> = Mutex::new(Vec::new());

        /// Reads the `HttpOnly` cookie the site gives any visitor, from a hidden window that signs in to nothing: with
        /// the network and WebView2, by hand (`cargo test --lib signin -- --ignored`).
        #[test]
        #[ignore]
        fn live_reads_the_session_cookie() {
            let _one = ONE.lock().unwrap();
            assert!(super::runtime());
            let kept = super::run("test", "https://poe.game.qq.com/my-account", false, |s| {
                SEEN.lock().unwrap().push(s.into());
                Ok(())
            });
            assert_eq!(kept, Ok(()));
            let seen = SEEN.lock().unwrap();
            assert_eq!(seen.len(), 1);
            assert!(seen[0].len() >= 32 && seen[0].bytes().all(|b| b.is_ascii_hexdigit()), "not a POESESSID ({} long)", seen[0].len());
        }

        /// A visitor's session is refused by the real check, which leaves the window open until it is closed.
        #[test]
        #[ignore]
        fn live_stays_open_when_refused() {
            let _one = ONE.lock().unwrap();
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_secs(15));
                super::close();
            });
            let began = std::time::Instant::now();
            let refused = super::run("test", "https://poe.game.qq.com/my-account", false, crate::account::keep_tencent_session);
            assert_eq!(refused, Err("cancelled".into()));
            assert!(began.elapsed().as_secs() >= 14);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn goes_to_tencents_pages_alone() {
        for url in [SIGN_IN, "https://graph.qq.com/oauth2.0/authorize?client_id=1", "https://open.weixin.qq.com/connect/qrconnect", "https://qq.com"] {
            assert!(allowed(url), "{url}");
        }
        for url in [
            "http://poe.game.qq.com/",
            "https://evilqq.com/",
            "https://qq.com.evil.com/",
            "https://poe.game.qq.com@evil.com/",
            "https://evil.com\\.qq.com/",
            "https://evil.com/?a=.qq.com",
            "https://poe.game.qq.com:8443/",
            "file:///C:/x",
            "tencent://qq.com/",
            "https://",
            "",
        ] {
            assert!(!allowed(url), "{url}");
        }
    }

    #[test]
    fn reads_the_session_past_the_sign_in() {
        assert!(returns("https://poe.game.qq.com/login/tencent/auth/qq?code=1&state=2"));
        assert!(!returns(SIGN_IN));
        assert!(!returns("https://graph.qq.com/login/tencent/auth/qq"));
        for url in ["https://poe.game.qq.com/", "https://poe.game.qq.com/my-account", "https://poe.game.qq.com/forum?x=/login", "https://poe.game.qq.com"] {
            assert!(past_sign_in(url), "{url}");
        }
        for url in [SIGN_IN, "https://poe.game.qq.com/login", "https://poe.game.qq.com/login?x=1", "https://poe.game.qq.com/login/tencent/auth/qq?code=1", "https://graph.qq.com/my-account"] {
            assert!(!past_sign_in(url), "{url}");
        }
    }

    #[test]
    fn only_the_sites_session_is_read() {
        assert!(is_session("POESESSID", "poe.game.qq.com"));
        assert!(is_session("POESESSID", ".poe.game.qq.com"));
        assert!(!is_session("POESESSID", ".qq.com"));
        assert!(!is_session("p_skey", "poe.game.qq.com"));
        assert!(!is_session("uin", ".qq.com"));
    }
}
