//! Path of Building's English item text (mod lines with their value ranges, "+(40-49) to maximum Life", and base
//! names) as the game client of a language words it, for a regex the client's stash and vendor search takes
//! (src/regex/core): English as it is; Simplified Chinese as Tencent's client words it (`trs/zh-rCN/tencent` for Path
//! of Exile, `tencent-poe2` for Path of Exile 2, then the rest of the dictionary); Traditional Chinese and Korean by
//! their dictionaries. Each language's dictionary is read once, and again when its files change, whatever language the
//! screens are in.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use crate::translate::Dictionary;

/// The dictionaries read, by their `trs` folder, with the files' stamp they were read at.
static DICTS: Mutex<Option<HashMap<String, (u64, Arc<Dictionary>)>>> = Mutex::new(None);

/// The dictionary of `folder` (`zh-rTW`, `zh-rCN/tencent`), read again when its files changed.
fn dictionary(folder: &str) -> Arc<Dictionary> {
    let stamp = crate::trs::stamp(folder);
    let mut all = DICTS.lock().unwrap();
    let all = all.get_or_insert_with(HashMap::new);
    if let Some((at, d)) = all.get(folder) {
        if *at == stamp {
            return d.clone();
        }
    }
    let d = Arc::new(Dictionary::load(folder));
    all.insert(folder.to_string(), (stamp, d.clone()));
    d
}

/// The dictionaries `language` (a `trs` folder, "" for English) is worded by for `game` (`"poe1"`, `"poe2"`), the
/// first that has a text winning: Tencent's own words first in Simplified Chinese.
fn dictionaries(game: &str, language: &str) -> Vec<Arc<Dictionary>> {
    match language {
        "" | "en" => Vec::new(),
        "zh-rCN" => {
            let tencent = if game == "poe2" { "zh-rCN/tencent-poe2" } else { "zh-rCN/tencent" };
            vec![dictionary(tencent), dictionary("zh-rCN")]
        }
        other => vec![dictionary(other)],
    }
}

/// `lines` in `language`'s client words for `game`: each as it is in English, or None where no dictionary has it. The
/// colour codes a translation of Path of Building's tooltips has ("방어도: ^7500") are not the game's text.
pub fn client_texts(game: &str, language: &str, lines: &[String]) -> Vec<Option<String>> {
    let dicts = dictionaries(game, language);
    if dicts.is_empty() {
        return lines.iter().cloned().map(Some).collect();
    }
    lines
        .iter()
        .map(|l| dicts.iter().find_map(|d| d.translate(l)).map(|t| String::from_utf8_lossy(&crate::text::strip_escapes(t.as_bytes())).into_owned()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(game: &str, language: &str, line: &str) -> Option<String> {
        client_texts(game, language, &[line.to_string()]).remove(0)
    }

    /// Value ranges stay as POB writes them, where each language puts its number.
    #[test]
    fn ranges_in_each_language() {
        assert_eq!(one("poe1", "", "+(40-49) to maximum Life").as_deref(), Some("+(40-49) to maximum Life"));
        assert_eq!(one("poe1", "zh-rCN", "+(40-49) to maximum Life").as_deref(), Some("+(40-49) 最大生命"));
        assert_eq!(one("poe1", "zh-rCN", "(10-15)% increased Attack Speed").as_deref(), Some("攻击速度加快 (10-15)%"));
        assert_eq!(one("poe1", "zh-rTW", "(10-15)% increased Attack Speed").as_deref(), Some("增加 (10-15)% 攻擊速度"));
        assert_eq!(one("poe1", "ko-KR", "+(40-49) to maximum Life").as_deref(), Some("생명력 최대치 +(40-49)"));
        assert_eq!(one("poe1", "ko-KR", "Ruby Ring").as_deref(), Some("루비 반지"));
        // without the colours of POB's tooltips
        assert_eq!(one("poe1", "ko-KR", "Armour: 500").as_deref(), Some("방어도: 500"));
    }

    /// Tencent's Path of Exile 2 words are its own, not Path of Exile's.
    #[test]
    fn tencent_by_game() {
        assert_eq!(one("poe1", "zh-rCN", "+(36-41)% to Fire Resistance").as_deref(), Some("+(36-41)% 火焰抗性"));
        assert_eq!(one("poe2", "zh-rCN", "+(36-41)% to Fire Resistance").as_deref(), Some("火焰抗性 +(36-41)%"));
    }
}
