//! The player's own filters: a `.filter` file chosen on the Filters page (saved from poe2filter.com or any other site),
//! put in the game's filter folder under its own name, without the names the installed game lacks, and with POBT's drop
//! sounds when asked. The file as chosen is kept in POBT's settings folder with a record of the copy made of it: the
//! copy is made again when the game is updated, and one the player changed since is told from it and left alone.
use super::{PACK, client_bases, compatible, digest, download_sounds, game_dir, install_sounds, render, replace, tokens};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

/// The largest filter taken: NeverSink's are under 1 MB.
const LIMIT: u64 = 8 * 1024 * 1024;
/// The most sound files told as missing.
const TOLD: usize = 20;

/// A filter added, by its name in `added.json`.
#[derive(Serialize, Deserialize, Clone)]
struct Added {
    /// The digest of the copy in the game's folder: a file of another is the player's.
    hash: String,
    /// POBT's drop sounds in place of the game's.
    custom: bool,
    /// The file chosen was itself in the game's folder: removed from the list, it goes back as it was.
    adopted: bool,
}

/// A filter's name from its file's; None for what is no name of a file here.
fn name_of(path: &Path) -> Option<&str> {
    let stem = path.file_stem()?.to_str()?;
    let bad = |c: char| c.is_control() || r#"/\:*?"<>|"#.contains(c);
    let plain = stem.chars().count() <= 100
        && !stem.chars().any(bad)
        && stem.trim() == stem
        && !stem.starts_with('.')
        && !stem.ends_with('.');
    (plain && !stem.is_empty()).then_some(stem)
}

/// The text of a filter: UTF-8, its first word one that starts a rule (or takes another file's in).
fn text_of(bytes: Vec<u8>) -> Option<String> {
    let text = String::from_utf8(bytes).ok()?;
    let plain = text.trim_start_matches('\u{feff}');
    let first = plain.lines().find_map(|l| tokens(l).next())?;
    let rules = plain
        .lines()
        .any(|l| matches!(tokens(l).next(), Some("Show" | "Hide" | "Minimal")));
    let starts = matches!(first, "Show" | "Hide" | "Minimal" | "Import");
    (starts && rules && !plain.contains('\0')).then(|| plain.to_owned())
}

/// The sound files a filter plays that are not in the game's folder, where the game looks for them.
fn missing_sounds(text: &str, dir: &Path) -> BTreeSet<String> {
    text.lines()
        .filter(|l| tokens(l).next() == Some("CustomAlertSound"))
        .filter_map(|l| l.split('"').nth(1))
        .filter(|f| !f.is_empty() && *f != "None" && !dir.join(f.replace('\\', "/")).is_file())
        .map(str::to_owned)
        .take(TOLD)
        .collect()
}

/// Where the own filters of a game are: the game's folder, and that of the files as they were chosen.
pub(super) struct Own<'a> {
    pub dir: PathBuf,
    pub kept: PathBuf,
    /// The base items of the installed clients, read only when a file is written.
    pub bases: &'a dyn Fn() -> Vec<Vec<String>>,
    pub audio: &'a dyn Fn() -> Result<Vec<u8>, String>,
}

impl Own<'_> {
    fn file(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{name}.filter"))
    }

    fn original(&self, name: &str) -> PathBuf {
        self.kept.join(format!("{name}.filter"))
    }

    fn list(&self) -> BTreeMap<String, Added> {
        let read = fs::read(self.kept.join("added.json")).unwrap_or_default();
        let mut list: BTreeMap<String, Added> = serde_json::from_slice(&read).unwrap_or_default();
        list.retain(|name, _| name_of(&self.file(name)) == Some(name));
        list
    }

    fn save(&self, list: &BTreeMap<String, Added>) -> Result<(), String> {
        let data = serde_json::to_vec_pretty(list).map_err(|e| e.to_string())?;
        replace(&self.kept.join("added.json"), &data).map_err(|e| e.to_string())
    }

    /// "installed", "missing" (deleted from the game's folder) or "changed" (not the copy POBT made).
    fn state(&self, name: &str, added: &Added) -> &'static str {
        match fs::read_to_string(self.file(name)) {
            Ok(text) if digest(&text) == added.hash => "installed",
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => "missing",
            _ => "changed",
        }
    }

    pub fn status(&self) -> Value {
        let filters: Vec<Value> = self
            .list()
            .iter()
            .map(|(name, added)| json!({ "name": name, "state": self.state(name, added) }))
            .collect();
        json!({ "filters": filters, "path": self.dir })
    }

    /// Writes `name`'s copy of `text`, when it is another than the one there; its digest.
    fn write(&self, name: &str, text: &str, custom: bool, bases: &[Vec<String>]) -> Result<String, String> {
        let mut body = compatible(text, bases);
        if custom {
            let (rendered, sounds) = render(&body);
            if !sounds.is_empty() {
                install_sounds(&self.dir.join(&PACK.folder), (self.audio)()?)?;
            }
            body = rendered;
        }
        let path = self.file(name);
        if fs::read(&path).ok().as_deref() != Some(body.as_bytes()) {
            replace(&path, body.as_bytes()).map_err(|e| e.to_string())?;
        }
        Ok(digest(&body))
    }

    /// Adds the filter at `path`, or puts it in place of the one added before under its name. Another file of the
    /// player's by that name is never written over, but the very file chosen may be the one in the game's folder.
    pub fn add(&self, path: &Path, custom: bool) -> Result<Value, String> {
        let filter = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("filter"));
        if !filter || !path.is_file() {
            return Err("not-a-filter".into());
        }
        let name = name_of(path).ok_or("bad-name")?;
        if fs::metadata(path).map_err(|e| e.to_string())?.len() > LIMIT {
            return Err("too-large".into());
        }
        let text = text_of(fs::read(path).map_err(|e| e.to_string())?).ok_or("not-a-filter")?;
        // one of POBT's own files is a source's to update
        if super::SOURCES.iter().any(|s| text.starts_with(s.header)) {
            return Err("pobts-own".into());
        }
        let mut list = self.list();
        let target = self.file(name);
        let before = list.get(name).map(|a| (self.state(name, a), a.adopted));
        let same = matches!((fs::canonicalize(path), fs::canonicalize(&target)), (Ok(a), Ok(b)) if a == b);
        match before {
            // POBT's copy itself: the file kept is what it was made of
            Some(("installed", _)) if same => return Err("already".into()),
            Some(("installed" | "missing", _)) => {}
            _ if same || !target.exists() => {}
            _ => return Err("exists".into()),
        }
        replace(&self.original(name), text.as_bytes()).map_err(|e| e.to_string())?;
        let hash = self.write(name, &text, custom, &(self.bases)())?;
        let adopted = same || before.is_some_and(|(_, adopted)| adopted);
        list.insert(name.to_owned(), Added { hash, custom, adopted });
        self.save(&list)?;
        let mut status = self.status();
        status["added"] = json!(name);
        status["sounds"] = json!(missing_sounds(&text, &self.dir));
        Ok(status)
    }

    /// Makes the copies again from the files kept: the names left out follow the installed game. One the player changed
    /// or deleted stays so.
    pub fn refresh(&self) -> Result<Value, String> {
        let mut list = self.list();
        let mut bases = None;
        let mut changed = false;
        for (name, added) in &mut list {
            if self.state(name, added) != "installed" {
                continue;
            }
            let text = fs::read_to_string(self.original(name)).map_err(|e| format!("{name}: {e}"))?;
            let bases = bases.get_or_insert_with(|| (self.bases)());
            let hash = self.write(name, &text, added.custom, bases)?;
            changed |= hash != added.hash;
            added.hash = hash;
        }
        if changed {
            self.save(&list)?;
        }
        Ok(self.status())
    }

    /// Takes a filter off the list, and its copy out of the game's folder: one that was there before goes back as it
    /// was, one the player changed since stays.
    pub fn remove(&self, name: &str) -> Result<Value, String> {
        let mut list = self.list();
        let added = list.get(name).ok_or("unknown filter")?;
        if self.state(name, added) == "installed" {
            if added.adopted {
                let text = fs::read(self.original(name)).map_err(|e| e.to_string())?;
                replace(&self.file(name), &text).map_err(|e| e.to_string())?;
            } else {
                fs::remove_file(self.file(name)).map_err(|e| e.to_string())?;
            }
        }
        list.remove(name);
        self.save(&list)?;
        let _ = fs::remove_file(self.original(name));
        Ok(self.status())
    }
}

/// Runs `action` on the own filters of `game` where they are on this computer.
pub(super) fn on<T>(game: &str, action: impl FnOnce(&Own) -> Result<T, String>) -> Result<T, String> {
    let root = dirs::document_dir().ok_or("Documents unavailable")?.join("My Games");
    let dir = game_dir(&root, game)?;
    let kept = dirs::config_dir()
        .ok_or("The settings folder is unavailable")?
        .join("pobt")
        .join("filters")
        .join(game);
    action(&Own { dir, kept, bases: &|| client_bases(game), audio: &download_sounds })
}

#[cfg(test)]
mod tests {
    use super::*;

    const RULES: &str = "#comment\n\nShow\n\tBaseType == \"Gold Ring\" \"New Ring\"\n\tCustomAlertSound \"ding.mp3\" 300\nHide\n";

    #[test]
    fn names() {
        assert_eq!(name_of(Path::new("x/my filter.filter")), Some("my filter"));
        for bad in ["", "..", ".hidden", " a.filter", "a..filter"] {
            assert_eq!(name_of(Path::new(bad)), None, "{bad:?}");
        }
        assert_eq!(name_of(Path::new(&format!("{}.filter", "a".repeat(101)))), None);
    }

    #[test]
    fn texts() {
        assert!(text_of(format!("\u{feff}{RULES}").into_bytes()).unwrap().starts_with("#comment"));
        assert!(text_of(b"Import \"a.filter\"\nShow\n".to_vec()).is_some());
        for bad in [&b"<html>\nShow\n"[..], b"", b"# only words\n", b"Show\n\0", b"\xff\xfeS\0h\0", b"Import \"a\"\n"] {
            assert!(text_of(bad.to_vec()).is_none(), "{bad:?}");
        }
    }

    #[test]
    fn a_file_added_refreshed_and_removed() {
        let root = std::env::temp_dir().join(format!("pobt-own-filters-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let chosen = root.join("mine.filter");
        fs::write(&chosen, RULES).unwrap();
        let old = || vec![vec!["gold ring".to_string()]];
        let new = || vec![vec!["gold ring".to_string(), "new ring".to_string()]];
        let silent = || Err("unexpected audio download".to_string());
        let at = |bases| Own { dir: root.join("game"), kept: root.join("kept"), bases, audio: &silent };
        let copy = root.join("game/mine.filter");
        let read = || fs::read_to_string(&copy).unwrap();

        let added = at(&old).add(&chosen, false).unwrap();
        assert_eq!((&added["added"], &added["sounds"]), (&json!("mine"), &json!(["ding.mp3"])));
        assert_eq!(added["filters"], json!([{ "name": "mine", "state": "installed" }]));
        assert!(!read().contains("New Ring"));
        // its own words, nothing put before them
        assert!(read().starts_with("#comment\n"));
        // the game updated: its new names come back
        at(&new).refresh().unwrap();
        assert!(read().contains("New Ring"));
        // chosen again, changed: the new one takes its place; POBT's copy itself is no new file
        fs::write(&chosen, format!("{RULES}# 2\n")).unwrap();
        at(&new).add(&chosen, false).unwrap();
        assert!(read().ends_with("# 2\n"));
        assert_eq!(at(&new).add(&copy, false).unwrap_err(), "already");

        // changed in the game's folder: never written over, nor deleted with its entry
        fs::write(&copy, "the player's").unwrap();
        assert_eq!(at(&new).add(&chosen, false).unwrap_err(), "exists");
        assert_eq!(at(&new).refresh().unwrap()["filters"][0]["state"], "changed");
        assert_eq!(at(&new).remove("mine").unwrap()["filters"], json!([]));
        assert_eq!(read(), "the player's");
        assert_eq!(at(&new).add(&chosen, false).unwrap_err(), "exists");

        // the file chosen is in the game's folder already (a site saves it there): taken in, and put back as it was
        fs::write(&copy, RULES).unwrap();
        at(&old).add(&copy, false).unwrap();
        assert!(!read().contains("New Ring"));
        at(&old).remove("mine").unwrap();
        assert_eq!(read(), RULES);

        // removed: the copy goes, the file chosen stays
        fs::remove_file(&copy).unwrap();
        at(&new).add(&chosen, false).unwrap();
        assert!(at(&new).remove("../mine").is_err());
        at(&new).remove("mine").unwrap();
        assert!(!copy.exists() && chosen.exists());

        for (file, text, why) in [
            ("page.html", "Show\n", "not-a-filter"),
            ("page.filter", "<html>", "not-a-filter"),
            ("pobt.filter", "# POBT-NeverSink {}\nShow\n", "pobts-own"),
        ] {
            let path = root.join(file);
            fs::write(&path, text).unwrap();
            assert_eq!(at(&new).add(&path, false).unwrap_err(), why);
        }
        let large = root.join("large.filter");
        fs::File::create(&large).unwrap().set_len(LIMIT + 1).unwrap();
        assert_eq!(at(&new).add(&large, false).unwrap_err(), "too-large");
        // drop sounds are asked for only when a rule plays one
        fs::write(&chosen, "Show\n\tBaseType == \"Divine Orb\"\n\tPlayAlertSound 6 210\n").unwrap();
        assert_eq!(at(&Vec::new).add(&chosen, true).unwrap_err(), "unexpected audio download");
        fs::remove_dir_all(root).unwrap();
    }
}
