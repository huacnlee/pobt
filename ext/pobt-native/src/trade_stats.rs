//! The trade site's mod texts ("+# to Minimum Frenzy Charges", "+#% total to Cold Resistance", "#" for the value) in
//! Simplified Chinese as Tencent's trade site words them: `trs/zh-rCN/tencent/stats.csv` for Path of Exile,
//! `trs/zh-rCN/tencent-poe2/stats.csv` for Path of Exile 2 (`scripts/tencent-stats.mjs`). Their English is Awakened PoE
//! Trade's, which writes "+#" as "#" and leaves out "(Local)"; the official site's text, as Path of Building keeps it,
//! is matched as it is, then without those.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

static POE1: OnceLock<HashMap<String, String>> = OnceLock::new();
static POE2: OnceLock<HashMap<String, String>> = OnceLock::new();

/// A `stats.csv` by its English, read once: the first row of an English wins.
fn read(folder: &str) -> HashMap<String, String> {
    let mut texts = HashMap::new();
    for (_, data) in crate::trs::files(folder).into_iter().filter(|(name, _)| name == "stats.csv") {
        let mut reader = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(data.as_slice());
        for record in reader.records().flatten() {
            if record.len() < 2 {
                continue;
            }
            let en = record[0].trim_start_matches('\u{feff}').trim();
            let zh = record[1].trim();
            if !en.is_empty() && !zh.is_empty() {
                texts.entry(en.to_string()).or_insert_with(|| zh.to_string());
            }
        }
    }
    texts
}

fn table(game: &str) -> &'static HashMap<String, String> {
    if game == "poe2" {
        POE2.get_or_init(|| read("zh-rCN/tencent-poe2"))
    } else {
        POE1.get_or_init(|| read("zh-rCN/tencent"))
    }
}

static IDS: OnceLock<HashSet<String>> = OnceLock::new();
static IDS_POE2: OnceLock<HashSet<String>> = OnceLock::new();

/// The stat ids Tencent's trade site lists for `game` (`stat-ids.csv`, `scripts/tencent-trade.mjs`): the official
/// site's, less some of its newest, which a search there fails on. None without the list.
pub fn tencent_stat_ids(game: &str) -> Option<&'static HashSet<String>> {
    let (cell, folder) = if game == "poe2" { (&IDS_POE2, "zh-rCN/tencent-poe2") } else { (&IDS, "zh-rCN/tencent") };
    let ids = cell.get_or_init(|| {
        let file = crate::trs::files(folder).into_iter().find(|(name, _)| name == "stat-ids.csv");
        file.map(|(_, data)| String::from_utf8_lossy(&data).lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).collect()).unwrap_or_default()
    });
    (!ids.is_empty()).then_some(ids)
}

static STATUSES: OnceLock<Vec<String>> = OnceLock::new();
static STATUSES_POE2: OnceLock<Vec<String>> = OnceLock::new();

/// The listing statuses Tencent's site of `game` (`"poe1"`, `"poe2"`) searches by, in its order (`statuses.csv`,
/// scripts/tencent-trade.mjs); None when unknown.
pub fn tencent_statuses(game: &str) -> Option<&'static Vec<String>> {
    let (cell, folder) = if game == "poe2" { (&STATUSES_POE2, "zh-rCN/tencent-poe2") } else { (&STATUSES, "zh-rCN/tencent") };
    let list = cell.get_or_init(|| {
        let file = crate::trs::files(folder).into_iter().find(|(name, _)| name == "statuses.csv");
        file.map(|(_, data)| String::from_utf8_lossy(&data).lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).collect()).unwrap_or_default()
    });
    (!list.is_empty()).then_some(list)
}

/// The status a search of Tencent's site of `game` takes for `wanted`: it, when the site lists it, else the site's
/// first (Tencent's list only "securable", instant buyout, which offline sellers' merchant listings answer too: a
/// search by a status it does not list finds nothing).
pub fn tencent_status(game: &str, wanted: &str) -> String {
    match tencent_statuses(game) {
        Some(list) if !list.iter().any(|s| s == wanted) => list[0].clone(),
        _ => wanted.to_string(),
    }
}

/// Tencent's wording of the trade site's mod text `english` for `game` (`"poe1"`, `"poe2"`), when it has one.
pub fn tencent_text(game: &str, english: &str) -> Option<String> {
    let texts = table(game);
    let plain = english.strip_prefix('+').unwrap_or(english);
    let unlocal = plain.strip_suffix(" (Local)").unwrap_or(plain);
    [english, plain, unlocal].into_iter().find_map(|en| texts.get(en).cloned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_trade_mods_as_tencent_does() {
        if crate::trs::dir("zh-rCN/tencent").is_none() {
            eprintln!("no trs folder: skipped");
            return;
        }
        for (en, zh) in [
            ("+# to Minimum Frenzy Charges", "狂怒球数量下限 +#"),
            ("+#% total to Cold Resistance", "+#% 总冰霜抗性"),
            ("#% increased Chaos Damage", "混沌伤害提高 #%"),
            ("+# to maximum Life", "+# 最大生命"),
        ] {
            assert_eq!(tencent_text("poe1", en).as_deref(), Some(zh), "{en}");
        }
        assert_eq!(tencent_text("poe1", "not a mod"), None);
    }
}
