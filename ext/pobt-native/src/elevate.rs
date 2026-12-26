//! POBT runs as administrator on Windows: Tencent's client does, and Windows (UIPI) keeps the keys the price check
//! presses from a window above the program pressing them. An installed POBT started without those rights starts itself
//! again with them (Windows asks: UAC) before it does anything else, its window and its single instance included.
//!
//! Asked for here, not in the program's manifest: a POBT from before this starts the version it updated to with
//! `CreateProcess`, which refuses a program whose manifest requires an administrator (error 740).
//!
//! It goes on without them when the player says no to Windows, and for an account that is not an administrator: another
//! account's rights would come with that account's folders, without the player's settings and builds. A development run
//! (`nsh run`, the tests, the build's own tools) is left as it was started.

/// Starts POBT again as administrator and ends this process, when it is an installed one without the rights that its
/// account can have. Returns otherwise.
pub fn ensure() {
    #[cfg(windows)]
    if packaged() && token::limited(std::process::id()) == Some(true) {
        wait_for_replaced();
        match run_as_administrator() {
            Ok(()) => std::process::exit(0),
            Err(e) => log::warn!("not started as administrator: {e}"),
        }
    }
}

/// Whether this is POBT as `nsh package` writes it: its code beside the program.
#[cfg(windows)]
fn packaged() -> bool {
    std::env::current_exe().is_ok_and(|exe| exe.with_file_name("nsh").join("bundle.nshc").is_file())
}

/// Waits for the POBT this one takes the place of (NSH's restart names it) to end: the one started as administrator
/// gets none of this process's environment, so it would not wait for it itself.
#[cfg(windows)]
fn wait_for_replaced() {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject};
    let Some(pid) = std::env::var("NSH_RESTART_AFTER").ok().and_then(|v| v.trim().parse().ok()) else { return };
    // SAFETY: plain calls; the handle is closed once waited on.
    unsafe {
        let process = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if !process.is_null() {
            WaitForSingleObject(process, 10_000);
            CloseHandle(process);
        }
    }
}

/// Starts this program with its arguments as administrator; an error when Windows does not (the player said no).
#[cfg(windows)]
fn run_as_administrator() -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::{SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW};
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let wide = |s: &std::ffi::OsStr| s.encode_wide().chain([0]).collect::<Vec<u16>>();
    let verb = wide("runas".as_ref());
    let file = wide(std::env::current_exe()?.as_os_str());
    let folder = wide(std::env::current_dir()?.as_os_str());
    let args: Vec<String> = std::env::args_os().skip(1).map(|a| quoted(&a.to_string_lossy())).collect();
    let args = wide(args.join(" ").as_ref());
    // SAFETY: the structure is zeroed, then its size and its strings, each ending with a NUL and alive for the call, set.
    unsafe {
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        // the call is over before this process ends
        info.fMask = SEE_MASK_NOASYNC;
        info.lpVerb = verb.as_ptr();
        info.lpFile = file.as_ptr();
        info.lpParameters = args.as_ptr();
        info.lpDirectory = folder.as_ptr();
        info.nShow = SW_SHOWNORMAL;
        if ShellExecuteExW(&mut info) == 0 { Err(std::io::Error::last_os_error()) } else { Ok(()) }
    }
}

/// `arg` as one argument of a Windows command line (`CommandLineToArgvW`'s rules).
#[cfg(any(windows, test))]
fn quoted(arg: &str) -> String {
    if !arg.is_empty() && !arg.contains([' ', '\t', '"']) {
        return arg.to_string();
    }
    let mut out = String::from("\"");
    let mut slashes = 0;
    for c in arg.chars() {
        match c {
            '\\' => slashes += 1,
            '"' => {
                out.push_str(&"\\".repeat(slashes * 2 + 1));
                slashes = 0;
                out.push(c);
                continue;
            }
            _ => {
                out.push_str(&"\\".repeat(slashes));
                slashes = 0;
            }
        }
        if c != '\\' {
            out.push(c);
        }
    }
    out.push_str(&"\\".repeat(slashes * 2));
    out.push('"');
    out
}

/// What rights a process has.
#[cfg(windows)]
pub mod token {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TOKEN_ELEVATION, TOKEN_ELEVATION_TYPE, TOKEN_INFORMATION_CLASS, TOKEN_QUERY, TokenElevation, TokenElevationType, TokenElevationTypeLimited,
    };
    use windows_sys::Win32::System::Threading::{OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION};

    /// `class` of the token of the process `pid`, a plain `T`; `None` when Windows does not tell.
    fn read<T: Copy>(pid: u32, class: TOKEN_INFORMATION_CLASS, empty: T) -> Option<T> {
        // SAFETY: plain calls; every handle opened is closed, `info` is a whole `T`, what `class` is, of the size given.
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if process.is_null() {
                return None;
            }
            let mut token: HANDLE = std::ptr::null_mut();
            let opened = OpenProcessToken(process, TOKEN_QUERY, &mut token) != 0;
            CloseHandle(process);
            if !opened {
                return None;
            }
            let mut info = empty;
            let mut len = 0u32;
            let read = GetTokenInformation(token, class, (&mut info as *mut T).cast(), std::mem::size_of::<T>() as u32, &mut len) != 0;
            CloseHandle(token);
            read.then_some(info)
        }
    }

    /// Whether the process `pid` runs as administrator (elevated).
    pub fn elevated(pid: u32) -> Option<bool> {
        read(pid, TokenElevation, TOKEN_ELEVATION { TokenIsElevated: 0 }).map(|t| t.TokenIsElevated != 0)
    }

    /// Whether the process `pid` runs without the administrator's rights its own account has (UAC's split token).
    pub fn limited(pid: u32) -> Option<bool> {
        read::<TOKEN_ELEVATION_TYPE>(pid, TokenElevationType, 0).map(|t| t == TokenElevationTypeLimited)
    }
}

#[cfg(test)]
mod tests {
    use super::quoted;

    #[test]
    fn quotes_arguments_as_windows_reads_them() {
        assert_eq!(quoted("--flag"), "--flag");
        assert_eq!(quoted(""), "\"\"");
        assert_eq!(quoted(r"C:\a b\"), r#""C:\a b\\""#);
        assert_eq!(quoted(r#"say "hi""#), r#""say \"hi\"""#);
        assert_eq!(quoted(r#"a\" b"#), r#""a\\\" b""#);
        assert_eq!(quoted(r"C:\plain\path"), r"C:\plain\path");
    }

    #[cfg(windows)]
    #[test]
    fn reads_this_process_s_rights() {
        let pid = std::process::id();
        let elevated = super::token::elevated(pid).unwrap();
        // the account's rights are either held or held back, never both
        assert!(!(elevated && super::token::limited(pid).unwrap()));
        assert!(!super::packaged());
    }
}
