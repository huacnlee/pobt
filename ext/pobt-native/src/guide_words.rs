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
    // the uniques' stats, and the passives' on the way to those a guide names
    let mut lines = Map::new();
    let mods = refs["uniques"].as_object().unwrap().values().flat_map(|u| u["mods"].as_array().unwrap());
    let way = refs["routes"].as_object().unwrap().values().flat_map(|r| r["way"].as_object().unwrap().values());
    for line in mods.chain(way.clone().flat_map(|w| w["stats"].as_array().unwrap())).chain(way.filter_map(|w| w.get("name"))) {
        let line = line.as_str().unwrap();
        lines.insert(line.into(), line_of(game, line, tr).into());
    }
    lines.sort_keys();
    let listed = crate::trade_stats::tencent_stat_ids(game).unwrap();
    let unlisted: Vec<&Value> = refs["stats"].as_object().unwrap().values().filter(|id| !listed.contains(id.as_str().unwrap())).collect();
    json!({
        "gems": gems, "passives": passives, "uniques": uniques, "bases": bases, "lines": lines,
        "tencent": { "types": trade, "unlisted": unlisted, "status": crate::trade_stats::tencent_status(game, "securable") },
    })
}

/// An item's or a passive's line in Tencent's words: its rolls put back in the client's own wording of it, which is
/// the last the lists have; else the dictionary's.
fn line_of(game: &str, wrapped: &str, tr: impl Fn(&str) -> Option<String>) -> Option<String> {
    let line = wrapped.replace('\n', " ");
    // the lists have some lines wrapped as the game does
    let own = |kept| tencent_line(game, wrapped, kept).map(|t| t.replace('\n', "")).or_else(|| tencent_line(game, &line, kept));
    // "… for 2 Seconds" may be a number of the wording's, and no roll
    own(None).or_else(|| tr(&line)).or_else(|| (0..4).find_map(|n| own(Some(n))))
}

/// The same where the lists have it, its number `kept` (from 0) read as one of the wording's own.
fn tencent_line(game: &str, line: &str, kept: Option<usize>) -> Option<String> {
    let mut seen = 0;
    let (mut shape, mut rolls) = (String::new(), Vec::new());
    let mut rest = line;
    while let Some(c) = rest.chars().next() {
        // "-(20-10) to Strength" has its sign in the roll; "20-10" is no roll of -10
        let minus = rest.strip_prefix('-').filter(|_| shape.is_empty() || shape.ends_with(' '));
        let signed = rest.strip_prefix('+').or(minus).unwrap_or(rest);
        let number = |s: &str| s.chars().take_while(|c| c.is_ascii_digit() || *c == '.').count();
        let long = match signed.strip_prefix('(') {
            Some(range) if number(range) > 0 => range.find(')').map_or(0, |end| end + 2),
            _ => number(signed),
        };
        if long > 0 {
            let whole = rest.len() - signed.len() + long;
            if kept == Some(seen) {
                shape.push_str(&rest[..whole]);
            } else {
                rolls.push(&rest[..whole]);
                shape.push('#');
            }
            seen += 1;
            rest = &rest[whole..];
        } else {
            shape.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    let own = crate::trade_stats::tencent_texts(game, &shape).into_iter().filter(|t| t.matches('#').count() == rolls.len()).next_back();
    // a wording may have the roll's sign itself
    own.map(|t| rolls.iter().fold(t, |t, r| t.replacen('#', r, 1)).replace("++", "+").replace("+-", "-"))
}

/// What finds a line in a vendor's window, whatever it rolled: its words, `.*` where the rolls are.
fn pattern(line: &str) -> String {
    let words: Vec<&str> = line.split('#').map(|w| w.trim_matches(|c: char| " +-%()~至到".contains(c))).filter(|w| !w.is_empty()).collect();
    words.join(".*")
}

/// Tencent's client's wording of a line its trade site lists under other English (`tencent/game.csv`).
fn client_of(game: &str, line: &str) -> Vec<String> {
    let folder = if game == "poe2" { "zh-rCN/tencent-poe2" } else { "zh-rCN/tencent" };
    let line = line.replace('#', "{0}");
    let files = crate::trs::files(folder).into_iter().filter(|(name, _)| name == "game.csv");
    files
        .flat_map(|(_, data)| {
            let mut reader = csv::ReaderBuilder::new().has_headers(false).flexible(true).from_reader(data.as_slice());
            reader.records().flatten().filter(|r| r.len() > 1 && r[0] == line).map(|r| r[1].replace("{0}", "#")).collect::<Vec<_>>()
        })
        .collect()
}

/// Tencent's wordings of a line; of an attribute its site lists the sum only, which is worded as the line is.
fn tencent_of(game: &str, line: &str) -> Vec<String> {
    if line.ends_with(" Enem") {
        return crate::trade_stats::tencent_texts(game, &format!("{line}ies"));
    }
    let mut own = crate::trade_stats::tencent_texts(game, line);
    if let Some(what) = line.trim_start_matches('+').strip_prefix("# to ").filter(|_| own.is_empty()) {
        own = crate::trade_stats::tencent_texts(game, &format!("+# total to {what}"));
    }
    if own.is_empty() { client_of(game, line) } else { own }
}

/// The same of a stat of the trade site's list, in English and in each wording Tencent has of it.
fn merchant(game: &str, stat: &str) -> Value {
    let text = stat.split_once('|').unwrap().1.trim_end_matches(" (Local)");
    // the site's sums are of these lines
    let lines: Vec<String> = match text {
        "+# total maximum Life" => vec!["# to maximum Life".into()],
        "+#% total Elemental Resistance" => ["Fire", "Cold", "Lightning"].iter().map(|e| format!("#% to {e} Resistance")).collect(),
        // "1 additional nearby Enemy", "2 additional nearby Enemies"
        one if one.ends_with(" Enemy") => vec![one.trim_end_matches('y').into()],
        "+# total maximum Energy Shield" => vec!["# to maximum Energy Shield".into()],
        // "+# total to Strength", "+#% total to Cold Resistance"
        own => vec![own.strip_prefix('+').and_then(|o| o.split_once(" total ")).map_or_else(|| own.into(), |(roll, stat)| format!("{roll} {stat}"))],
    };
    assert!(!lines.iter().any(|l| l.contains("total")), "{stat} is a sum of the trade site's: say of which lines");
    let mut own: Vec<String> = lines.iter().flat_map(|l| tencent_of(game, l)).map(|t| pattern(&t)).collect();
    own.sort();
    own.dedup();
    assert!(!own.is_empty(), "Tencent has no words for {stat} ({game})");
    json!({ "en": lines.iter().map(|l| pattern(l)).collect::<Vec<_>>().join("|"), "cn": own.join("|") })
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
        let search: Map<String, Value> = refs[game]["stats"].as_object().unwrap().keys().map(|s| (s.clone(), merchant(game, s))).collect();
        own["merchant"] = search.into();
        words.insert(game.into(), own);
    }
    // the classes and ascendancies of the guides
    let mut classes = Map::new();
    let guides = data.join("../../guides");
    for f in ["poe1", "poe2"].iter().flat_map(|game| std::fs::read_dir(guides.join(game)).unwrap().flatten()) {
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
