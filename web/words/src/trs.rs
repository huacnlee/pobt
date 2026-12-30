//! `trs` for the web: the CSV files the page gave (`give`), in place of the folder beside the program.

use std::collections::BTreeMap;
use std::sync::Mutex;

/// The files by their path in `trs` (`zh-rCN/tencent/game.csv`).
static FILES: Mutex<BTreeMap<String, Vec<u8>>> = Mutex::new(BTreeMap::new());

pub fn give(path: String, data: Vec<u8>) {
    FILES.lock().unwrap().insert(path, data);
}

/// The CSV files of `language` (or of a folder in it), sorted by name; none of the folders in it.
pub fn files(language: &str) -> Vec<(String, Vec<u8>)> {
    let files = FILES.lock().unwrap();
    files
        .iter()
        .filter_map(|(path, data)| {
            let name = path.strip_prefix(language)?.strip_prefix('/')?;
            (!name.contains('/')).then(|| (name.to_string(), data.clone()))
        })
        .collect()
}

/// Files come once: how many there are of `language` says whether they changed.
pub fn stamp(language: &str) -> u64 {
    FILES.lock().unwrap().keys().filter(|p| p.starts_with(language)).count() as u64
}
