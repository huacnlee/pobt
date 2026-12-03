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
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub items: usize,
    pub uniques: usize,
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

/// The steps of a patch, for the page's progress bar: reading the index, the tables, matching the prices, writing the
/// bundle, the index, and reading them back.
pub const STEPS: [&str; 6] = ["index", "tables", "match", "bundle", "write", "verify"];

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

    if req.dry {
        return Ok(Outcome { items, uniques, unmatched, at: 0 });
    }

    // The bundle, then the index pointing at it.
    step("bundle");
    let tables = vec![(base_path.clone(), base.bytes.clone()), (words_path.clone(), words.bytes.clone())];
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
    };
    std::fs::write(keep.join("state.json"), serde_json::to_string_pretty(&state)?)?;
    Ok(Outcome { items, uniques, unmatched, at })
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

    /// A Path of Exile 1 installed in `root`: English and Simplified Chinese base items, and Chinese words.
    fn game(root: &Path) -> Vec<u8> {
        let tables = [
            ("data/baseitemtypes.datc64", base(["Chaos Orb", "Divine Orb", "Blacksmith's Whetstone"])),
            ("data/simplified chinese/baseitemtypes.datc64", base(["混沌石", "神圣石", "磨刀石=2C"])),
            (
                "data/simplified chinese/words.datc64",
                table(64, &[
                    vec![(0, Cell::Int(1)), (WORD_ENGLISH, Cell::Text("Headhunter")), (WORD_TEXT, Cell::Text("猎首"))],
                    vec![(0, Cell::Int(UNIQUES)), (WORD_ENGLISH, Cell::Text("Headhunter")), (WORD_TEXT, Cell::Text("猎首"))],
                ]),
            ),
        ];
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

        // An update of the game (its own index again, a new one) undoes a patch: inspect says so.
        apply(&priced("450C")).unwrap();
        std::fs::write(root.join("Bundles2/_.index.bin"), &shipped).unwrap();
        let after = inspect(&root).unwrap();
        assert!(after.patch.is_none() && after.undone);
        std::fs::remove_dir_all(&tmp).ok();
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
