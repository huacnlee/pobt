//! The Leveling tab's reads of the game's log (`logs/Client.txt` beside the game, src/leveling): the lines it follows,
//! from where it last read. A log grows to hundreds of MB; its lines are read one by one and only those with one of
//! the marks the tab gives are kept (src/leveling/core/log.ts `LINE_MARKS`), so a first read of a whole log is a
//! second's work and a few thousand lines.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Seek, SeekFrom};
use std::path::Path;

use serde_json::json;

/// What `read` gives: where the next read starts, and the lines with a mark.
#[derive(Debug, PartialEq)]
pub struct Read {
    pub next: u64,
    pub lines: Vec<String>,
}

/// The whole lines of the log `path` from byte `from` with one of `marks` in them, and where the next read starts
/// (after the last whole line: a line the game is still writing is read the next time). A log shorter than `from` was
/// written anew (the game deletes it when it is told to): it is read from its start.
pub fn read(path: &Path, from: u64, marks: &[String]) -> io::Result<Read> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let mut at = if from > size { 0 } else { from };
    file.seek(SeekFrom::Start(at))?;
    let mut reader = BufReader::with_capacity(1 << 20, file);
    let mut lines = Vec::new();
    let mut buf = Vec::new();
    loop {
        buf.clear();
        let n = reader.read_until(b'\n', &mut buf)?;
        if n == 0 || buf.last() != Some(&b'\n') {
            break;
        }
        at += n as u64;
        let line = String::from_utf8_lossy(&buf);
        if marks.iter().any(|m| line.contains(m.as_str())) {
            lines.push(line.trim_end().to_string());
        }
    }
    Ok(Read { next: at, lines })
}

/// `read` for TSX (`Pob.levelingRead`): JSON `{ next, lines }`, or `{ error }`.
pub fn read_json(path: &str, from: &str, marks: &str) -> String {
    let marks: Vec<String> = serde_json::from_str(marks).unwrap_or_default();
    // a relative path is the folder POBT started in's, even once the build screens' Path of Building moved the process
    // into its own (as `read_build_file`)
    let path = match crate::host::service::FIRST_DIR.get() {
        Some(dir) if Path::new(path).is_relative() => dir.join(path),
        _ => Path::new(path).to_path_buf(),
    };
    match read(&path, from.parse().unwrap_or(0), &marks) {
        Ok(r) => json!({ "next": r.next, "lines": r.lines }).to_string(),
        Err(e) => json!({ "error": e.to_string() }).to_string(),
    }
}

/// The game logs of the games found where they are often installed (`patch::apply::find_installs`), as JSON
/// `[{ root, log, tencent }]`: each one's `logs/Client.txt` that is there.
pub fn find_json() -> String {
    let list: Vec<_> = crate::patch::apply::find_installs()
        .into_iter()
        .filter_map(|root| {
            let log = Path::new(&root).join("logs").join("Client.txt");
            log.is_file().then(|| json!({ "tencent": crate::patch::apply::is_tencent(Path::new(&root)), "log": log.to_string_lossy(), "root": root }))
        })
        .collect();
    serde_json::to_string(&list).unwrap_or_default()
}

/// A log the player chose (`<game>/logs/Client.txt`), as `find_json` gives each: JSON `{ root, log, tencent }`, its
/// game's folder the one its `logs` folder is in.
pub fn inspect_json(log: &str) -> String {
    let path = Path::new(log);
    let root = path.parent().and_then(Path::parent).unwrap_or(path);
    json!({ "tencent": crate::patch::apply::is_tencent(root), "log": log, "root": root.to_string_lossy() }).to_string()
}

/// The guide spoken now: stopped when the next one starts.
static SPEAKING: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);

/// A map picture of Exile UI's (a JPEG, its lines on black) made clear where it is black, to `dst` as a PNG: the
/// overlay shows the game through it. Each pixel's alpha is how bright it is (its brightest channel, the JPEG's noise
/// near black dropped), its colour brought back to full so the lines stay as bright. "" once written, or why not.
pub fn clear_map(src: &str, dst: &str) -> String {
    let img = match image::open(src) {
        Ok(i) => i.to_rgba8(),
        Err(e) => return e.to_string(),
    };
    match cleared(img).save_with_format(dst, image::ImageFormat::Png) {
        Ok(()) => String::new(),
        Err(e) => e.to_string(),
    }
}

/// Black made clear: alpha by brightness, from `FLOOR` (the JPEG's noise) up, full a little above it.
fn cleared(mut img: image::RgbaImage) -> image::RgbaImage {
    const FLOOR: u32 = 28;
    for p in img.pixels_mut() {
        let [r, g, b, _] = p.0;
        let m = u32::from(r.max(g).max(b));
        if m <= FLOOR {
            p.0 = [0, 0, 0, 0];
            continue;
        }
        let a = ((m - FLOOR) * 255 * 2 / (255 - FLOOR)).min(255);
        let up = |c: u8| (u32::from(c) * 255 / m).min(255) as u8;
        p.0 = [up(r), up(g), up(b), a as u8];
    }
    img
}

/// Speaks `text` with the system's voice of `language` (`zh-CN`, `en`, `zh-TW`, `ko`…; its first voice of that
/// language, else its default), stopping what it was saying: Windows' voices (System.Speech, through PowerShell with no
/// window), macOS's `say`. "" once started, or why not.
pub fn speak(text: &str, language: &str) -> String {
    use std::io::Write;
    use std::process::{Command, Stdio};
    let mut speaking = SPEAKING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(mut child) = speaking.take() {
        let _ = child.kill();
    }
    if text.trim().is_empty() {
        return String::new();
    }
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        // only letters, digits and "-" reach the script
        let culture: String = language.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
        let script = format!(
            "[Console]::InputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Speech;             $s=New-Object System.Speech.Synthesis.SpeechSynthesizer;             $v=$s.GetInstalledVoices()|Where-Object{{$_.Enabled -and $_.VoiceInfo.Culture.Name -like '{culture}*'}}|Select-Object -First 1;             if($v){{$s.SelectVoice($v.VoiceInfo.Name)}};$s.Speak([Console]::In.ReadToEnd())"
        );
        let mut c = Command::new("powershell");
        c.args(["-NoProfile", "-NonInteractive", "-Command", &script]).creation_flags(0x0800_0000);
        c
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let _ = language;
        let mut c = Command::new("say");
        c.arg("-f").arg("-");
        c
    };
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut command = {
        let _ = language;
        let mut c = Command::new("spd-say");
        c.arg("-e");
        c
    };
    match command.stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
        Ok(mut child) => {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(text.as_bytes());
            }
            *speaking = Some(child);
            String::new()
        }
        Err(e) => e.to_string(),
    }
}

/// Whether the process `pid` runs as administrator (elevated); `None` when Windows does not tell.
#[cfg(windows)]
fn elevated(pid: u32) -> Option<bool> {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY, TokenElevation};
    use windows_sys::Win32::System::Threading::{OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION};
    // SAFETY: plain calls; every handle opened is closed, `info` is a whole TOKEN_ELEVATION of the size given.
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
        let mut info = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut len = 0u32;
        let read = GetTokenInformation(token, TokenElevation, (&mut info as *mut TOKEN_ELEVATION).cast(), std::mem::size_of::<TOKEN_ELEVATION>() as u32, &mut len) != 0;
        CloseHandle(token);
        read.then_some(info.TokenIsElevated != 0)
    }
}

/// The price check's copy: presses Ctrl+Alt+C (the game's advanced copy, its mods' kinds, tiers and ranges with them)
/// for the window in front (the game, over the item under the pointer), as the player would, the player's hotkey
/// having asked for it. Ctrl the player still holds (the hotkey's) is left held, as it is. "" once sent; "elevated" when the window in front runs as administrator and POBT does not (Tencent's client
/// does): Windows keeps the keys of a program from a program above it; else why not (Windows only).
pub fn copy_item() -> String {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Threading::GetCurrentProcessId;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VK_CONTROL, VK_MENU};
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
        // SAFETY: plain calls; `pid` is written by the call.
        let front = unsafe {
            let mut pid = 0u32;
            GetWindowThreadProcessId(GetForegroundWindow(), &mut pid);
            pid
        };
        // SAFETY: a plain call.
        let own = unsafe { GetCurrentProcessId() };
        if front != 0 && elevated(front) == Some(true) && elevated(own) == Some(false) {
            return "elevated".into();
        }
        let key = |vk: u16, up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { 0 }, time: 0, dwExtraInfo: 0 } },
        };
        let c = b'C' as u16;
        // SAFETY: a plain call; the high bit is set while the key is down.
        let held = unsafe { GetAsyncKeyState(VK_CONTROL as i32) } < 0;
        // Alt with it: the advanced copy, each mod headed by its kind and tier and its rolls' ranges
        let alt = VK_MENU;
        let inputs: Vec<INPUT> = if held {
            vec![key(alt, false), key(c, false), key(c, true), key(alt, true)]
        } else {
            vec![key(VK_CONTROL, false), key(alt, false), key(c, false), key(c, true), key(alt, true), key(VK_CONTROL, true)]
        };
        // SAFETY: `inputs` holds whole INPUTs of the size given.
        let sent = unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32) };
        if sent as usize == inputs.len() { String::new() } else { std::io::Error::last_os_error().to_string() }
    }
    #[cfg(not(windows))]
    "unsupported".into()
}

#[cfg(test)]
mod tests {
    #[test]
    fn black_is_clear_and_lines_stay_bright() {
        let mut img = image::RgbaImage::new(3, 1);
        img.put_pixel(0, 0, image::Rgba([0, 0, 0, 255]));
        img.put_pixel(1, 0, image::Rgba([10, 12, 8, 255]));
        img.put_pixel(2, 0, image::Rgba([120, 240, 60, 255]));
        let out = super::cleared(img);
        assert_eq!(out.get_pixel(0, 0).0[3], 0);
        assert_eq!(out.get_pixel(1, 0).0[3], 0);
        let line = out.get_pixel(2, 0).0;
        assert_eq!(line[3], 255);
        assert_eq!(line[1], 255);
        assert_eq!(line[0], 127);
    }

    use super::*;

    #[test]
    fn reads_whole_lines_with_a_mark_from_where_it_left() {
        let dir = std::env::temp_dir().join(format!("pobt-leveling-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Client.txt");
        let first = "2025/09/11 20:08:30 1 a [DEBUG Client 1] Generating level 1 area \"G1_1\" with seed 1\r\n2025/09/11 20:08:31 1 a [DEBUG Client 1] Connect time\n";
        std::fs::write(&path, format!("{first}2025/09/11 20:12:16 1 a [INFO Client 1] : 阿布（游侠）目前等级： 2")).unwrap();
        let marks = vec!["Generating level ".to_string(), "] : ".to_string()];
        let r = read(&path, 0, &marks).unwrap();
        assert_eq!(r.lines, vec!["2025/09/11 20:08:30 1 a [DEBUG Client 1] Generating level 1 area \"G1_1\" with seed 1"]);
        assert_eq!(r.next, first.len() as u64);
        // the line being written, once whole
        let mut text = std::fs::read_to_string(&path).unwrap();
        text.push('\n');
        std::fs::write(&path, &text).unwrap();
        let r = read(&path, r.next, &marks).unwrap();
        assert_eq!(r.lines, vec!["2025/09/11 20:12:16 1 a [INFO Client 1] : 阿布（游侠）目前等级： 2"]);
        assert_eq!(r.next, text.len() as u64);
        // written anew, shorter
        std::fs::write(&path, "2025/09/12 10:00:00 ***** LOG FILE OPENING *****\n").unwrap();
        let r = read(&path, 10_000, &marks).unwrap();
        assert!(r.lines.is_empty());
        assert_eq!(r.next, 49);
        std::fs::remove_dir_all(&dir).ok();
    }
}
