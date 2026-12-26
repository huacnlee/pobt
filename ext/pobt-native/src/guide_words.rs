//! The build guides' words in Simplified Chinese for the website (website/src/lib/guides.ts), which has no dictionary
//! of its own: the names the app shows for everything the guides name, the passives' and gems' texts where the
//! dictionary has them, and what a search on Tencent's trade site needs (its names, the stats it does not list, its
//! word for instant buyout). They are kept in src/leveling/data/builds-words.json, which this checks against the
//! dictionary; `BLESS=1 cargo test --lib guide_words` writes it, after `scripts/leveling-builds.mjs`.

use serde_json::{Map, Value, json};
use std::path::Path;

fn words_of(game: &str, refs: &Value, dict: &crate::translate::Dictionary) -> Value {
    let tr = |s: &str| dict.translate(s);
    let named = |name: &str, kind: &str| crate::names::game_name(game, "zh-rCN", name, Some(kind), tr);
    let keys = |k: &str| refs[k].as_object().unwrap().keys().cloned().collect::<Vec<_>>();
    // the app writes a support without the mark after its name (build-choice.ts `gameName`), nor a passive named as one
    let plain = |s: String| s.trim_end_matches("（辅）").trim_end_matches("(辅)").trim().to_string();
    let mut gems = Map::new();
    let mut trade = Map::new();
    for (name, g) in refs["gems"].as_object().unwrap() {
        // "Barrage Support" has the word in its own name, and is a skill's name without the mark
        let own = name.ends_with(" Support");
        let full = if game == "poe1" && g["support"] == true && !own { format!("{name} Support") } else { name.clone() };
        let shown = named(&full, "gem");
        gems.insert(name.clone(), json!({ "name": if own { shown } else { plain(shown) }, "text": tr(g["text"].as_str().unwrap()) }));
        trade.insert(full.clone(), named(&full, "type").into());
    }
    let mut passives = Map::new();
    for (name, p) in refs["passives"].as_object().unwrap() {
        let stats: Vec<Option<String>> = p["stats"].as_array().unwrap().iter().map(|s| tr(s.as_str().unwrap())).collect();
        passives.insert(name.clone(), json!({ "name": plain(tr(name).unwrap_or_else(|| name.clone())), "stats": stats }));
    }
    let mut uniques = Map::new();
    for (name, u) in refs["uniques"].as_object().unwrap() {
        uniques.insert(name.clone(), named(name, "unique").into());
        let base = u["base"].as_str().unwrap();
        trade.insert(base.to_string(), named(base, "type").into());
    }
    let mut bases = Map::new();
    for name in keys("bases") {
        bases.insert(name.clone(), named(&name, "base").into());
        trade.insert(name.clone(), named(&name, "type").into());
    }
    let listed = crate::trade_stats::tencent_stat_ids(game).unwrap();
    let unlisted: Vec<&Value> = refs["stats"].as_object().unwrap().values().filter(|id| !listed.contains(id.as_str().unwrap())).collect();
    json!({
        "gems": gems, "passives": passives, "uniques": uniques, "bases": bases,
        "tencent": { "types": trade, "unlisted": unlisted, "status": crate::trade_stats::tencent_status(game, "securable") },
    })
}

/// Each name as the international client writes it in Traditional Chinese, which is what a player there searches by; one
/// the dictionary has not is left out.
fn traditional(game: &str, refs: &Value, dict: &crate::translate::Dictionary) -> Value {
    let mut out = Map::new();
    for (list, kind) in [("gems", "gem"), ("uniques", "unique"), ("bases", "base"), ("passives", "")] {
        let mut names = Map::new();
        for (name, g) in refs[list].as_object().unwrap() {
            let full = if game == "poe1" && g["support"] == true && !name.ends_with(" Support") { format!("{name} Support") } else { name.clone() };
            let own = if kind.is_empty() { dict.translate(name) } else { Some(crate::names::game_name(game, "zh-rTW", &full, Some(kind), |s| dict.translate(s))) };
            if let Some(own) = own.filter(|n| !n.is_ascii()) {
                names.insert(name.clone(), own.into());
            }
        }
        out.insert(list.into(), names.into());
    }
    out.into()
}

#[test]
fn guide_words() {
    let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/leveling");
    let read = |p: &Path| -> Value { serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap() };
    let refs = read(&data.join("data/builds-ref.json"));
    let dict = crate::translate::Dictionary::load("zh-rCN");
    let tw = crate::translate::Dictionary::load("zh-rTW");
    let mut words = Map::new();
    for game in ["poe1", "poe2"] {
        let mut own = words_of(game, &refs[game], &dict);
        own["tw"] = traditional(game, &refs[game], &tw);
        words.insert(game.into(), own);
    }
    // the classes and ascendancies of the guides
    let mut classes = Map::new();
    for f in std::fs::read_dir(data.join("builds")).unwrap().flatten().filter(|f| f.path().extension().is_some_and(|e| e == "json")) {
        let b = read(&f.path());
        for k in ["class", "ascendancy"] {
            let name = b[k].as_str().unwrap();
            classes.insert(name.into(), dict.translate(name).unwrap_or_else(|| panic!("no Chinese for {name}")).into());
        }
    }
    classes.sort_keys();
    words.insert("classes".into(), classes.into());
    let words = Value::Object(words);
    let file = data.join("data/builds-words.json");
    if std::env::var_os("BLESS").is_some() {
        std::fs::write(&file, serde_json::to_string_pretty(&words).unwrap() + "\n").unwrap();
    }
    assert!(read(&file) == words, "src/leveling/data/builds-words.json is not what the dictionary says: BLESS=1 cargo test --lib guide_words");
}
