//! The trade site's mod texts ("+# to Minimum Frenzy Charges", "+#% total to Cold Resistance", "#" for the value) in
//! Simplified Chinese as Tencent's trade site words them: `trs/zh-rCN/tencent/stats.csv` for Path of Exile,
//! `trs/zh-rCN/tencent-poe2/stats.csv` for Path of Exile 2 (`scripts/tencent-stats.mjs`). Their English is Awakened PoE
//! Trade's, which writes "+#" as "#" and leaves out "(Local)"; the official site's text, as Path of Building keeps it,
//! is matched as it is, then without those. And in Traditional Chinese as the official client words them, for its items
//! searched on the official site: the dictionary's mods (`trs/zh-rTW/statDescriptions.csv`) by the shape of their
//! English.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

static POE1: OnceLock<HashMap<String, Vec<String>>> = OnceLock::new();
static POE2: OnceLock<HashMap<String, Vec<String>>> = OnceLock::new();

/// A folder's `stats.csv` by its English, read once, then its `client/stats.csv`
/// (`scripts/tencent-poe2-mods.mjs`): each wording Tencent has of it, in the files' order (the first the one its trade
/// site lists, then the ones its items say it with: "中毒持续时间提高 #%", "中毒持续时间延长 #%").
fn read(folder: &str) -> HashMap<String, Vec<String>> {
    let mut texts = HashMap::new();
    let client = crate::trs::files(&format!("{folder}/client"));
    for (_, data) in crate::trs::files(folder).into_iter().chain(client).filter(|(name, _)| name == "stats.csv") {
        let mut reader = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(data.as_slice());
        for record in reader.records().flatten() {
            if record.len() < 2 {
                continue;
            }
            // a text over two lines has a checkout's line ends
            let [en, zh] = [&record[0], &record[1]].map(|t| t.trim_start_matches('\u{feff}').trim().replace("\r\n", "\n"));
            if !en.is_empty() && !zh.is_empty() {
                let list: &mut Vec<String> = texts.entry(en).or_default();
                if !list.contains(&zh) {
                    list.push(zh);
                }
            }
        }
    }
    texts
}

fn table(game: &str) -> &'static HashMap<String, Vec<String>> {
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
    tencent_texts(game, english).into_iter().next()
}

/// Each of Tencent's wordings of the trade site's mod text `english` for `game`: its site's, then its items' others.
pub fn tencent_texts(game: &str, english: &str) -> Vec<String> {
    let texts = table(game);
    let plain = english.strip_prefix('+').unwrap_or(english);
    let unlocal = plain.strip_suffix(" (Local)").unwrap_or(plain);
    let within = unlocal.replace("+#", "#");
    [english, plain, unlocal, &within].into_iter().find_map(|en| texts.get(en).cloned()).unwrap_or_default()
}

static TRADITIONAL: OnceLock<HashMap<String, Vec<String>>> = OnceLock::new();

/// The shape of a mod's English: its holes (`{0}`, `#`) as "#", no "+" before one, its spaces one; the trade site's
/// text and the dictionary's alike ("+# to maximum Life", "{0} to maximum Life": "# to maximum Life").
fn shape(english: &str) -> String {
    let mut out = String::with_capacity(english.len());
    let mut rest = english;
    while let Some(c) = rest.chars().next() {
        if c == '{' {
            let digits = rest[1..].chars().take_while(char::is_ascii_digit).count();
            if digits > 0 && rest[1 + digits..].starts_with('}') {
                if out.ends_with('+') {
                    out.pop();
                }
                out.push('#');
                rest = &rest[digits + 2..];
                continue;
            }
        }
        if c == '#' && out.ends_with('+') {
            out.pop();
        }
        out.push(c);
        rest = &rest[c.len_utf8()..];
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The dictionary's mods in `language` (`trs/<language>/statDescriptions.csv`) by the shape of their English: each
/// wording, its holes as "#" ("{0} 最大生命": "# 最大生命").
fn dictionary_mods(language: &str) -> HashMap<String, Vec<String>> {
    let mut texts: HashMap<String, Vec<String>> = HashMap::new();
    for (_, data) in crate::trs::files(language).into_iter().filter(|(name, _)| name == "statDescriptions.csv") {
        let mut reader = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(data.as_slice());
        for record in reader.records().flatten() {
            if record.len() < 2 {
                continue;
            }
            let en = record[0].trim_start_matches('\u{feff}').trim();
            let zh = record[1].trim();
            if en.is_empty() || zh.is_empty() || en == zh {
                continue;
            }
            let zh = shape(zh);
            let list = texts.entry(shape(en)).or_default();
            if !list.contains(&zh) {
                list.push(zh);
            }
        }
    }
    texts
}

/// The official client's Traditional Chinese wordings of the trade site's mod text `english` ("+# to maximum Life":
/// "# 最大生命"), the dictionary's, their holes as "#"; a local stat's are its global one's, as the items say them.
pub fn traditional_texts(english: &str) -> Vec<String> {
    let texts = TRADITIONAL.get_or_init(|| dictionary_mods("zh-rTW"));
    let unlocal = english.strip_suffix(" (Local)").unwrap_or(english);
    [english, unlocal].into_iter().find_map(|en| texts.get(&shape(en)).cloned()).unwrap_or_default()
}

/// A stat of the trade site (`/api/trade/data/stats`): its id, its English text, its type ("explicit", "implicit",
/// "pseudo", ...), Tencent's wordings of it and the official client's Traditional Chinese ones, when there are any.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct SiteStat {
    pub id: String,
    pub text: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub zh: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tw: Vec<String>,
}

/// A Lua string literal at the start of `s` (after its opening quote): its value and the rest after its closing quote.
fn lua_string(s: &str) -> Option<(String, &str)> {
    let mut out = String::new();
    let mut chars = s.char_indices();
    while let Some((i, c)) = chars.next() {
        match c {
            '"' => return Some((out, &s[i + 1..])),
            '\\' => match chars.next()?.1 {
                'n' => out.push('\n'),
                't' => out.push('\t'),
                other => out.push(other),
            },
            c => out.push(c),
        }
    }
    None
}

/// The stats of Path of Building's `Data/TradeSiteStats.lua` (the trade site's `/api/trade/data/stats`, as the table
/// it generates writes it): each table with a string `id`, a `text` and a `type` is one; an option's table (a
/// number for its id) is not.
pub fn site_stats(source: &str) -> Vec<SiteStat> {
    let mut out = Vec::new();
    let mut stack: Vec<HashMap<String, String>> = Vec::new();
    let mut rest = source;
    while let Some(c) = rest.chars().next() {
        let after = &rest[c.len_utf8()..];
        match c {
            '{' => {
                stack.push(HashMap::new());
                rest = after;
            }
            '}' => {
                if let Some(mut t) = stack.pop() {
                    if let (Some(id), Some(text), Some(kind)) = (t.remove("id"), t.remove("text"), t.remove("type")) {
                        out.push(SiteStat { id, text, kind, zh: Vec::new(), tw: Vec::new() });
                    }
                }
                rest = after;
            }
            // a comment, to its line's end
            '-' if after.starts_with('-') => rest = after.find('\n').map_or("", |i| &after[i..]),
            '[' if after.starts_with('"') => {
                let Some((key, tail)) = lua_string(&after[1..]) else { break };
                let tail = tail.trim_start_matches(']').trim_start().trim_start_matches('=').trim_start();
                rest = match tail.strip_prefix('"').and_then(lua_string) {
                    Some((value, tail)) => {
                        if let Some(t) = stack.last_mut() {
                            t.insert(key, value);
                        }
                        tail
                    }
                    None => tail,
                };
            }
            // a string not a key's value (a list's item)
            '"' => rest = lua_string(after).map_or("", |(_, tail)| tail),
            _ => rest = after,
        }
    }
    out
}

static SITE_STATS: std::sync::Mutex<Option<(std::path::PathBuf, std::sync::Arc<String>)>> = std::sync::Mutex::new(None);

/// The trade site's stats of `game` (`"poe1"`, `"poe2"`) as JSON `[{ id, text, type, zh?, tw? }]`: those of the Path
/// of Building install POBT runs (`Data/TradeSiteStats.lua`), with each of Tencent's wordings of each it has and the
/// official client's Traditional Chinese ones; `[]` without the install. Read once for an install.
pub fn site_stats_json(game: &str) -> std::sync::Arc<String> {
    let settings = crate::settings::Settings::load();
    let dir = if game == "poe2" { settings.poe2_dir } else { settings.poe1_dir };
    let Some(path) = dir.map(|d| d.join("Data").join("TradeSiteStats.lua")) else { return std::sync::Arc::new("[]".into()) };
    let mut kept = SITE_STATS.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, json)) = kept.as_ref().filter(|(p, _)| *p == path) {
        return json.clone();
    }
    let source = std::fs::read_to_string(&path).unwrap_or_default();
    let mut stats = site_stats(&source);
    for s in &mut stats {
        s.zh = tencent_texts(game, &s.text);
        s.tw = traditional_texts(&s.text);
    }
    let json = std::sync::Arc::new(serde_json::to_string(&stats).unwrap_or_else(|_| "[]".into()));
    *kept = Some((path, json.clone()));
    json
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_path_of_building_s_trade_stats() {
        let source = r#"-- This file is automatically generated, do not edit!
return {
	{
		["entries"] = {
			{
				["id"] = "explicit.stat_3299347043",
				["text"] = "+# to maximum Life",
				["type"] = "explicit",
			},
			{
				["id"] = "explicit.stat_2410613176",
				["option"] = {
					["options"] = {
						{
							["id"] = 1,
							["text"] = "Shaper",
						},
					},
				},
				["text"] = "Map is occupied by #",
				["type"] = "explicit",
			},
			{
				["id"] = "explicit.stat_1",
				["text"] = "Two \"quoted\"\nlines",
				["type"] = "explicit",
			},
		},
		["id"] = "explicit",
		["label"] = "Explicit",
	},
}"#;
        let stats = site_stats(source);
        let ids: Vec<&str> = stats.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(ids, ["explicit.stat_3299347043", "explicit.stat_2410613176", "explicit.stat_1"]);
        assert_eq!(stats[0].text, "+# to maximum Life");
        assert_eq!(stats[1].text, "Map is occupied by #");
        assert_eq!(stats[2].text, "Two \"quoted\"\nlines");
    }

    #[test]
    fn reads_an_installed_path_of_building_s_trade_stats() {
        let Some(dir) = crate::settings::Settings::load().poe1_dir else {
            eprintln!("no Path of Building: skipped");
            return;
        };
        let Ok(source) = std::fs::read_to_string(dir.join("Data").join("TradeSiteStats.lua")) else { return };
        let stats = site_stats(&source);
        assert!(stats.len() > 5000, "{}", stats.len());
        assert!(stats.iter().any(|s| s.id == "explicit.stat_3299347043" && s.text == "+# to maximum Life" && s.kind == "explicit"));
        assert!(stats.iter().all(|s| !s.id.is_empty() && s.id.contains('.')));
    }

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
        // a mod Tencent's items word two ways: both
        assert_eq!(tencent_texts("poe1", "#% increased Movement Speed"), ["#% 移动速度提高", "移动速度加快 #%"]);
        // Path of Exile 2's: the site's, then the client's
        assert_eq!(tencent_texts("poe2", "#% increased Poison Duration"), ["中毒持续时间提高 #%", "中毒持续时间延长 #%"]);
    }

    #[test]
    fn words_trade_mods_as_the_traditional_client_does() {
        assert_eq!(shape("+# to maximum Life"), "# to maximum Life");
        assert_eq!(shape("{0} to  maximum Life"), "# to maximum Life");
        assert_eq!(shape("Adds {0} to {1} Fire Damage"), "Adds # to # Fire Damage");
        if crate::trs::dir("zh-rTW").is_none() {
            eprintln!("no trs folder: skipped");
            return;
        }
        for (en, tw) in [
            ("+# to maximum Life", "# 最大生命"),
            ("+#% to Fire Resistance", "#% 火焰抗性"),
            // a local stat as its global one
            ("#% increased Attack Speed (Local)", "增加 #% 攻擊速度"),
            ("+# to Level of all Attack Skills", "全部攻擊技能等級 #"),
        ] {
            assert!(traditional_texts(en).iter().any(|t| t == tw), "{en}: {:?}", traditional_texts(en));
        }
        assert!(traditional_texts("not a mod").is_empty());
    }
}
