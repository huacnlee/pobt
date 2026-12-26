//! Updates of the Path of Building of a game whose POB does not run: what POB's `UpdateCheck.lua` does (its manifest
//! against the one online, the files that differ downloaded into `Update/` with the operations files its update is
//! applied by), so both games' are updated at once, whichever one the editor holds. The running one updates itself
//! (service.lua `pobUpdate`): the two never download into one folder.

use std::{
    collections::BTreeMap,
    fs,
    io::Read,
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

use serde::Serialize;
use sha1::{Digest, Sha1};

use crate::settings::Game;

/// Files downloaded at once.
const AT_ONCE: usize = 8;
const TRIES: usize = 3;

/// Where a game's update stands, as the screens show it.
#[derive(Debug, Clone, Default, Serialize)]
pub struct Progress {
    /// "checking", "downloading", "latest", "updated", "ready" (it goes in at POBT's next start) or "failed".
    pub state: String,
    pub version: String,
    /// The version online.
    pub next: String,
    pub done: usize,
    pub total: usize,
    pub error: String,
}

static PROGRESS: Mutex<[Option<Progress>; 2]> = Mutex::new([None, None]);

fn slot(game: Game) -> usize {
    (game == Game::Poe2) as usize
}

fn set(game: Game, f: impl FnOnce(&mut Progress)) {
    f(PROGRESS.lock().unwrap()[slot(game)].get_or_insert_default());
}

/// Where the last update of `game` asked for stands.
pub fn progress(game: Game) -> Option<Progress> {
    PROGRESS.lock().unwrap()[slot(game)].clone()
}

fn agent() -> ureq::Agent {
    crate::proxy::agent(&crate::settings::github_url("https://raw.githubusercontent.com/")).max_idle_connections_per_host(AT_ONCE).build()
}

/// Updates the Path of Building of `game` in `dir`, in the background; `apply` puts the update downloaded in, and
/// answers whether it is in (false: it waits for the next start). False when one already runs.
pub fn start(game: Game, dir: std::path::PathBuf, apply: impl FnOnce(&Path) -> Result<bool, String> + Send + 'static) -> bool {
    {
        let mut all = PROGRESS.lock().unwrap();
        let p = &mut all[slot(game)];
        if p.as_ref().is_some_and(|p| p.state == "checking" || p.state == "downloading") {
            return false;
        }
        *p = Some(Progress { state: "checking".into(), ..Default::default() });
    }
    std::thread::spawn(move || {
        let agent = agent();
        let state = download(&dir, |url| get(&agent, url), |f| set(game, f)).and_then(|ready| {
            Ok(match ready {
                false => "latest",
                true if apply(&dir)? => "updated",
                true => "ready",
            })
        });
        set(game, |p| match state {
            Ok(s) => p.state = s.into(),
            Err(e) => {
                log::error!("updating Path of Building in {}: {e}", dir.display());
                p.state = "failed".into();
                p.error = e;
            }
        });
    });
    true
}

/// `url` of GitHub (or its mirror), over the connections kept by `agent`.
fn get(agent: &ureq::Agent, url: &str) -> Result<Vec<u8>, String> {
    let url = crate::settings::github_url(url);
    let r = agent.get(&url).timeout(std::time::Duration::from_secs(120)).call().map_err(|e| format!("{url}: {e}"))?;
    let mut data = Vec::new();
    r.into_reader().read_to_end(&mut data).map_err(|e| format!("{url}: {e}"))?;
    Ok(data)
}

struct Entry {
    part: String,
    platform: Option<String>,
    sha1: String,
}

pub struct Manifest {
    version: String,
    platform: Option<String>,
    branch: Option<String>,
    /// By part and platform.
    sources: BTreeMap<(String, Option<String>), String>,
    files: BTreeMap<String, Entry>,
}

impl Manifest {
    /// The game it is for, by the program among its files; none when it names neither.
    pub fn game(&self) -> Option<Game> {
        let is = |game: Game| self.files.keys().any(|n| below(n).is_some_and(|n| n == game.exe()));
        [Game::Poe1, Game::Poe2].into_iter().find(|g| is(*g))
    }

    /// Where its versions come from.
    pub fn address(&self) -> Option<&str> {
        self.sources.iter().find(|((part, _), _)| part == "default").map(|(_, url)| url.as_str())
    }
}

pub fn manifest(xml: &str) -> Option<Manifest> {
    let doc = roxmltree::Document::parse(xml).ok()?;
    let root = doc.root_element();
    if root.tag_name().name() != "PoBVersion" {
        return None;
    }
    let mut m = Manifest { version: String::new(), platform: None, branch: None, sources: BTreeMap::new(), files: BTreeMap::new() };
    for n in root.children().filter(|n| n.is_element()) {
        let attr = |name: &str| n.attribute(name).map(str::to_string);
        match n.tag_name().name() {
            "Version" => {
                m.version = attr("number")?;
                m.platform = attr("platform");
                m.branch = attr("branch");
            }
            "Source" => {
                m.sources.insert((attr("part")?, attr("platform")), attr("url")?);
            }
            "File" => {
                m.files.insert(attr("name")?, Entry { part: attr("part")?, platform: attr("platform"), sha1: attr("sha1")? });
            }
            _ => {}
        }
    }
    (!m.version.is_empty() && !m.files.is_empty()).then_some(m)
}

fn sha(data: &[u8]) -> String {
    Sha1::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

/// Whether `data` is the file of `want`, its lines ending either way (as POB checks them).
fn is_file(data: &[u8], want: &str) -> bool {
    if sha(data) == want {
        return true;
    }
    let mut crlf = Vec::with_capacity(data.len() + data.len() / 32);
    for &b in data {
        if b == b'\n' {
            crlf.push(b'\r');
        }
        crlf.push(b);
    }
    sha(&crlf) == want
}

/// A name of a manifest as a path below POB's folder: never one out of it.
fn below(name: &str) -> Option<String> {
    let name = name.replace("{space}", " ").replace('\\', "/");
    (!name.contains(':') && name.split('/').all(|p| !p.is_empty() && p != "." && p != "..")).then_some(name)
}

/// A name in an address: as curl escapes it, its folders kept.
fn escaped(name: &str) -> String {
    let mut out = String::new();
    for b in name.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' | b'/' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn attr(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Downloads what differs from the version online into `dir/Update`, and writes the operations files `install.rs`
/// applies it by, last; false when nothing differs.
fn download(dir: &Path, get: impl Fn(&str) -> Result<Vec<u8>, String> + Sync, set: impl Fn(&dyn Fn(&mut Progress)) + Sync) -> Result<bool, String> {
    let text = fs::read_to_string(dir.join("manifest.xml")).map_err(|e| format!("manifest.xml: {e}"))?;
    let local = manifest(&text).ok_or("manifest.xml: not Path of Building's")?;
    // a Path of Building run from its source has neither, and no updates
    let (Some(platform), Some(branch)) = (&local.platform, &local.branch) else {
        return Err("this Path of Building runs from its source: it has no updates".into());
    };
    set(&|p| p.version = local.version.clone());
    // one an update of the other game went into: bringing it up to date would be the other game's again
    if let Some(game) = local.game().filter(|g| !dir.join(g.exe()).is_file()) {
        return Err(format!("the files in {} are those of {}: install Path of Building again", dir.display(), game.exe()));
    }
    let default = local.address().ok_or("manifest.xml: no source")?;
    let text = get(&format!("{}manifest.xml", default.replace("{branch}", branch)))?;
    let mut online = manifest(&String::from_utf8_lossy(&text)).ok_or("the manifest online is not Path of Building's")?;
    online.files.retain(|_, f| f.platform.as_ref().is_none_or(|p| p == platform));
    set(&|p| p.next = online.version.clone());

    let mut wanted = Vec::new();
    for (name, f) in &online.files {
        let at = below(name).ok_or_else(|| format!("the manifest online names a file out of its folder: {name}"))?;
        let known = local.files.get(name).or_else(|| local.files.get(&at)).is_some_and(|l| l.sha1 == f.sha1);
        if !known || !fs::read(dir.join(&at)).is_ok_and(|data| is_file(&data, &f.sha1)) {
            wanted.push((name, f, at));
        }
    }
    let have: std::collections::HashSet<String> = online.files.keys().filter_map(|n| below(n)).collect();
    let gone: Vec<String> = local.files.keys().filter_map(|n| below(n)).filter(|n| !have.contains(n)).collect();
    if wanted.is_empty() && gone.is_empty() {
        return Ok(false);
    }

    let update = dir.join("Update");
    fs::create_dir_all(&update).map_err(|e| format!("{}: {e}", update.display()))?;
    // An older update waiting is replaced by this one: with its operations gone, this one cut short is not applied.
    for ops in ["opFile.txt", "opFileRuntime.txt"] {
        let _ = fs::remove_file(update.join(ops));
    }
    set(&|p| {
        p.state = "downloading".into();
        p.total = wanted.len();
    });
    let kept = |name: &str| update.join(name.replace(['/', '\\'], "{slash}"));
    let next = AtomicUsize::new(0);
    let failed: Mutex<Option<String>> = Mutex::new(None);
    let one = |name: &str, f: &Entry| -> Result<(), String> {
        let to = kept(name);
        // from an update cut short
        if fs::read(&to).is_ok_and(|data| is_file(&data, &f.sha1)) {
            return Ok(());
        }
        let source = |platform: Option<String>| online.sources.get(&(f.part.clone(), platform));
        let source = source(Some(platform.clone())).or_else(|| source(None)).ok_or_else(|| format!("no source of {}", f.part))?;
        let url = format!("{}{}", source.replace("{branch}", branch), escaped(name));
        let mut why = String::new();
        for _ in 0..TRIES {
            match get(&url) {
                Ok(data) if is_file(&data, &f.sha1) => return fs::write(&to, data).map_err(|e| format!("{}: {e}", to.display())),
                Ok(_) => why = format!("{name}: not the file of the manifest"),
                Err(e) => why = e,
            }
        }
        Err(why)
    };
    std::thread::scope(|s| {
        for _ in 0..AT_ONCE.min(wanted.len()) {
            s.spawn(|| {
                while failed.lock().unwrap().is_none() {
                    let Some((name, f, _)) = wanted.get(next.fetch_add(1, Ordering::Relaxed)) else { break };
                    match one(name, f) {
                        Ok(()) => set(&|p| p.done += 1),
                        Err(e) => *failed.lock().unwrap() = Some(e),
                    }
                }
            });
        }
    });
    if let Some(e) = failed.into_inner().unwrap() {
        return Err(e);
    }

    let on = |p: &Option<String>| p.as_ref().map(|p| format!(" platform=\"{}\"", attr(p))).unwrap_or_default();
    let mut xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<PoBVersion>\n\t<Version number=\"{}\" platform=\"{}\" branch=\"{}\"/>\n",
        attr(&online.version),
        attr(platform),
        attr(branch)
    );
    for ((part, platform), url) in &online.sources {
        xml.push_str(&format!("\t<Source part=\"{}\"{} url=\"{}\"/>\n", attr(part), on(platform), attr(url)));
    }
    for (name, f) in &online.files {
        xml.push_str(&format!("\t<File name=\"{}\" part=\"{}\"{} sha1=\"{}\"/>\n", attr(name), attr(&f.part), on(&f.platform), attr(&f.sha1)));
    }
    xml.push_str("</PoBVersion>\n");
    let write = |name: &str, text: String| fs::write(update.join(name), text).map_err(|e| format!("{name}: {e}"));
    write("manifest.xml", xml)?;

    // relative to POB's folder, which `install::apply_update` takes them from
    let moves = |runtime: bool| {
        let of = wanted.iter().filter(move |(_, f, _)| (f.part == "runtime") == runtime);
        of.map(|(name, _, at)| format!("move \"Update/{}\" \"{at}\"\n", name.replace(['/', '\\'], "{slash}"))).collect::<String>()
    };
    let runtime = moves(true);
    if !runtime.is_empty() {
        write("opFileRuntime.txt", runtime)?;
    }
    let mut ops = moves(false);
    for name in &gone {
        ops.push_str(&format!("delete \"{name}\"\n"));
    }
    ops.push_str("move \"Update/manifest.xml\" \"manifest.xml\"\n");
    write("opFile.txt", ops)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A version online with a file changed, one new, one gone and one of the runtime goes in whole; then none is left.
    #[test]
    fn updates_a_folder() {
        let dir = std::env::temp_dir().join(format!("pobt-test-pob-update-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("Data")).unwrap();
        crate::settings::update_copy(&dir);
        let file = |name: &str, part: &str, data: &str| format!("<File name=\"{name}\" part=\"{part}\" sha1=\"{}\"/>", sha(data.as_bytes()));
        let head = |v: &str| {
            format!("<PoBVersion><Version number=\"{v}\" platform=\"win32\" branch=\"master\"/><Source part=\"default\" url=\"x:/{{branch}}/\"/><Source part=\"program\" url=\"x:/src/\"/><Source part=\"runtime\" platform=\"win32\" url=\"x:/rt/\"/>")
        };
        for (name, data) in [("Data/a.lua", "old"), ("Data/same one.lua", "1\r\n2"), ("gone.lua", "gone"), ("x.dll", "old")] {
            fs::write(dir.join(name), data).unwrap();
        }
        let same = file("Data/same{space}one.lua", "program", "1\r\n2");
        let local = head("1") + &file("Data/a.lua", "program", "old") + &same + &file("gone.lua", "program", "gone") + &file("x.dll", "runtime", "old") + "</PoBVersion>";
        fs::write(dir.join("manifest.xml"), local).unwrap();
        let online = head("2") + &file("Data/a.lua", "program", "new") + &same + &file("Data/b{space}c.lua", "program", "b") + &file("x.dll", "runtime", "new") + "</PoBVersion>";
        let get = |url: &str| -> Result<Vec<u8>, String> {
            Ok(match url {
                "x:/master/manifest.xml" => online.clone().into_bytes(),
                "x:/src/Data/a.lua" | "x:/rt/x.dll" => b"new".to_vec(),
                "x:/src/Data/b%7Bspace%7Dc.lua" => b"b".to_vec(),
                _ => return Err(format!("404 {url}")),
            })
        };
        let seen = Mutex::new(Progress::default());
        let set = |f: &dyn Fn(&mut Progress)| f(&mut seen.lock().unwrap());
        assert_eq!(download(&dir, get, set), Ok(true));
        let p = seen.lock().unwrap().clone();
        assert_eq!((p.done, p.next.as_str()), (3, "2"));
        // nothing in place before it is applied
        assert_eq!(fs::read(dir.join("Data/a.lua")).unwrap(), b"old");
        crate::install::apply_update(&dir, false).unwrap();
        for (name, data) in [("Data/a.lua", "new"), ("Data/b c.lua", "b"), ("x.dll", "new")] {
            assert_eq!(fs::read(dir.join(name)).unwrap(), data.as_bytes(), "{name}");
        }
        assert!(!dir.join("gone.lua").exists());
        assert_eq!(download(&dir, get, set), Ok(false));
        assert_eq!(seen.lock().unwrap().version, "2");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stays_in_its_folder() {
        assert_eq!(below("Data/a{space}b.lua").as_deref(), Some("Data/a b.lua"));
        for bad in ["../x", "a/../../x", "/x", "C:/x", "a\\..\\x"] {
            assert_eq!(below(bad), None, "{bad}");
        }
    }

    /// The update of the Path of Building in `POB_UPDATE_DIR` (a copy), from the net, applied.
    #[test]
    #[ignore = "downloads Path of Building's update"]
    fn live_update() {
        let Some(dir) = std::env::var_os("POB_UPDATE_DIR").map(std::path::PathBuf::from) else { return };
        let (t, agent) = (std::time::Instant::now(), agent());
        let seen = Mutex::new(Progress::default());
        let ready = download(&dir, |u| get(&agent, u), |f| f(&mut seen.lock().unwrap()));
        eprintln!("{ready:?} {:?} in {:?}", seen.lock().unwrap(), t.elapsed());
        assert!(ready.is_ok());
        crate::install::apply_update(&dir, false).unwrap();
        assert_eq!(download(&dir, |u| get(&agent, u), |f| f(&mut seen.lock().unwrap())), Ok(false));
    }
}
