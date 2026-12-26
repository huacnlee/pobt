//! The price patch: prices written into the game's own item names, so the game shows them on the ground, in tooltips
//! and in the stash (`混沌石 ‹1.5E›`). The idea and the way of it are those of weixiao030/poe2_price.
//!
//! The game reads its files from bundles (`bundle.rs`) through an index (`index.rs`), either loose in `Bundles2`
//! (Steam, Epic, Tencent's WeGame) or inside `Content.ggpk` (`ggpk.rs`, the standalone client). The names are in its
//! tables (`dat.rs`): base items' in `BaseItemTypes`, uniques' in `Words`. A patch reads those tables as the game
//! shipped them, points the names it prices at new strings with the price, puts the changed tables in a bundle of
//! its own (`PobtPrice`) and writes an index pointing them there. Nothing of the game's is overwritten but its index;
//! the index it started from is kept in POBT's folder (`apply.rs`), so restoring is writing it back.
//!
//! With it, the mod patch (`mods.rs`): the mods' texts, in the game's stat descriptions (`desc.rs`), in colours the
//! player chose, with a mark and an equipment mod's prefix or suffix and tier before them; the changed description
//! files go in the same bundle, so one index holds both patches and restoring undoes both.

pub mod apply;
pub mod bundle;
pub mod dat;
pub mod desc;
pub mod ggpk;
pub mod index;
pub mod mods;
pub mod names;

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};

use self::ggpk::Ggpk;
use self::index::Index;

/// The price patch's calls from TSX (`Pob.pricePatch*`), each as JSON: its answer, or `{ error }`.
pub mod api {
    use std::path::Path;

    use serde_json::json;

    use super::apply;

    fn answer<T: serde::Serialize>(r: std::io::Result<T>) -> String {
        match r {
            Ok(v) => serde_json::to_string(&v).unwrap_or_default(),
            Err(e) => json!({ "error": e.to_string() }).to_string(),
        }
    }

    /// The folders of the games found where they are often installed.
    pub fn find() -> String {
        answer(Ok(apply::find_installs()))
    }

    pub fn inspect(root: &str) -> String {
        answer(apply::inspect(Path::new(root)))
    }

    pub fn apply(json: &str) -> String {
        answer(serde_json::from_str::<apply::Request>(json).map_err(std::io::Error::other).and_then(|r| apply::apply(&r)))
    }

    pub fn progress() -> String {
        apply::progress()
    }

    pub fn restore(root: &str) -> String {
        answer(apply::restore(Path::new(root)).map(|restored| json!({ "restored": restored })))
    }

    pub fn mods(root: &str, language: &str) -> String {
        answer(apply::list_mods(Path::new(root), language))
    }
}

/// The bundle POBT's tables go in.
pub const BUNDLE: &str = "PobtPrice";

/// Where a game's files are: loose in `Bundles2`, or in `Content.ggpk`.
pub enum Store {
    Dir(PathBuf),
    Ggpk(Ggpk),
}

impl Store {
    /// The store of the game installed in `root`: its `Content.ggpk` when it has one (a `Bundles2` folder beside it
    /// is old), else its `Bundles2`.
    pub fn open(root: &Path, write: bool) -> io::Result<Store> {
        let ggpk = root.join("Content.ggpk");
        if ggpk.is_file() {
            return Ok(Store::Ggpk(Ggpk::open(&ggpk, write)?));
        }
        let dir = root.join("Bundles2");
        if dir.join("_.index.bin").is_file() {
            return Ok(Store::Dir(dir));
        }
        Err(io::Error::new(io::ErrorKind::NotFound, "no Content.ggpk or Bundles2/_.index.bin here"))
    }

    pub fn is_ggpk(&self) -> bool {
        matches!(self, Store::Ggpk(_))
    }

    /// A file of `Bundles2` (`_.index.bin`, `Folders/x.bundle.bin`).
    pub fn read(&mut self, name: &str) -> io::Result<Vec<u8>> {
        match self {
            Store::Dir(dir) => std::fs::read(dir.join(name)),
            Store::Ggpk(g) => g.read(&format!("Bundles2/{name}")),
        }
    }

    /// Writes a file of `Bundles2`: loose, by a whole new file renamed over the old one.
    pub fn write(&mut self, name: &str, data: &[u8]) -> io::Result<()> {
        match self {
            Store::Dir(dir) => {
                let path = dir.join(name);
                let tmp = dir.join(format!("{name}.pobt-tmp"));
                std::fs::write(&tmp, data)?;
                std::fs::rename(&tmp, &path)
            }
            Store::Ggpk(g) => g.write(&format!("Bundles2/{name}"), data),
        }
    }
}

/// The game's files through an index, each bundle decompressed once.
pub struct Files<'a> {
    pub store: &'a mut Store,
    pub index: Index,
    bundles: HashMap<u32, Vec<u8>>,
}

impl<'a> Files<'a> {
    pub fn new(store: &'a mut Store, index: Index) -> Files<'a> {
        Files { store, index, bundles: HashMap::new() }
    }

    pub fn has(&self, path: &str) -> bool {
        self.index.find(path).is_some()
    }

    pub fn read(&mut self, path: &str) -> io::Result<Vec<u8>> {
        let e = self.index.find(path).ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, format!("no {path} in the index")))?;
        if !self.bundles.contains_key(&e.bundle) {
            let (name, _) = self.index.bundles.get(e.bundle as usize).ok_or_else(|| io::Error::other("bundle"))?;
            let bytes = self.store.read(&Index::bundle_file(name))?;
            self.bundles.insert(e.bundle, bundle::decode(&bytes)?);
        }
        let data = &self.bundles[&e.bundle];
        data.get(e.offset as usize..e.offset as usize + e.size as usize)
            .map(|s| s.to_vec())
            .ok_or_else(|| io::Error::other(format!("{path} is outside its bundle")))
    }
}

#[cfg(test)]
mod explore {
    use super::*;

    /// Not a test: what the installed games' tables hold, for writing the patch (`cargo test explore -- --ignored
    /// --nocapture`, with `POE_DIRS` the games' folders separated by `;`).
    /// Not a test: the stat description files of the installed games, listed, and written as UTF-8 to `POE_DUMP`
    /// (`cargo test explore_descriptions -- --ignored --nocapture`, with `POE_DIRS` as above).
    #[test]
    #[ignore]
    fn explore_descriptions() {
        let dirs = std::env::var("POE_DIRS").unwrap_or_default();
        let dump = std::env::var("POE_DUMP").unwrap_or_default();
        for (n, root) in dirs.split(';').filter(|s| !s.is_empty()).enumerate() {
            println!("== {root}");
            let mut store = Store::open(Path::new(root), false).unwrap();
            let index = Index::parse(&store.read("_.index.bin").unwrap()).unwrap();
            let paths: Vec<String> = index.paths("").unwrap().into_iter().filter(|p| p.to_lowercase().contains("statdescriptions/") && !p.contains("specific_skill")).collect();
            let mut files = Files::new(&mut store, index);
            for p in &paths {
                let bytes = files.read(p).unwrap();
                let bundle = files.index.find(p).map(|e| files.index.bundles[e.bundle as usize].0.clone()).unwrap_or_default();
                println!("{p} {} in {bundle}", bytes.len());
                if !dump.is_empty() {
                    let text = String::from_utf16_lossy(&bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>());
                    let out = Path::new(&dump).join(n.to_string()).join(p);
                    std::fs::create_dir_all(out.parent().unwrap()).unwrap();
                    std::fs::write(out, text).unwrap();
                }
            }
            if dump.is_empty() {
                continue;
            }
            // Mods (as rows of text) and the client's strings, for a look at tiers and markup.
            let base = if files.has("data/balance/mods.datc64") { "data/balance/" } else { "data/" };
            let stats = dat::Table::parse(files.read(&format!("{base}stats.datc64")).unwrap()).unwrap();
            let mods = dat::Table::parse(files.read(&format!("{base}mods.datc64")).unwrap()).unwrap();
            println!("mods: {} rows of {} bytes; stats: {} of {}", mods.rows, mods.row_size, stats.rows, stats.row_size);
            let u64_at = |t: &dat::Table, r: usize, c: usize| t.u32(r, c).map(|lo| lo as u64 | (t.u32(r, c + 4).unwrap_or(0) as u64) << 32);
            let mut out = String::new();
            for r in 0..mods.rows {
                let stat = |c: usize| u64_at(&mods, r, c).filter(|v| (*v as usize) < stats.rows).and_then(|v| stats.string(v as usize, 0)).unwrap_or_default();
                let ints: Vec<String> = (126..158).step_by(4).map(|c| (mods.u32(r, c).unwrap_or(0) as i32).to_string()).collect();
                out += &format!(
                    "{}\t{}\tlvl {}\tdom {}\tgen {}\t{} {} {} {}\t{}\n",
                    mods.string(r, 0).unwrap_or_default(),
                    mods.string(r, 98).unwrap_or_default(),
                    mods.u32(r, 26).unwrap_or(0),
                    mods.u32(r, 94).unwrap_or(0),
                    mods.u32(r, 106).unwrap_or(0),
                    stat(30),
                    stat(46),
                    stat(62),
                    stat(78),
                    ints.join(" ")
                );
            }
            std::fs::write(Path::new(&dump).join(n.to_string()).join("mods.tsv"), out).unwrap();
            for lang in ["", "simplified chinese/"] {
                let path = format!("{base}{lang}clientstrings.datc64");
                if !files.has(&path) {
                    continue;
                }
                let t = dat::Table::parse(files.read(&path).unwrap()).unwrap();
                let mut out = String::new();
                for r in 0..t.rows {
                    let (id, text) = (t.string(r, 0).unwrap_or_default(), t.string(r, 8).unwrap_or_default());
                    if text.contains("rgb(") || id.contains("Tier") || id.contains("Prefix") || id.contains("Suffix") || text.contains("<") {
                        out += &format!("{id}\t{}\n", text.replace('\n', "\\n"));
                    }
                }
                std::fs::write(Path::new(&dump).join(n.to_string()).join(format!("clientstrings{}.tsv", lang.trim_end_matches('/'))), out).unwrap();
            }
        }
    }

    #[test]
    #[ignore]
    fn explore_installed_games() {
        let dirs = std::env::var("POE_DIRS").unwrap_or_default();
        for root in dirs.split(';').filter(|s| !s.is_empty()) {
            println!("== {root}");
            let mut store = Store::open(Path::new(root), false).unwrap();
            let index = Index::parse(&store.read("_.index.bin").unwrap()).unwrap();
            println!("{} bundles, {} files, ggpk {}", index.bundles.len(), index.files.len(), store.is_ggpk());
            for p in ["data/baseitemtypes.datc64", "data/balance/simplified chinese/baseitemtypes.datc64", "data/balance/baseitemtypes.datc64"] {
                if let Some(e) = index.find(p) {
                    println!("{p} in bundle {}", index.bundles[e.bundle as usize].0);
                }
            }
            let mut files = Files::new(&mut store, index);
            for p in ["data/words.datc64", "data/balance/words.datc64"] {
                if !files.has(p) {
                    continue;
                }
                let t = dat::Table::parse(files.read(p).unwrap()).unwrap();
                let mut lists: std::collections::BTreeMap<u32, (usize, Vec<String>)> = Default::default();
                for r in 0..t.rows {
                    let e = lists.entry(t.u32(r, 0).unwrap()).or_default();
                    e.0 += 1;
                    if e.1.len() < 4 {
                        e.1.push(t.string(r, 4).unwrap_or_default());
                    }
                }
                println!("{p} wordlists: {lists:?}");
            }
            for base in ["data/", "data/balance/"] {
                for lang in ["", "simplified chinese/", "traditional chinese/", "french/", "korean/"] {
                    for table in ["baseitemtypes", "words", "uniquestashlayout", "uniquegoldprices"] {
                        let path = format!("{base}{lang}{table}.datc64");
                        if !files.has(&path) {
                            continue;
                        }
                        let t = dat::Table::parse(files.read(&path).unwrap()).unwrap();
                        println!("{path}: {} rows of {} bytes, {} bytes", t.rows, t.row_size, t.bytes.len());
                        if lang.is_empty() || lang == "simplified chinese/" {
                            for row in [0, 1, t.rows / 2] {
                                let cols: Vec<String> = (0..t.row_size.saturating_sub(7))
                                    .step_by(4)
                                    .filter_map(|c| t.string(row, c).filter(|s| !s.is_empty()).map(|s| format!("+{c}:{s}")))
                                    .collect();
                                let ints: Vec<u32> = (0..t.row_size.min(32)).step_by(4).filter_map(|c| t.u32(row, c)).collect();
                                println!("  row {row}: {cols:?} {ints:?}");
                            }
                        }
                    }
                }
            }
        }
    }
}
