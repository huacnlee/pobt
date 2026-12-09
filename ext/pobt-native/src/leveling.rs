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
    match read(Path::new(path), from.parse().unwrap_or(0), &marks) {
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

#[cfg(test)]
mod tests {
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
