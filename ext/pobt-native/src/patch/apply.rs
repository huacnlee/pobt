//! Applying the price patch to an installed game, restoring it, and what is installed where.
//!
//! The index the patch started from is kept in POBT's folder (`%APPDATA%\pobt\price-patch\<game>\`), with what was
//! written (`state.json`). Patching again starts from that index, not from the patched one; once the game's own index
//! has changed (an update of the game, a repair), it is the new one that is kept. POBT's tables go in bundle
//! `PobtPrice.A` or `PobtPrice.B`, the one the installed patch does not use, so the game's files never point at a
//! bundle being written.

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::dat::Table;
use super::index::Index;
use super::mods;
use super::names::{english_key, labeled, local_key, strip};
use super::{Files, Store, BUNDLE};

/// BaseItemTypes' name column, and Words' English and shown text (the same in both games).
const BASE_NAME: usize = 32;
const WORD_ENGLISH: usize = 4;
const WORD_TEXT: usize = 48;
/// Words' list of unique items' names.
const UNIQUES: u32 = 6;

/// The game's languages: the client's language setting, and the folder of its tables.
pub const LANGUAGES: [(&str, &str); 11] = [
    ("en", ""),
    ("fr", "french"),
    ("de", "german"),
    ("pt", "portuguese"),
    ("ru", "russian"),
    ("es", "spanish"),
    ("th", "thai"),
    ("ko", "korean"),
    ("ja", "japanese"),
    ("zh-TW", "traditional chinese"),
    ("zh-CN", "simplified chinese"),
];

/// A price to write: the item's English name or its name in the game's language (or both), and the label.
#[derive(Debug, Clone, Deserialize)]
pub struct Priced {
    #[serde(default)]
    pub en: Option<String>,
    #[serde(default)]
    pub local: Option<String>,
    pub label: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub root: String,
    /// The client's language (`LANGUAGES`' first column).
    pub language: String,
    #[serde(default)]
    pub items: Vec<Priced>,
    #[serde(default)]
    pub uniques: Vec<Priced>,
    /// Matches the prices and writes nothing.
    #[serde(default)]
    pub dry: bool,
    /// Where the prices came from and when they were taken (ISO), kept with the patch for the page to show.
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub prices_at: String,
    /// The mod patch to write with the prices (`mods.rs`); none: the game's texts as they are.
    #[serde(default)]
    pub mods: Option<mods::Config>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    /// SHA-256 of the index the patch started from (kept as `clean.bin`) and of the one written.
    pub clean: String,
    pub patched: String,
    pub bundle: String,
    pub language: String,
    /// Seconds since the epoch.
    pub at: u64,
    pub items: usize,
    pub uniques: usize,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub prices_at: String,
    /// How many mods' texts the mod patch changed (0: none written).
    #[serde(default)]
    pub mods: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub items: usize,
    pub uniques: usize,
    pub mods: usize,
    /// The names of the prices that matched no item.
    pub unmatched: Vec<String>,
    pub at: u64,
}

/// What `inspect` says of a game's folder.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Install {
    pub root: String,
    pub game: &'static str,
    pub tencent: bool,
    pub ggpk: bool,
    /// The languages it has tables for.
    pub languages: Vec<String>,
    /// The client's language, as its settings say (Tencent's: Simplified Chinese).
    pub language: Option<String>,
    /// The patch installed now; None when there is none (or the game's index has changed since).
    pub patch: Option<State>,
    /// Whether POBT patched this game and the game's index has changed since: an update or a repair of the game put
    /// its names back, and it must be patched again.
    pub undone: bool,
}

fn sha(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Where the index a game's patch started from is kept.
fn keep_dir(root: &Path) -> io::Result<PathBuf> {
    let key = sha(root.to_string_lossy().to_lowercase().as_bytes());
    let base = match std::env::var_os("POBT_PRICE_PATCH_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => dirs::config_dir().ok_or_else(|| io::Error::other("no config folder"))?.join("pobt").join("price-patch"),
    };
    Ok(base.join(&key[..16]))
}

fn read_state(root: &Path) -> Option<State> {
    let text = std::fs::read_to_string(keep_dir(root).ok()?.join("state.json")).ok()?;
    serde_json::from_str(&text).ok()
}

fn tables_dir(game: &str) -> &'static str {
    if game == "poe2" { "data/balance/" } else { "data/" }
}

fn table_path(game: &str, folder: &str, table: &str) -> String {
    let lang = if folder.is_empty() { String::new() } else { format!("{folder}/") };
    format!("{}{lang}{table}.datc64", tables_dir(game))
}

pub fn folder_of(language: &str) -> Option<&'static str> {
    LANGUAGES.iter().find(|(code, _)| code.eq_ignore_ascii_case(language)).map(|(_, f)| *f)
}

/// Whether the client in `root` is Tencent's: WeGame's and Tencent's files beside it.
pub fn is_tencent(root: &Path) -> bool {
    ["TCLS", "WeGameLauncher", "AntiCheatExpert", "QQOpenSDK.dll", "wegame.ini", "rail_api64.dll"]
        .iter()
        .filter(|f| root.join(f).exists())
        .count()
        >= 1
}

/// The client's language as its settings in Documents say (`[LANGUAGE] language=fr`); English when they say none.
fn configured_language(game: &str) -> Option<String> {
    let docs = dirs::document_dir()?.join("My Games");
    let file = if game == "poe2" { docs.join("Path of Exile 2").join("poe2_production_Config.ini") } else { docs.join("Path of Exile").join("production_Config.ini") };
    let text = std::fs::read_to_string(file).ok()?;
    let mut in_section = false;
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('[') {
            in_section = line.eq_ignore_ascii_case("[LANGUAGE]");
        } else if in_section {
            if let Some(v) = line.strip_prefix("language=") {
                return Some(v.trim().to_string());
            }
        }
    }
    Some("en".into())
}

/// Whether a game may be running from `root`: a client of Path of Exile is there, and one runs (from where cannot be
/// told: Tencent's is protected). Patching under a running game is refused.
pub fn game_running(root: &Path) -> bool {
    let has_client = std::fs::read_dir(root).map(|d| d.flatten().any(|e| {
        let n = e.file_name().to_string_lossy().to_ascii_lowercase();
        n.starts_with("pathofexile") && n.ends_with(".exe")
    }));
    if !has_client.unwrap_or(false) {
        return false;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("tasklist").args(["/FO", "CSV", "/NH"]).creation_flags(0x0800_0000).output();
        if let Ok(out) = out {
            return String::from_utf8_lossy(&out.stdout).lines().any(|l| l.trim_start_matches('"').to_ascii_lowercase().starts_with("pathofexile"));
        }
    }
    false
}

/// What is in the game's folder `root`.
pub fn inspect(root: &Path) -> io::Result<Install> {
    let mut store = Store::open(root, false)?;
    let current = store.read("_.index.bin")?;
    let index = Index::parse(&current)?;
    let game = if index.find("data/balance/baseitemtypes.datc64").is_some() { "poe2" } else { "poe1" };
    let languages = LANGUAGES
        .iter()
        .filter(|(_, folder)| index.find(&table_path(game, folder, "baseitemtypes")).is_some())
        .map(|(code, _)| code.to_string())
        .collect();
    let tencent = is_tencent(root);
    let language = if tencent { Some("zh-CN".to_string()) } else { configured_language(game) };
    let state = read_state(root);
    let now = sha(&current);
    let undone = state.as_ref().is_some_and(|s| s.patched != now);
    let patch = state.filter(|s| s.patched == now);
    Ok(Install { root: root.to_string_lossy().into_owned(), game, tencent, ggpk: store.is_ggpk(), languages, language, patch, undone })
}

/// Rows of a table by a key of each row's name.
fn rows_by(names: &[String], key: impl Fn(&str) -> String) -> HashMap<String, Vec<usize>> {
    let mut map: HashMap<String, Vec<usize>> = HashMap::new();
    for (row, name) in names.iter().enumerate() {
        let k = key(name);
        if !k.is_empty() {
            map.entry(k).or_default().push(row);
        }
    }
    map
}

/// The rows a price is for: by its name in the game's language first (narrowed by its English name when that name
/// is several items'), else by its English name. None when it is no item's, or several and it cannot tell which.
fn rows_for(p: &Priced, english: &[String], by_local: &HashMap<String, Vec<usize>>, by_english: &HashMap<String, Vec<usize>>) -> Option<Vec<usize>> {
    if let Some(rows) = p.local.as_deref().and_then(|l| by_local.get(&local_key(l))) {
        let kinds = |rows: &[usize]| rows.iter().map(|r| english_key(&english[*r])).collect::<std::collections::HashSet<_>>().len();
        if kinds(rows) <= 1 {
            return Some(rows.clone());
        }
        let en = english_key(p.en.as_deref()?);
        let narrowed: Vec<usize> = rows.iter().copied().filter(|r| english_key(&english[*r]) == en).collect();
        return (!narrowed.is_empty()).then_some(narrowed);
    }
    p.en.as_deref().and_then(|e| by_english.get(&english_key(e))).cloned()
}

/// Labels a table's names in column `col` (`names`: as shipped), the others as shipped: how many rows were labeled.
fn label_rows(table: &mut Table, col: usize, names: &[String], labels: &HashMap<usize, String>, current: &[Option<String>]) -> usize {
    for (row, name) in names.iter().enumerate() {
        let want = match labels.get(&row) {
            Some(label) => labeled(name, label),
            None => name.clone(),
        };
        if current[row].as_deref() != Some(want.as_str()) {
            table.set_string(row, col, &want);
        }
    }
    labels.len()
}

/// The steps of a patch, for the page's progress bar: reading the index, the tables, matching the prices, the mods'
/// texts, writing the bundle, the index, and reading them back.
pub const STEPS: [&str; 7] = ["index", "tables", "match", "mods", "bundle", "write", "verify"];

/// The step the patch running is at (`STEPS`), and when it started; None when none runs.
static STEP: std::sync::Mutex<Option<usize>> = std::sync::Mutex::new(None);

fn step(name: &str) {
    *STEP.lock().unwrap() = STEPS.iter().position(|s| *s == name);
}

/// The patch running: JSON `{ step, done, total }` (`done` steps finished of `total`), or "" when none runs.
pub fn progress() -> String {
    match *STEP.lock().unwrap() {
        Some(i) => serde_json::json!({ "step": STEPS[i], "done": i, "total": STEPS.len() }).to_string(),
        None => String::new(),
    }
}

/// Patches the game in `req.root` with `req`'s prices, saying how far it is (`progress`).
pub fn apply(req: &Request) -> io::Result<Outcome> {
    let result = apply_steps(req);
    *STEP.lock().unwrap() = None;
    result
}

fn apply_steps(req: &Request) -> io::Result<Outcome> {
    step("index");
    let root = Path::new(&req.root);
    if !req.dry && game_running(root) {
        return Err(io::Error::other("game-running"));
    }
    let folder = folder_of(&req.language).ok_or_else(|| io::Error::other(format!("unknown language {}", req.language)))?;
    let keep = keep_dir(root)?;
    let mut store = Store::open(root, !req.dry)?;
    let current = store.read("_.index.bin")?;
    let state = read_state(root);
    // The index to start from: the one kept, while the game's is still POBT's patched one; else the game's own.
    let clean = match &state {
        Some(s) if s.patched == sha(&current) => std::fs::read(keep.join("clean.bin")).ok().filter(|c| sha(c) == s.clean),
        _ => None,
    };
    let (clean, bundle) = match clean {
        Some(c) => {
            let next = if state.as_ref().map(|s| s.bundle.as_str()) == Some(&format!("{BUNDLE}.A")) { "B" } else { "A" };
            (c, format!("{BUNDLE}.{next}"))
        }
        None if state.as_ref().is_some_and(|s| s.patched == sha(&current)) => {
            return Err(io::Error::other("the index kept before patching is missing: repair the game, then patch again"));
        }
        None => {
            if !req.dry {
                std::fs::create_dir_all(&keep)?;
                std::fs::write(keep.join("clean.bin"), &current)?;
            }
            (current.clone(), format!("{BUNDLE}.A"))
        }
    };
    let index = Index::parse(&clean)?;
    step("tables");
    let game = if index.find("data/balance/baseitemtypes.datc64").is_some() { "poe2" } else { "poe1" };
    let mut files = Files::new(&mut store, index);

    let mut unmatched = Vec::new();
    let name_of = |p: &Priced| p.local.clone().or_else(|| p.en.clone()).unwrap_or_default();

    step("match");
    // Base items: BaseItemTypes, whose rows are the same items in every language.
    let base_path = table_path(game, folder, "baseitemtypes");
    let mut base = Table::parse(files.read(&base_path)?)?;
    let english_base = if folder.is_empty() { None } else { Some(Table::parse(files.read(&table_path(game, "", "baseitemtypes"))?)?) };
    let english_base = english_base.as_ref().unwrap_or(&base);
    if english_base.rows != base.rows {
        return Err(io::Error::other("the game's tables differ in rows"));
    }
    let shown: Vec<Option<String>> = (0..base.rows).map(|r| base.string(r, BASE_NAME)).collect();
    let names: Vec<String> = shown.iter().map(|n| strip(n.as_deref().unwrap_or(""))).collect();
    let english: Vec<String> = (0..base.rows).map(|r| strip(&english_base.string(r, BASE_NAME).unwrap_or_default())).collect();
    let by_local = rows_by(&names, local_key);
    let by_english = rows_by(&english, english_key);
    let mut labels = HashMap::new();
    for p in &req.items {
        match rows_for(p, &english, &by_local, &by_english) {
            Some(rows) => rows.into_iter().for_each(|r| {
                labels.insert(r, p.label.clone());
            }),
            None => unmatched.push(name_of(p)),
        }
    }
    let items = label_rows(&mut base, BASE_NAME, &names, &labels, &shown);

    // Uniques: Words' list of them, which holds the English name beside the shown one.
    let words_path = table_path(game, folder, "words");
    let mut words = Table::parse(files.read(&words_path)?)?;
    let unique_rows: Vec<usize> = (0..words.rows).filter(|r| words.u32(*r, 0) == Some(UNIQUES)).collect();
    let shown_w: Vec<Option<String>> = (0..words.rows).map(|r| words.string(r, WORD_TEXT)).collect();
    let names_w: Vec<String> = shown_w.iter().map(|n| strip(n.as_deref().unwrap_or(""))).collect();
    let english_w: Vec<String> = (0..words.rows).map(|r| words.string(r, WORD_ENGLISH).unwrap_or_default()).collect();
    let only = |names: &[String]| -> Vec<String> { (0..names.len()).map(|r| if unique_rows.contains(&r) { names[r].clone() } else { String::new() }).collect() };
    let by_local_w = rows_by(&only(&names_w), local_key);
    let by_english_w = rows_by(&only(&english_w), english_key);
    let mut labels_w = HashMap::new();
    for p in &req.uniques {
        match rows_for(p, &english_w, &by_local_w, &by_english_w) {
            Some(rows) => rows.into_iter().for_each(|r| {
                labels_w.insert(r, p.label.clone());
            }),
            None => unmatched.push(name_of(p)),
        }
    }
    let uniques = label_rows(&mut words, WORD_TEXT, &names_w, &labels_w, &shown_w);

    // The mods' texts, from the descriptions as shipped.
    step("mods");
    let (described, mods) = match &req.mods {
        Some(config) => mods::patch(&mut files, game, config)?,
        None => (Vec::new(), 0),
    };

    if req.dry {
        return Ok(Outcome { items, uniques, mods, unmatched, at: 0 });
    }

    // The bundle, then the index pointing at it.
    step("bundle");
    let mut tables = vec![(base_path.clone(), base.bytes.clone()), (words_path.clone(), words.bytes.clone())];
    tables.extend(described);
    let mut index = files.index.clone();
    let bundle_bytes = index.replace(&bundle, &tables)?;
    let patched = index.to_bytes();
    store.write(&Index::bundle_file(&bundle), &bundle_bytes)?;
    step("write");
    store.write("_.index.bin", &patched)?;

    // Read back as the game will.
    step("verify");
    let written = store.read("_.index.bin")?;
    let mut check = Files::new(&mut store, Index::parse(&written)?);
    for (path, bytes) in &tables {
        if &check.read(path)? != bytes {
            return Err(io::Error::other(format!("{path} reads back differently")));
        }
    }
    let at = now();
    let state = State {
        clean: sha(&clean),
        patched: sha(&written),
        bundle,
        language: req.language.clone(),
        at,
        items,
        uniques,
        source: req.source.clone(),
        prices_at: req.prices_at.clone(),
        mods,
    };
    std::fs::write(keep.join("state.json"), serde_json::to_string_pretty(&state)?)?;
    Ok(Outcome { items, uniques, mods, unmatched, at })
}

/// What the mod patch's page lists of the game in `root`: its game and its descriptions in the client's `language`,
/// read through the index as the game shipped it (the one kept while POBT's patch is installed).
#[derive(Debug, Serialize)]
pub struct ModList {
    pub game: &'static str,
    pub units: Vec<mods::Unit>,
}

pub fn list_mods(root: &Path, language: &str) -> io::Result<ModList> {
    let mut store = Store::open(root, false)?;
    let current = store.read("_.index.bin")?;
    let kept = read_state(root)
        .filter(|s| s.patched == sha(&current))
        .and_then(|s| std::fs::read(keep_dir(root).ok()?.join("clean.bin")).ok().filter(|c| sha(c) == s.clean));
    let index = Index::parse(kept.as_deref().unwrap_or(&current))?;
    let game = if index.find("data/balance/baseitemtypes.datc64").is_some() { "poe2" } else { "poe1" };
    let mut files = Files::new(&mut store, index);
    Ok(ModList { game, units: mods::list(&mut files, game, language)? })
}

/// Puts back the index the patch started from; whether there was a patch to undo.
pub fn restore(root: &Path) -> io::Result<bool> {
    if game_running(root) {
        return Err(io::Error::other("game-running"));
    }
    let Some(state) = read_state(root) else { return Ok(false) };
    let keep = keep_dir(root)?;
    let mut store = Store::open(root, true)?;
    if sha(&store.read("_.index.bin")?) != state.patched {
        // The game's index is no longer POBT's: an update or a repair put the game's own back.
        std::fs::remove_file(keep.join("state.json")).ok();
        return Ok(false);
    }
    let clean = std::fs::read(keep.join("clean.bin"))?;
    if sha(&clean) != state.clean {
        return Err(io::Error::other("the index kept before patching has changed"));
    }
    store.write("_.index.bin", &clean)?;
    if let Store::Dir(dir) = &store {
        for b in ["A", "B"] {
            std::fs::remove_file(dir.join(Index::bundle_file(&format!("{BUNDLE}.{b}")))).ok();
        }
    }
    std::fs::remove_file(keep.join("state.json")).ok();
    Ok(true)
}

/// When the client in `root` last changed: the size and time of the file its index is in (`base_names`' answer holds
/// until then).
pub fn stamp(root: &Path) -> Option<String> {
    let meta = index_meta(root)?;
    let time = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
    Some(format!("{}-{}", meta.len(), time.as_nanos()))
}

/// The time of `stamp`'s.
pub fn changed(root: &Path) -> Option<std::time::SystemTime> {
    index_meta(root)?.modified().ok()
}

fn index_meta(root: &Path) -> Option<std::fs::Metadata> {
    let ggpk = root.join("Content.ggpk");
    let file = if ggpk.is_file() { ggpk } else { root.join("Bundles2").join("_.index.bin") };
    std::fs::metadata(file).ok()
}

/// The game of the client in `root` and the English name of every base item it has, as shipped.
pub fn base_names(root: &Path) -> io::Result<(&'static str, Vec<String>)> {
    let mut store = Store::open(root, false)?;
    let index = Index::parse(&store.read("_.index.bin")?)?;
    let game = if index.find("data/balance/baseitemtypes.datc64").is_some() { "poe2" } else { "poe1" };
    let mut files = Files::new(&mut store, index);
    let table = Table::parse(files.read(&table_path(game, "", "baseitemtypes"))?)?;
    let mut names: Vec<String> = (0..table.rows).filter_map(|r| table.string(r, BASE_NAME)).map(|n| strip(&n)).filter(|n| !n.is_empty()).collect();
    names.sort();
    names.dedup();
    Ok((game, names))
}

/// Folders where a game is often installed, of those that hold one.
pub fn find_installs() -> Vec<String> {
    let mut found = Vec::new();
    let mut check = |p: PathBuf| {
        if (p.join("Content.ggpk").is_file() || p.join("Bundles2").join("_.index.bin").is_file()) && !found.contains(&p.to_string_lossy().into_owned()) {
            found.push(p.to_string_lossy().into_owned());
        }
    };
    #[cfg(windows)]
    for key in ["Path of Exile", "Path of Exile 2"] {
        if let Some(p) = registry_string(&format!("Software\\GrindingGearGames\\{key}"), "InstallLocation") {
            check(PathBuf::from(p));
        }
    }
    for drive in ["C", "D", "E", "F", "G"] {
        let d = PathBuf::from(format!("{drive}:\\"));
        if !d.exists() {
            continue;
        }
        for steam in ["Program Files (x86)\\Steam\\steamapps\\common", "SteamLibrary\\steamapps\\common", "Steam\\steamapps\\common"] {
            for game in ["Path of Exile", "Path of Exile 2"] {
                check(d.join(steam).join(game));
            }
        }
        for ggg in ["Program Files (x86)\\Grinding Gear Games", "Program Files\\Grinding Gear Games", "Games"] {
            for game in ["Path of Exile", "Path of Exile 2", "pathofexile", "pathofexile2"] {
                check(d.join(ggg).join(game));
            }
        }
        for tencent in ["Games\\腾讯游戏\\流放之路", "腾讯游戏\\流放之路", "Program Files (x86)\\腾讯游戏\\流放之路"] {
            check(d.join(tencent));
        }
        for wegame in ["WeGameApps\\rail_apps", "WeGameApps\\WeGameApps\\rail_apps", "WeGame\\rail_apps"] {
            if let Ok(entries) = std::fs::read_dir(d.join(wegame)) {
                for e in entries.flatten() {
                    if e.file_name().to_string_lossy().contains("流放之路") {
                        check(e.path());
                    }
                }
            }
        }
    }
    found
}

/// A string of the current user's registry.
#[cfg(windows)]
fn registry_string(key: &str, name: &str) -> Option<String> {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW};
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (key, name) = (wide(key), wide(name));
    let mut buf = vec![0u16; 1024];
    let mut size = (buf.len() * 2) as u32;
    // SAFETY: the strings are NUL-terminated; `buf` holds the bytes `size` says.
    let err = unsafe { RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size) };
    if err != 0 {
        return None;
    }
    buf.truncate((size as usize / 2).saturating_sub(1));
    Some(String::from_utf16_lossy(&buf))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::patch::bundle;
    use crate::patch::index::path_hash;

    enum Cell {
        Int(u32),
        Text(&'static str),
        /// A key to no row.
        Null,
        /// An array of keys to rows, and of numbers.
        Keys(Vec<u64>),
        Ints(Vec<i32>),
    }

    /// A table of rows of `size` bytes, each the cells given at their byte.
    fn table(size: usize, rows: &[Vec<(usize, Cell)>]) -> Vec<u8> {
        let mut out = (rows.len() as u32).to_le_bytes().to_vec();
        let mut data = vec![0xBB; 8];
        for row in rows {
            let mut r = vec![0u8; size];
            for (col, cell) in row {
                match cell {
                    Cell::Int(v) => r[*col..*col + 4].copy_from_slice(&v.to_le_bytes()),
                    Cell::Null => r[*col..*col + 8].copy_from_slice(&[0xFE; 8]),
                    Cell::Keys(keys) => {
                        r[*col..*col + 8].copy_from_slice(&(keys.len() as u64).to_le_bytes());
                        r[*col + 8..*col + 16].copy_from_slice(&(data.len() as u64).to_le_bytes());
                        data.extend(keys.iter().flat_map(|k| [k.to_le_bytes(), 0u64.to_le_bytes()].concat()));
                    }
                    Cell::Ints(ints) => {
                        r[*col..*col + 8].copy_from_slice(&(ints.len() as u64).to_le_bytes());
                        r[*col + 8..*col + 16].copy_from_slice(&(data.len() as u64).to_le_bytes());
                        data.extend(ints.iter().flat_map(|v| v.to_le_bytes()));
                    }
                    Cell::Text(t) => {
                        r[*col..*col + 8].copy_from_slice(&(data.len() as u64).to_le_bytes());
                        data.extend(t.encode_utf16().flat_map(|u| u.to_le_bytes()));
                        data.extend([0; 4]);
                    }
                }
            }
            out.extend(r);
        }
        out.extend(data);
        out
    }

    fn base(names: [&'static str; 3]) -> Vec<u8> {
        let ids = ["Metadata/Items/Currency/CurrencyRerollRare", "Metadata/Items/Currency/CurrencyModValues", "Metadata/Items/Currency/CurrencyWeaponQuality"];
        table(40, &ids.iter().zip(names).map(|(id, n)| vec![(0, Cell::Text(id)), (BASE_NAME, Cell::Text(n))]).collect::<Vec<_>>())
    }

    /// Path of Exile's stats of the test's mods: equipment's life, a map's reflect, an altar's downside.
    const STATS: [&str; 3] = ["base_maximum_life", "map_monsters_reflect_%_elemental_damage", "base_cold_damage_resistance_%"];

    /// Path of Exile's tags of the bases the test's mods spawn on.
    const TAGS: [&str; 2] = ["default", "body_armour"];

    /// Mods: three tiers of a life prefix (the best on body armours alone), an essence's that spawns nowhere, an abyss
    /// jewel's life prefix (domain 13), a map's suffix, an altar's mod (domain 29) of a stat a gear suffix has too; the
    /// columns `mods.rs` reads.
    fn mods_table() -> Vec<u8> {
        let row = |id: &'static str, stat: u32, domain: u32, generation: u32, min: u32, max: u32, spawn: &[(u64, i32)]| {
            vec![
                (0, Cell::Text(id)),
                (158, Cell::Keys(spawn.iter().map(|s| s.0).collect())),
                (174, Cell::Ints(spawn.iter().map(|s| s.1).collect())),
                (30, Cell::Int(stat)),
                (46, Cell::Null),
                (62, Cell::Null),
                (78, Cell::Null),
                (94, Cell::Int(domain)),
                (106, Cell::Int(generation)),
                (126, Cell::Int(min)),
                (130, Cell::Int(max)),
            ]
        };
        let anywhere: &[(u64, i32)] = &[(0, 1000)];
        table(692, &[
            row("IncreasedLife1", 0, 1, 1, 10, 19, anywhere),
            row("IncreasedLife3", 0, 1, 1, 30, 39, &[(1, 1000), (0, 0)]),
            row("IncreasedLife2", 0, 1, 1, 20, 29, anywhere),
            row("IncreasedLifeEssence1", 0, 1, 1, 12, 22, &[(0, 0)]),
            row("AbyssJewelLife1", 0, 13, 1, 15, 24, anywhere),
            row("MapReflect1", 1, 5, 2, 10, 15, anywhere),
            row("AltarDownside", 2, 29, 3, 20, 20, &[]),
            row("ColdResist1", 2, 1, 2, 10, 20, anywhere),
        ])
    }

    /// The test's description files: the common one, the altars' and the maps' (which includes the common one).
    const DESCRIPTIONS: [(&str, &str); 3] = [
        (
            "metadata/statdescriptions/stat_descriptions.csd",
            "description\r\n\t1 base_maximum_life\r\n\t2\r\n\t\t1|# \"{0:+d} to maximum Life\"\r\n\t\t#|-1 \"{0} to maximum Life\" negate 1\r\n\tlang \"Simplified Chinese\"\r\n\t1\r\n\t\t# \"{0:+d} 生命上限\"\r\n\r\ndescription\r\n\t1 map_monsters_reflect_%_elemental_damage\r\n\t1\r\n\t\t# \"Monsters reflect {0}% of Elemental Damage\"\r\n\tlang \"Simplified Chinese\"\r\n\t1\r\n\t\t# \"怪物会反射 {0}% 元素伤害\"\r\n\r\ndescription\r\n\t1 base_cold_damage_resistance_%\r\n\t1\r\n\t\t# \"{0:+d}% to Cold Resistance\"\r\n\r\ndescription\r\n\t1 gem_only_stat\r\n\t1\r\n\t\t# \"Not a mod's\"\r\n",
        ),
        (
            "metadata/statdescriptions/primordial_altar_stat_descriptions.csd",
            "description\r\n\t1 map_boss_additional_divine_orb_to_drop\r\n\t1\r\n\t\t1|# \"Final Boss drops {0} additional Divine Orb\"\r\n\tlang \"Simplified Chinese\"\r\n\t1\r\n\t\t1|# \"最终首领掉落 {0} 个额外的神圣石\"\r\n",
        ),
        (
            "metadata/statdescriptions/map_stat_descriptions.csd",
            "include \"Metadata/StatDescriptions/stat_descriptions.csd\"\r\n\r\ndescription\r\n\t1 map_player_no_regeneration\r\n\t1\r\n\t\t# \"Players have no Life or Mana Regeneration\"\r\n",
        ),
    ];

    /// A Path of Exile 1 installed in `root`: English and Simplified Chinese base items, Chinese words, and the mods
    /// and descriptions the mod patch reads.
    fn game(root: &Path) -> Vec<u8> {
        let mut tables = vec![
            ("data/stats.datc64", table(16, &STATS.iter().map(|s| vec![(0, Cell::Text(s))]).collect::<Vec<_>>())),
            ("data/mods.datc64", mods_table()),
            ("data/tags.datc64", table(8, &TAGS.iter().map(|s| vec![(0, Cell::Text(s))]).collect::<Vec<_>>())),
        ];
        tables.extend(DESCRIPTIONS.iter().map(|(path, text)| (*path, crate::patch::desc::encode(text, true))));
        tables.extend([
            ("data/baseitemtypes.datc64", base(["Chaos Orb", "Divine Orb", "Blacksmith's Whetstone"])),
            ("data/simplified chinese/baseitemtypes.datc64", base(["混沌石", "神圣石", "磨刀石=2C"])),
            (
                "data/simplified chinese/words.datc64",
                table(64, &[
                    vec![(0, Cell::Int(1)), (WORD_ENGLISH, Cell::Text("Headhunter")), (WORD_TEXT, Cell::Text("猎首"))],
                    vec![(0, Cell::Int(UNIQUES)), (WORD_ENGLISH, Cell::Text("Headhunter")), (WORD_TEXT, Cell::Text("猎首"))],
                ]),
            ),
        ]);
        let mut data = Vec::new();
        let mut raw = Vec::new();
        raw.extend(1u32.to_le_bytes());
        raw.extend(12u32.to_le_bytes());
        raw.extend(b"Folders/data");
        let total: usize = tables.iter().map(|t| t.1.len()).sum();
        raw.extend((total as u32).to_le_bytes());
        raw.extend((tables.len() as u32).to_le_bytes());
        for (path, bytes) in &tables {
            raw.extend(path_hash(path).to_le_bytes());
            raw.extend(0u32.to_le_bytes());
            raw.extend((data.len() as u32).to_le_bytes());
            raw.extend((bytes.len() as u32).to_le_bytes());
            data.extend(bytes);
        }
        raw.extend(0u32.to_le_bytes());
        let dir = root.join("Bundles2");
        std::fs::create_dir_all(dir.join("Folders")).unwrap();
        std::fs::write(dir.join("Folders").join("data.bundle.bin"), bundle::encode(&data)).unwrap();
        let index = bundle::encode(&raw);
        std::fs::write(dir.join("_.index.bin"), &index).unwrap();
        index
    }

    fn names(root: &Path) -> (Vec<String>, Vec<String>) {
        let mut store = Store::open(root, false).unwrap();
        let index = Index::parse(&store.read("_.index.bin").unwrap()).unwrap();
        let mut files = Files::new(&mut store, index);
        let b = Table::parse(files.read("data/simplified chinese/baseitemtypes.datc64").unwrap()).unwrap();
        let w = Table::parse(files.read("data/simplified chinese/words.datc64").unwrap()).unwrap();
        ((0..3).map(|r| b.string(r, BASE_NAME).unwrap()).collect(), (0..2).map(|r| w.string(r, WORD_TEXT).unwrap()).collect())
    }

    #[test]
    fn patches_again_and_restores() {
        let tmp = std::env::temp_dir().join(format!("pobt-patch-{}", std::process::id()));
        let root = tmp.join("game");
        // SAFETY: the only test reading it.
        unsafe { std::env::set_var("POBT_PRICE_PATCH_DIR", tmp.join("keep")) };
        let shipped = game(&root);
        let install = inspect(&root).unwrap();
        assert_eq!((install.game, install.languages.clone(), install.patch.is_none()), ("poe1", vec!["en".to_string(), "zh-CN".to_string()], true));

        let priced = |divine: &str| Request {
            root: root.to_string_lossy().into_owned(),
            language: "zh-CN".into(),
            items: vec![
                Priced { en: None, local: Some("混沌石".into()), label: "1C".into() },
                Priced { en: Some("Divine Orb".into()), local: None, label: divine.into() },
                Priced { en: None, local: Some("不存在".into()), label: "1C".into() },
            ],
            uniques: vec![Priced { en: Some("Headhunter".into()), local: None, label: "3D".into() }],
            dry: false,
            source: "ninja".into(),
            prices_at: "2026-12-03T00:00:00Z".into(),
            mods: None,
        };
        let dry = apply(&Request { dry: true, ..priced("447C") }).unwrap();
        assert_eq!((dry.items, dry.uniques), (2, 1));
        assert_eq!(std::fs::read(root.join("Bundles2/_.index.bin")).unwrap(), shipped);

        let done = apply(&priced("447C")).unwrap();
        assert_eq!((done.items, done.uniques, done.unmatched.clone()), (2, 1, vec!["不存在".to_string()]));
        // Another patch's label is gone; the prefix named as the unique is not a unique.
        assert_eq!(names(&root), (vec!["混沌石 ‹1C›".into(), "神圣石 ‹447C›".into(), "磨刀石".into()], vec!["猎首".into(), "猎首 ‹3D›".into()]));
        let patch = inspect(&root).unwrap().patch.unwrap();
        assert_eq!((patch.bundle.as_str(), patch.prices_at.as_str()), ("PobtPrice.A", "2026-12-03T00:00:00Z"));

        // Again, from the index as shipped, into the other bundle.
        apply(&priced("450C")).unwrap();
        assert_eq!(names(&root).0[1], "神圣石 ‹450C›");
        assert_eq!(inspect(&root).unwrap().patch.unwrap().bundle, "PobtPrice.B");

        assert!(restore(&root).unwrap());
        assert_eq!(std::fs::read(root.join("Bundles2/_.index.bin")).unwrap(), shipped);
        assert!(!root.join("Bundles2/PobtPrice.A.bundle.bin").exists() && !root.join("Bundles2/PobtPrice.B.bundle.bin").exists());
        assert!(inspect(&root).unwrap().patch.is_none());
        assert!(!restore(&root).unwrap());

        // The mod patch with the prices: its page's list, then the texts written, then restored with the names.
        let listed = list_mods(&root, "zh-CN").unwrap();
        let units: Vec<(mods::Group, &str, &str, Option<char>)> = listed.units.iter().map(|u| (u.group, u.key.as_str(), u.text.as_str(), u.affix)).collect();
        assert_eq!(listed.game, "poe1");
        // Cold resistance is a gear suffix's and an altar's: one description, left as it is.
        assert_eq!(listed.units.iter().filter(|u| u.shared).map(|u| u.key.as_str()).collect::<Vec<_>>(), ["base_cold_damage_resistance_%"]);
        assert_eq!(units, vec![
            (mods::Group::Equip, "base_maximum_life", "+# 生命上限", Some('P')),
            (mods::Group::Map, "map_monsters_reflect_%_elemental_damage", "怪物会反射 #% 元素伤害", None),
            (mods::Group::Altar, "base_cold_damage_resistance_%", "+#% to Cold Resistance", None),
            (mods::Group::Map, "map_player_no_regeneration", "Players have no Life or Mana Regeneration", None),
            (mods::Group::Altar, "map_boss_additional_divine_orb_to_drop", "最终首领掉落 # 个额外的神圣石", None),
        ]);
        let config: mods::Config = serde_json::from_str(r##"{ "affix": true, "tier": true, "mods": {
            "equip/base_maximum_life": { "color": "#22c55e", "mark": "★" },
            "map/map_monsters_reflect_%_elemental_damage": { "color": "#ef4444", "mark": "▲" },
            "altar/map_boss_additional_divine_orb_to_drop": { "color": "#00ff00" },
            "equip/base_cold_damage_resistance_%": { "color": "#4ade80" },
            "altar/base_cold_damage_resistance_%": { "color": "#ff2020" } } }"##).unwrap();
        let done = apply(&Request { mods: Some(config), ..priced("450C") }).unwrap();
        assert_eq!(done.mods, 3);
        let read = |path: &str| {
            let mut store = Store::open(&root, false).unwrap();
            let index = Index::parse(&store.read("_.index.bin").unwrap()).unwrap();
            let bytes = Files::new(&mut store, index).read(path).unwrap();
            crate::patch::desc::parse(&crate::patch::desc::decode(&bytes).unwrap().0)
        };
        let common = read(DESCRIPTIONS[0].0);
        let life = |lang: &str| common[0].section(lang).unwrap().variants.iter().map(|v| (v.conds.iter().map(|c| c.text()).collect::<Vec<_>>().join(" "), v.text.clone())).collect::<Vec<_>>();
        let green = |s: &str| format!("<rgb(34,197,94)>{{{{★ {s}}}}}");
        assert_eq!(life("English"), vec![
            // the values its ladders roll, its affix (a configuration's "tier" of an earlier POBT read past)
            ("10|39".to_string(), green("[P] {0:+d} to maximum Life")),
            ("1|#".to_string(), green("{0:+d} to maximum Life")),
            ("#|-1".to_string(), green("{0} to maximum Life")),
        ]);
        assert_eq!(life("Simplified Chinese")[0], ("10|39".to_string(), green("[P] {0:+d} 生命上限")));
        assert_eq!(common[1].section("Simplified Chinese").unwrap().variants[0].text, "<rgb(239,68,68)>{{▲ 怪物会反射 {0}% 元素伤害}}");
        assert_eq!(common[2].sections[0].variants[0].text, "{0:+d}% to Cold Resistance");
        assert_eq!(read(DESCRIPTIONS[1].0)[0].sections[1].variants[0].text, "<rgb(0,255,0)>{{最终首领掉落 {0} 个额外的神圣石}}");
        assert_eq!(names(&root).0[1], "神圣石 ‹450C›");
        assert_eq!(inspect(&root).unwrap().patch.unwrap().mods, 3);
        // The page lists the texts as shipped while the patch is installed.
        assert_eq!(list_mods(&root, "zh-CN").unwrap().units[0].text, "+# 生命上限");
        assert!(restore(&root).unwrap());
        assert_eq!(std::fs::read(root.join("Bundles2/_.index.bin")).unwrap(), shipped);
        assert_eq!(read(DESCRIPTIONS[0].0)[0].sections[0].variants.len(), 2);

        // An update of the game (its own index again, a new one) undoes a patch: inspect says so.
        apply(&priced("450C")).unwrap();
        std::fs::write(root.join("Bundles2/_.index.bin"), &shipped).unwrap();
        let after = inspect(&root).unwrap();
        assert!(after.patch.is_none() && after.undone);
        std::fs::remove_dir_all(&tmp).ok();
    }
}

#[cfg(test)]
mod live_mods {
    use super::*;

    /// Not a test: what the mod patch lists and would write of the installed games, in memory, written nowhere
    /// (`cargo test mods_installed -- --ignored --nocapture`, with `POE_DIRS` the games' folders separated by `;`).
    #[test]
    #[ignore]
    fn mods_installed_games() {
        let dirs = std::env::var("POE_DIRS").unwrap_or_default();
        for root in dirs.split(';').filter(|s| !s.is_empty()) {
            let list = list_mods(Path::new(root), "zh-CN").unwrap();
            let count = |g: mods::Group| list.units.iter().filter(|u| u.group == g).count();
            let tagged = list.units.iter().filter(|u| u.affix.is_some()).count();
            println!("== {root} {}: equip {} (affix told {tagged}), map {}, altar {}", list.game, count(mods::Group::Equip), count(mods::Group::Map), count(mods::Group::Altar));
            let mut store = Store::open(Path::new(root), false).unwrap();
            let index = Index::parse(&store.read("_.index.bin").unwrap()).unwrap();
            let mut files = Files::new(&mut store, index);
            // Life's ranges as the patch tells them, on gear and jewels.
            let m = mods::Mods::read(&mut files, list.game).unwrap();
            let (text, _) = crate::patch::desc::decode(&files.read(if list.game == "poe2" { "data/statdescriptions/stat_descriptions.csd" } else { "metadata/statdescriptions/stat_descriptions.csd" }).unwrap()).unwrap();
            if let Some(life) = crate::patch::desc::parse(&text).into_iter().find(|b| b.key() == "base_maximum_life") {
                println!("  life {:?}", m.ranges(&life));
            }
            let config = mods::Config { affix: true, mods: Default::default() };
            let (out, changed) = mods::patch(&mut files, list.game, &config).unwrap();
            for (path, bytes) in &out {
                println!("  {path}: {} bytes, {changed} descriptions", bytes.len());
            }
            if let Ok(dump) = std::env::var("POE_DUMP") {
                std::fs::write(Path::new(&dump).join(format!("{}-{}-list.json", list.game, list.units.len())), serde_json::to_string_pretty(&list).unwrap()).unwrap();
                for (path, bytes) in &out {
                    let text = crate::patch::desc::decode(bytes).unwrap().0;
                    std::fs::write(Path::new(&dump).join(format!("{}-{}.txt", list.game, path.rsplit('/').next().unwrap())), text).unwrap();
                }
            }
        }
    }
}

#[cfg(test)]
mod live {
    /// Not a test: how prices match the installed games, written nowhere (`cargo test dry_run -- --ignored --nocapture`,
    /// with `POE_DRY` a folder of requests as `Pob.pricePatchApply` takes them).
    #[test]
    #[ignore]
    fn dry_run_installed_games() {
        let dir = std::env::var("POE_DRY").unwrap();
        for e in std::fs::read_dir(dir).unwrap().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "json")) {
            let mut req: super::Request = serde_json::from_str(&std::fs::read_to_string(e.path()).unwrap()).unwrap();
            req.dry = true;
            match super::apply(&req) {
                Ok(o) => println!("{:?}: {} items, {} uniques, {} unmatched {:?}", e.file_name(), o.items, o.uniques, o.unmatched.len(), &o.unmatched[..o.unmatched.len().min(40)]),
                Err(err) => println!("{:?}: {err}", e.file_name()),
            }
        }
    }
}
