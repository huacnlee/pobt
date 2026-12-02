//! The trade site's mod texts ("+# to Minimum Frenzy Charges", "+#% total to Cold Resistance", "#" for the value) in
//! Simplified Chinese as Tencent's trade site words them: `trs/zh-rCN/tencent/stats.csv` for Path of Exile,
//! `trs/zh-rCN/tencent-poe2/stats.csv` for Path of Exile 2 (`scripts/tencent-stats.mjs`). Their English is Awakened PoE
//! Trade's, which writes "+#" as "#" and leaves out "(Local)"; the official site's text, as Path of Building keeps it,
//! is matched as it is, then without those.

use std::collections::HashMap;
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
