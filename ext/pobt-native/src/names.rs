//! Item and gem names as the game itself writes them, for finding them on its market: in Simplified Chinese, Path of
//! Exile's are Tencent's, first as its trade site lists them (`trs/zh-rCN/tencent/names.csv`,
//! `scripts/tencent-trade.mjs`), then as the game's files word them (`tencent/game.csv`, `scripts/tencent-game.mjs`),
//! which POB's own translation words differently here and there ("附加火焰伤害(辅)") and Tencent's site at times does
//! too ("刺客之装", not "暗影之装"); so are Path of Exile 2's (`trs/zh-rCN/tencent-poe2/game.csv`,
//! `scripts/tencent-poe2-names.mjs`); anything else is the translation of POB's screens.
//!
//! A name may be two things with their own words ("Briarpatch", a unique and a gem): the trade sites' rows say which
//! (a third column, `unique`, `base` or `gem`), and a caller that knows asks for one (`type` for a base or a gem, as a
//! trade search's type is).

use std::collections::HashMap;
use std::sync::OnceLock;

static TENCENT: OnceLock<Names> = OnceLock::new();
static TENCENT_POE2: OnceLock<Names> = OnceLock::new();

/// Names by their English: each thing of that name, its kind ("" when the row says none) and its name.
type Names = HashMap<String, Vec<(String, String)>>;

const KINDS: [&str; 3] = ["unique", "base", "gem"];

/// The names of `dir`'s names.csv (its trade site's), then of its game.csv, read once, in the order of their rows.
fn read(dir: &str) -> Names {
    let mut names = Names::new();
    let mut files = crate::trs::files(dir);
    files.retain(|(name, _)| name == "names.csv" || name == "game.csv");
    files.sort_by_key(|(name, _)| name != "names.csv");
    for (_, data) in files {
        let mut reader = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(data.as_slice());
        for record in reader.records().flatten() {
            // a third column is a name's kind, or a mod template's holes: a template is not a name
            let kind = match record.get(2).map(str::trim) {
                None => "",
                Some(k) if KINDS.contains(&k) => k,
                Some(_) => continue,
            };
            let en = record[0].trim_start_matches('\u{feff}').trim();
            let zh = record[1].trim();
            if !en.is_empty() && !zh.is_empty() {
                names.entry(en.to_string()).or_default().push((kind.to_string(), zh.to_string()));
            }
        }
    }
    names
}

/// Tencent's names of `game`'s items and gems, by their English.
fn tencent(game: &str) -> Option<&'static Names> {
    match game {
        "poe1" => Some(TENCENT.get_or_init(|| read("zh-rCN/tencent"))),
        "poe2" => Some(TENCENT_POE2.get_or_init(|| read("zh-rCN/tencent-poe2"))),
        _ => None,
    }
}

/// Whether a row of `kind` is the thing asked for: `wanted` a kind, `type` (a base or a gem), or none (anything).
fn is(kind: &str, wanted: Option<&str>) -> bool {
    match wanted {
        None => true,
        Some("type") => kind == "base" || kind == "gem",
        Some(w) => kind == w,
    }
}

/// The name the game of `game` (`"poe1"`, `"poe2"`) shows in `language` (a `trs` folder, "" for English) for
/// `english`, an item's or a gem's, of `kind` when the caller knows it (`unique`, `base`, `gem`, or `type` for a
/// base or a gem): the row of that kind, else one that says no kind, else the first row of the name; `translate` is
/// the translation of POB's screens, for what Tencent's lists have not.
pub fn game_name(game: &str, language: &str, english: &str, kind: Option<&str>, translate: impl Fn(&str) -> Option<String>) -> String {
    if language.is_empty() {
        return english.to_string();
    }
    if language == "zh-rCN" {
        if let Some(rows) = tencent(game).and_then(|names| names.get(english)) {
            let row = rows.iter().find(|(k, _)| is(k, kind)).or_else(|| rows.iter().find(|(k, _)| k.is_empty()));
            if let Some((_, zh)) = row.or(rows.first()) {
                return zh.clone();
            }
        }
    }
    translate(english).unwrap_or_else(|| english.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tencent_names_first() {
        let none = |_: &str| None;
        // as Tencent's trade site lists it, its mark in full-width brackets
        assert_eq!(game_name("poe1", "zh-rCN", "Added Fire Damage Support", None, none), "附加火焰伤害（辅）");
        assert_eq!(game_name("poe1", "zh-rCN", "Leather Belt", Some("base"), none), "皮革腰带");
        // English is not Tencent's list
        assert_eq!(game_name("poe1", "", "Leather Belt", None, none), "Leather Belt");
        // what the list has not, the screens' translation names
        assert_eq!(game_name("poe1", "zh-rCN", "No Such Thing", None, |_| Some("译名".into())), "译名");
    }

    #[test]
    fn tencent_trade_site_names_first() {
        let none = |_: &str| None;
        // the site's names, where the game's files word them as Tencent once did, or as the official client does
        assert_eq!(game_name("poe1", "zh-rCN", "Assassin's Garb", Some("base"), none), "刺客之装");
        assert_eq!(game_name("poe1", "zh-rCN", "Impale Support", Some("type"), none), "穿刺（辅）");
        assert_eq!(game_name("poe1", "zh-rCN", "Tidebreaker", Some("unique"), none), "碎潮者");
        assert_eq!(game_name("poe1", "zh-rCN", "Vaal Double Strike", Some("gem"), none), "瓦尔：双重打击");
        // a kind the site's names have not: the game's word
        assert_eq!(game_name("poe1", "zh-rCN", "Leather Belt", Some("unique"), none), "皮革腰带");
    }

    #[test]
    fn tencent_poe2_names() {
        let pob = |_: &str| Some("POB".into());
        // a unique, a base and a gem as Tencent's PoE2 trade site lists them
        assert_eq!(game_name("poe2", "zh-rCN", "Andvarius", Some("unique"), pob), "贪欲之记");
        assert_eq!(game_name("poe2", "zh-rCN", "Gold Ring", Some("type"), pob), "金光戒指");
        assert_eq!(game_name("poe2", "zh-rCN", "Ice Nova", Some("gem"), pob), "冰霜新星");
        // Path of Exile's list is not Path of Exile 2's
        assert_eq!(game_name("poe2", "zh-rCN", "Added Fire Damage Support", None, pob), "POB");
    }

    #[test]
    fn one_name_two_things() {
        let none = |_: &str| None;
        // "Briarpatch": a unique's name, and a gem's
        assert_eq!(game_name("poe2", "zh-rCN", "Briarpatch", Some("unique"), none), "荆皮护靴");
        assert_eq!(game_name("poe2", "zh-rCN", "Briarpatch", Some("gem"), none), "荆刺之缚");
        assert_eq!(game_name("poe2", "zh-rCN", "Briarpatch", Some("type"), none), "荆刺之缚");
        // not said: the first row
        assert_eq!(game_name("poe2", "zh-rCN", "Briarpatch", None, none), "荆皮护靴");
    }
}
