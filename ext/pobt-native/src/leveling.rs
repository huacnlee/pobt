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
        Ok(i) => fitted(i.to_rgba8()).0,
        Err(e) => return e.to_string(),
    };
    match cleared(img).save_with_format(dst, image::ImageFormat::Png) {
        Ok(()) => String::new(),
        Err(e) => e.to_string(),
    }
}

/// A map picture of Exile UI's (`src`) as the page shows it, written to `dst` as a PNG unless it is there: without its
/// frame, cut to what is drawn, a sign in the squares that say where the player comes in (they are drawn empty). JSON
/// `{ width, height, rough }` (`rough`: its frame said it is no exact layout), or `{ error }`.
pub fn fit_map(src: &str, dst: &str) -> String {
    let img = match image::open(src) {
        Ok(i) => i.to_rgba8(),
        Err(e) => return json!({ "error": e.to_string() }).to_string(),
    };
    let (img, rough) = fitted(img);
    if !Path::new(dst).exists() {
        if let Err(e) = img.save_with_format(dst, image::ImageFormat::Png) {
            return json!({ "error": e.to_string() }).to_string();
        }
    }
    json!({ "width": img.width(), "height": img.height(), "rough": rough }).to_string()
}

/// How deep a picture's frame may be, with the JPEG's blur of it.
const FRAME: u32 = 7;

/// A picture without its frame, cut to what is drawn, its empty squares signed; and whether the frame was the orange
/// one of a rough layout.
fn fitted(mut img: image::RgbaImage) -> (image::RgbaImage, bool) {
    let (w, h) = img.dimensions();
    let lit = |p: &image::Rgba<u8>| p.0[0].max(p.0[1]).max(p.0[2]) > 48;
    let orange = |p: &image::Rgba<u8>| {
        let [r, g, b, _] = p.0.map(u32::from);
        r > 90 && b * 3 < r && g * 3 < r * 2
    };
    // what the JPEG spread of the frame inwards too
    let reddish = |p: &image::Rgba<u8>| {
        let [r, g, b, _] = p.0.map(u32::from);
        r > 9 && b * 3 < r && g * 3 < r * 2
    };
    if w <= 4 * FRAME || h <= 4 * FRAME {
        return (img, false);
    }
    let ring = || (0..w).flat_map(|x| [(x, 1), (x, h - 2)]).chain((0..h).flat_map(|y| [(1, y), (w - 2, y)]));
    let framed = ring().filter(|&(x, y)| orange(img.get_pixel(x, y))).count() * 3 > ring().count() * 2;
    if framed {
        // only the frame's own colour goes: a square may stand over it
        for y in 0..h {
            for x in 0..w {
                if x.min(y).min(w - 1 - x).min(h - 1 - y) < FRAME && reddish(img.get_pixel(x, y)) {
                    img.put_pixel(x, y, image::Rgba([0, 0, 0, 255]));
                }
            }
        }
    }
    sign_entrances(&mut img);
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0, 0);
    for (x, y, p) in img.enumerate_pixels() {
        // the frame's blur is no drawing
        let edge = framed && x.min(y).min(w - 1 - x).min(h - 1 - y) < FRAME && p.0[0].max(p.0[1]).max(p.0[2]) < 150;
        if lit(p) && !edge {
            (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
        }
    }
    if x1 <= x0 || y1 <= y0 {
        return (img, framed);
    }
    const ROOM: u32 = 10;
    let (left, top) = (x0.saturating_sub(ROOM), y0.saturating_sub(ROOM));
    let (right, bottom) = ((x1 + ROOM).min(w - 1), (y1 + ROOM).min(h - 1));
    (image::imageops::crop_imm(&img, left, top, right - left + 1, bottom - top + 1).to_image(), framed)
}

/// Draws the sign of a way in (an arrow through a door) in each square of the way's purple that has nothing in it.
fn sign_entrances(img: &mut image::RgbaImage) {
    let (w, h) = img.dimensions();
    let purple = |p: &image::Rgba<u8>| {
        let [r, g, b, _] = p.0.map(i32::from);
        (28..=75).contains(&r) && g < 26 && (30..=85).contains(&b) && (r - b).abs() < 26
    };
    let mut seen = vec![false; (w * h) as usize];
    let mut squares = Vec::new();
    for start in 0..w * h {
        let mut stack = vec![(start % w, start / w)];
        let (mut x0, mut y0, mut x1, mut y1, mut n) = (w, h, 0, 0, 0u32);
        while let Some((x, y)) = stack.pop() {
            let at = (y * w + x) as usize;
            if seen[at] || !purple(img.get_pixel(x, y)) {
                continue;
            }
            seen[at] = true;
            n += 1;
            (x0, y0, x1, y1) = (x0.min(x), y0.min(y), x1.max(x), y1.max(y));
            let beside = [(x.wrapping_sub(1), y), (x + 1, y), (x, y.wrapping_sub(1)), (x, y + 1)];
            stack.extend(beside.into_iter().filter(|&(x, y)| x < w && y < h));
        }
        if n == 0 {
            continue;
        }
        let (sw, sh) = (x1 - x0 + 1, y1 - y0 + 1);
        // whole and square, and its middle too: a dot or an icon would stand there
        let middle = |from: u32, size: u32| from + size * 3 / 10..from + size * 7 / 10;
        if (20..=70).contains(&sw) && sw.abs_diff(sh) <= 3 && n * 100 >= sw * sh * 85 && middle(y0, sh).all(|y| middle(x0, sw).all(|x| purple(img.get_pixel(x, y)))) {
            squares.push((x0, y0, sw.min(sh)));
        }
    }
    // in a square of 24: the arrow's shaft and head, the door's three sides
    let inked = |x: f32, y: f32| {
        let shaft = (3.0..14.0).contains(&x) && (y - 12.0).abs() < 1.6;
        let head = (9.5..15.5).contains(&x) && (y - 12.0).abs() < 15.5 - x && (y - 12.0).abs() > 11.5 - x;
        let door = ((18.5..21.5).contains(&x) && (4.0..20.0).contains(&y)) || ((12.0..21.5).contains(&x) && ((4.0..7.0).contains(&y) || (17.0..20.0).contains(&y)));
        shaft || head || door
    };
    for (x0, y0, side) in squares {
        for y in 0..side {
            for x in 0..side {
                let scale = 24.0 / side as f32;
                if inked((x as f32 + 0.5) * scale, (y as f32 + 0.5) * scale) {
                    img.put_pixel(x0 + x, y0 + y, image::Rgba([245, 236, 214, 255]));
                }
            }
        }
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
        if front != 0 && crate::elevate::token::elevated(front) == Some(true) && crate::elevate::token::elevated(own) == Some(false) {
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

    /// A picture drawn as Exile UI's are: its orange frame, an empty purple square (the way in), one with a dot.
    fn drawn() -> image::RgbaImage {
        let mut img = image::RgbaImage::from_pixel(300, 300, image::Rgba([0, 0, 0, 255]));
        let mut fill = |x0: u32, y0: u32, x1: u32, y1: u32, c: [u8; 3]| {
            for y in y0..y1 {
                for x in x0..x1 {
                    img.put_pixel(x, y, image::Rgba([c[0], c[1], c[2], 255]));
                }
            }
        };
        for (a, b, c, d) in [(0, 0, 300, 4), (0, 296, 300, 300), (0, 0, 4, 300), (296, 0, 300, 300)] {
            fill(a, b, c, d, [255, 106, 0]);
        }
        fill(40, 100, 80, 140, [48, 0, 50]);
        fill(200, 150, 240, 190, [48, 0, 50]);
        fill(216, 166, 224, 174, [255, 255, 255]);
        img
    }

    #[test]
    fn a_map_is_cut_to_what_is_drawn_and_its_way_in_signed() {
        let (out, rough) = super::fitted(drawn());
        assert!(rough);
        // the squares and ten points round them, the frame gone
        assert_eq!(out.dimensions(), (220, 110));
        let light = |x0: u32, y0: u32| (0..40).flat_map(|y| (0..40).map(move |x| (x, y))).filter(|&(x, y)| out.get_pixel(x0 + x, y0 + y).0[0] > 200).count();
        assert!(light(10, 10) > 150);
        // the one with a dot is a place to go: only its dot
        assert_eq!(light(170, 60), 64);
        // nothing drawn: left as it is
        let (blank, rough) = super::fitted(image::RgbaImage::from_pixel(100, 100, image::Rgba([0, 0, 0, 255])));
        assert_eq!((blank.dimensions(), rough), ((100, 100), false));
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
