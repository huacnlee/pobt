//! What the price check's window is placed and closed by, as Awakened PoE Trade's is: the game's window (its client
//! area on the screen, `POEWindowClass`, Path of Exile's and Path of Exile 2's, Tencent's clients too), and the
//! pointer with the modifier keys held. In the screen's pixels; Windows only.

use serde_json::{json, Value};

/// The game's client area on the screen, `{ x, y, width, height }` in pixels; null when no game runs (or it is
/// minimized), and off Windows.
pub fn game_area() -> Value {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::{POINT, RECT};
        use windows_sys::Win32::Graphics::Gdi::ClientToScreen;
        use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, GetClientRect, IsIconic};
        let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
        // SAFETY: plain calls; `class` ends with a NUL, `rect` and `origin` are written by the calls.
        unsafe {
            let hwnd = FindWindowW(class.as_ptr(), std::ptr::null());
            if hwnd.is_null() || IsIconic(hwnd) != 0 {
                return Value::Null;
            }
            let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            let mut origin = POINT { x: 0, y: 0 };
            if GetClientRect(hwnd, &mut rect) == 0 || ClientToScreen(hwnd, &mut origin) == 0 || rect.right <= 0 || rect.bottom <= 0 {
                return Value::Null;
            }
            json!({ "x": origin.x, "y": origin.y, "width": rect.right, "height": rect.bottom })
        }
    }
    #[cfg(not(windows))]
    Value::Null
}

/// Whose window is in front: "game", "pobt" (this program's) or "" (another's), for the hotkey to be held only while the
/// game is played: held always, it would be taken from every other program. "game" off Windows, where it is not told.
pub fn front() -> &'static str {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId};
        let mut class = [0u16; 32];
        let mut pid = 0u32;
        // SAFETY: plain calls; `class` is of the length given, `pid` is written by the call.
        let len = unsafe {
            let hwnd = GetForegroundWindow();
            GetWindowThreadProcessId(hwnd, &mut pid);
            GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32)
        };
        if String::from_utf16_lossy(&class[..len.max(0) as usize]) == "POEWindowClass" {
            "game"
        } else if pid == std::process::id() {
            "pobt"
        } else {
            ""
        }
    }
    #[cfg(not(windows))]
    "game"
}

/// Puts the game's window in front when this program's is (the price check's, clicked in): the keys pressed next are
/// the game's. Whether the game is in front after it.
pub fn to_game() -> bool {
    #[cfg(windows)]
    if front() == "pobt" {
        use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, SetForegroundWindow};
        let class: Vec<u16> = "POEWindowClass".encode_utf16().chain([0]).collect();
        // SAFETY: plain calls; `class` ends with a NUL.
        unsafe {
            let hwnd = FindWindowW(class.as_ptr(), std::ptr::null());
            if !hwnd.is_null() {
                SetForegroundWindow(hwnd);
            }
        }
    }
    front() == "game"
}

/// The pointer on the screen and a mouse button down or not, `{ x, y, pressed }` (pixels); null off Windows.
pub fn pointer() -> Value {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
        use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;
        let mut p = POINT { x: 0, y: 0 };
        // SAFETY: plain calls; `p` is written by the call; the high bit of a key's state is set while it is down.
        unsafe {
            if GetCursorPos(&mut p) == 0 {
                return Value::Null;
            }
            let pressed = [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].iter().any(|&k| GetAsyncKeyState(k as i32) < 0);
            json!({ "x": p.x, "y": p.y, "pressed": pressed })
        }
    }
    #[cfg(not(windows))]
    Value::Null
}

