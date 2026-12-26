//! The build guides' files in the folder Path of Exile 2 reads its build planner's from. The folder is the player's:
//! a file is replaced only when POBT wrote it and nobody changed it since, which its mark says
//! (`[POBT <guide>/<variant> <sum>]`, src/leveling/core/planner-file.ts), whatever its name; a name another file has
//! is left to it. Nothing else is touched.
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
struct Planned {
    file: String,
    text: String,
}

/// FNV-1a of the text's bytes.
fn fnv(text: &str) -> u32 {
    text.bytes().fold(0x811c_9dc5, |h, b| (h ^ u32::from(b)).wrapping_mul(0x0100_0193))
}

/// What the mark of a file POBT wrote says it is; none for a file without one, or changed since.
fn tag_of(text: &str) -> Option<&str> {
    let start = text.find("[POBT ")? + "[POBT ".len();
    let mark = &text[start..start + text[start..].find(']')?];
    let (tag, sum) = mark.rsplit_once(' ')?;
    let at = start + tag.len() + 1;
    let blank = format!("{}00000000{}", &text[..at], &text[at + sum.len()..]);
    (sum == format!("{:08x}", fnv(&blank))).then_some(tag)
}

/// Writes `text` whole or not at all; a `new` file never over one that came in the meantime.
fn put(path: &Path, text: &str, new: bool) -> std::io::Result<()> {
    if new {
        let mut f = fs::OpenOptions::new().write(true).create_new(true).open(path)?;
        return f.write_all(text.as_bytes()).inspect_err(|_| {
            let _ = fs::remove_file(path);
        });
    }
    let tmp = path.with_extension("build.pobt-tmp");
    fs::write(&tmp, text).and_then(|()| fs::rename(&tmp, path)).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

/// The files of `folder` POBT wrote as `tag`.
fn own(folder: &Path, tag: &str) -> std::io::Result<Vec<PathBuf>> {
    let mut out = Vec::new();
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();
        if path.extension().is_some_and(|e| e.eq_ignore_ascii_case("build")) && fs::read_to_string(&path).is_ok_and(|t| tag_of(&t) == Some(tag)) {
            out.push(path);
        }
    }
    out.sort();
    Ok(out)
}

/// Writes one file in `folder`, in place of the one POBT wrote of the same guide; where it is.
fn write_one(folder: &Path, planned: &Planned) -> std::io::Result<PathBuf> {
    let invalid = || std::io::Error::from(ErrorKind::InvalidInput);
    let tag = tag_of(&planned.text).ok_or_else(invalid)?;
    // a file's name only, never a path out of the folder
    let name = Path::new(&planned.file).file_name().filter(|n| *n == planned.file.as_str()).ok_or_else(invalid)?;
    let stem = Path::new(name).file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let old = own(folder, tag)?;
    for n in 1..1000 {
        let path = folder.join(if n == 1 { format!("{stem}.build") } else { format!("{stem} ({n}).build") });
        let mine = old.contains(&path);
        match put(&path, &planned.text, !mine) {
            Err(e) if !mine && e.kind() == ErrorKind::AlreadyExists => continue,
            r => r?,
        }
        // the same guide's under another name: another language's, or one beside a file that is gone
        for other in old.iter().filter(|o| **o != path) {
            fs::remove_file(other)?;
        }
        return Ok(path);
    }
    Err(ErrorKind::AlreadyExists.into())
}

/// Writes `files` (`[{ file, text }]`) in the planner's folder of the game's in `documents`:
/// `{ folder, files }`, or `{ folder, error }`, "noGame" when the game has no folder there, else why it failed.
pub fn write(documents: Option<PathBuf>, files: &str) -> Value {
    let Some(game) = documents.map(|d| d.join("My Games").join("Path of Exile 2")) else {
        return json!({ "folder": "", "error": "noGame" });
    };
    let folder = game.join("BuildPlanner");
    let failed = |e: String| json!({ "folder": folder.to_string_lossy(), "error": e });
    if !game.is_dir() {
        return failed("noGame".into());
    }
    let run = || -> Result<Vec<String>, String> {
        let files: Vec<Planned> = serde_json::from_str(files).map_err(|e| e.to_string())?;
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let one = |f| write_one(&folder, f).map(|p| p.file_name().unwrap_or_default().to_string_lossy().into_owned());
        files.iter().map(|f| one(f).map_err(|e| e.to_string())).collect()
    };
    match run() {
        Ok(files) => json!({ "folder": folder.to_string_lossy(), "files": files }),
        Err(e) => {
            log::warn!("the planner's files in {}: {e}", folder.display());
            failed(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn marked(tag: &str, body: &str) -> String {
        let blank = format!("{{\"description\": \"[POBT {tag} 00000000]\", \"name\": \"{body}\"}}\n");
        blank.replace("00000000", &format!("{:08x}", fnv(&blank)))
    }
    fn ask(file: &str, text: &str) -> String {
        json!([{ "file": file, "text": text }]).to_string()
    }
    /// A Documents folder of the test's own, with the planner's folder in it.
    fn documents(name: &str) -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!("pobt-planner-{name}-{}", std::process::id()));
        let folder = dir.join("My Games/Path of Exile 2/BuildPlanner");
        fs::create_dir_all(&folder).unwrap();
        (dir, folder)
    }
    fn all(folder: &Path) -> BTreeMap<String, Vec<u8>> {
        fs::read_dir(folder).unwrap().map(|e| e.unwrap().path()).map(|p| (p.file_name().unwrap().to_string_lossy().into_owned(), fs::read(&p).unwrap())).collect()
    }

    #[test]
    fn marks() {
        let text = marked("a/start", "冰喷");
        assert_eq!(tag_of(&text), Some("a/start"));
        assert_eq!(tag_of(&text.replace("冰喷", "changed")), None);
        for none in ["{\"name\": \"POBT a\"}", "[POBT ", "[POBT ]", "[POBT 冰]"] {
            assert_eq!(tag_of(none), None);
        }
        // as src/leveling/core/planner-file.ts reckons it (planner-file.spec.ts has the same)
        assert_eq!(format!("{:08x}", fnv("冰喷 POBT")), "9c32e365");
    }

    #[test]
    fn ours_is_replaced_and_no_other_file_touched() {
        let (dir, folder) = documents("replace");
        fs::write(folder.join("theirs.build"), "{\"name\": \"theirs\"}").unwrap();
        fs::write(folder.join("odd.build"), [0xff, 0xfe, 0x00]).unwrap();
        fs::write(folder.join("other.build"), marked("b/start", "another guide")).unwrap();
        let mut want = all(&folder);

        let r = write(Some(dir.clone()), &ask("POBT a.build", &marked("a/start", "one")));
        assert_eq!(r["files"], json!(["POBT a.build"]));
        write(Some(dir.clone()), &ask("POBT a.build", &marked("a/start", "two")));
        want.insert("POBT a.build".into(), marked("a/start", "two").into());
        assert_eq!(all(&folder), want);
        // another language's name takes the place of the first; the other variant is a file of its own
        write(Some(dir.clone()), &ask("POBT 甲.build", &marked("a/start", "three")));
        write(Some(dir.clone()), &ask("POBT a (currency).build", &marked("a/rich", "rich")));
        want.remove("POBT a.build");
        want.insert("POBT 甲.build".into(), marked("a/start", "three").into());
        want.insert("POBT a (currency).build".into(), marked("a/rich", "rich").into());
        assert_eq!(all(&folder), want);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_name_that_is_taken_is_left_to_its_file() {
        let (dir, folder) = documents("taken");
        // the player's own by our name, then ours as the player changed it
        fs::write(folder.join("POBT a.build"), "theirs").unwrap();
        let changed = marked("a/start", "one").replace("one", "mine now");
        fs::write(folder.join("POBT a (2).build"), &changed).unwrap();
        for body in ["one", "two"] {
            let r = write(Some(dir.clone()), &ask("POBT a.build", &marked("a/start", body)));
            assert_eq!(r["files"], json!(["POBT a (3).build"]));
        }
        let now = all(&folder);
        assert_eq!(now.len(), 3);
        assert_eq!(now["POBT a.build"], b"theirs");
        assert_eq!(now["POBT a (2).build"], changed.into_bytes());
        assert_eq!(now["POBT a (3).build"], marked("a/start", "two").into_bytes());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn what_cannot_be_written_is_said() {
        let (dir, folder) = documents("missing");
        let text = marked("a/start", "one");
        // a path out of the folder, and a text without the mark
        assert!(write(Some(dir.clone()), &ask("../a.build", &text))["error"].is_string());
        assert!(write(Some(dir.clone()), &ask("a.build", "{}"))["error"].is_string());
        assert!(all(&folder).is_empty());
        // the planner's folder is made in the game's, the game's never
        fs::remove_dir_all(&folder).unwrap();
        assert_eq!(write(Some(dir.clone()), &ask("a.build", &text))["files"], json!(["a.build"]));
        fs::remove_dir_all(dir.join("My Games")).unwrap();
        assert_eq!(write(Some(dir.clone()), &ask("a.build", &text))["error"], "noGame");
        assert_eq!(write(None, &ask("a.build", &text))["error"], "noGame");
        assert!(!dir.join("My Games").exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
