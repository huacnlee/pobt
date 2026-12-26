// What scripts/guide-pictures.mjs makes the website's pictures of, for the build guides of one game (GAME, "poe1" or
// "poe2"), written to GUIDE_PICTURES/<game>.json: the passive tree's art and places as the editor's tree has them
// (service/tree.lua `art`, `geometry`), every passive's name and stats in English and the languages of the dictionary the
// pages show, where the tree shows the ascendancy of each build of GUIDE_BUILDS (`{ ascendancy: code }`), the art and words
// of the passives that are others with its class, and where each picture is kept of the gems, items, passives and ascendancies the guides
// name (art.rs, tree_icons.rs). Skipped without GUIDE_PICTURES; the pictures are downloaded once.
use pobt_native::{
    art,
    host::service::{request, start, status},
    translate::Dictionary,
    tree_icons,
};
use serde_json::{Map, Value, json};
use std::path::PathBuf;

fn call(op: &str, args: Value) -> Value {
    let rt = tokio::runtime::Builder::new_current_thread().build().unwrap();
    let v: Value = serde_json::from_str(&rt.block_on(request(op.into(), args.to_string()))).unwrap();
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// The passives of Path of Exile 2's tree that are another's with some class or ascendancy (tree.json's `isSwitchable`).
fn switchable(dir: &std::path::Path, tree: &str) -> Vec<Value> {
    let tree: Value = serde_json::from_slice(&std::fs::read(dir.join("TreeData").join(tree).join("tree.json")).unwrap()).unwrap();
    tree["nodes"].as_object().unwrap().values().filter(|n| n["isSwitchable"] == true).map(|n| n["skill"].clone()).collect()
}

/// Each passive's words, by its id: `name` and `stats` in English, then `own`: the same by language, a line the dictionary
/// has not as null. A mastery's stats are its effects', in the tree's order.
fn words(ids: &[Value]) -> Value {
    let dicts = ["zh-rCN", "zh-rTW"].map(|l| (l, Dictionary::load(l)));
    let mut out = Map::new();
    for id in ids {
        let n = call("mcp.node", json!({ "id": id }));
        let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
        let mut stats = list(&n["stats"]);
        for e in list(&n["effects"]) {
            stats.extend(list(&e["stats"]));
        }
        // a text of several lines is several stats
        let stats: Vec<&str> = stats.iter().flat_map(|s| s.as_str().unwrap().lines()).collect();
        let name = n["name"].as_str().unwrap();
        let own: Map<String, Value> = dicts
            .iter()
            .map(|(l, d)| (l.to_string(), json!({ "name": d.translate(name), "stats": stats.iter().map(|s| d.translate(s)).collect::<Vec<_>>() })))
            .collect();
        out.insert(id.to_string(), json!({ "name": name, "stats": stats, "own": own }));
    }
    out.into()
}

#[test]
fn guide_pictures() {
    let Some(out) = std::env::var_os("GUIDE_PICTURES").map(PathBuf::from) else {
        eprintln!("skipped: no GUIDE_PICTURES");
        return;
    };
    let game = std::env::var("GAME").unwrap();
    let poe2 = game == "poe2";
    let dir = PathBuf::from(std::env::var_os(if poe2 { "POB2_DIR" } else { "POB_DIR" }).expect("POB_DIR and POB2_DIR"));
    let refs: Value = serde_json::from_str(include_str!("../../../src/leveling/data/builds-ref.json")).unwrap();
    let refs = &refs[&game];
    let list = |k: &str| refs[k].as_object().unwrap();

    assert!(art::load(poe2), "no list of the game's pictures: offline?");
    let mut missing = Vec::new();
    let mut picture = |url: String, what: String| match art::picture(&url) {
        Some(file) if !url.is_empty() => json!(file),
        _ => {
            missing.push(what);
            Value::Null
        }
    };
    let mut gems = Map::new();
    for (name, g) in list("gems") {
        gems.insert(name.clone(), picture(art::url(poe2, name, "", false, g["id"].as_str().unwrap()), format!("gem {name}")));
    }
    let mut items = Map::new();
    for (name, u) in list("uniques") {
        items.insert(name.clone(), picture(art::url(poe2, name, u["base"].as_str().unwrap(), true, ""), format!("unique {name}")));
    }
    // the plain bases an equipment sheet shows where a guide names none
    let plain = std::env::var("PLAIN_BASES").unwrap_or_default();
    for name in list("bases").keys().map(String::as_str).chain(plain.split('|').filter(|n| !n.is_empty())) {
        items.insert(name.to_owned(), picture(art::url(poe2, name, name, false, ""), format!("base {name}")));
    }

    let tree = refs["tree"].as_str().unwrap();
    let mut of_tree = |names: Vec<(String, String)>| {
        let icons: Vec<String> = names.iter().map(|(_, icon)| icon.clone()).collect();
        let mut out = Map::new();
        for ((name, _), file) in names.into_iter().zip(tree_icons::pictures(&dir, tree, &icons)) {
            if file.is_none() {
                missing.push(format!("passive {name}"));
            }
            out.insert(name, json!(file));
        }
        out
    };
    let passives = of_tree(list("passives").iter().map(|(n, p)| (n.clone(), p["icon"].as_str().unwrap().to_owned())).collect());
    let classes = of_tree(list("classes").keys().map(|a| (a.clone(), format!("Classes{a}"))).collect());
    assert!(missing.is_empty(), "no picture of {}", missing.join(", "));

    let switched = if poe2 { switchable(&dir, tree) } else { Vec::new() };
    assert_eq!(start(dir), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let (art, geometry) = (call("tree.art", json!({})), call("tree.geometry", json!({})));
    let words = words(geometry["nodes"]["id"].as_array().unwrap());
    let builds: Map<String, Value> = serde_json::from_str(&std::fs::read_to_string(std::env::var("GUIDE_BUILDS").expect("GUIDE_BUILDS")).unwrap()).unwrap();
    let mut shifts = Map::new();
    // the tree as a build of the ascendancy has it: other passives in some places
    let mut own = Map::new();
    for (ascendancy, code) in builds {
        call("open", json!({ "code": code, "name": "guide" }));
        call("settle", json!({}));
        let shift = call("tree.read", json!({}))["ascShift"].clone();
        // Path of Exile's tree has each ascendancy in one place only
        assert!(shift.is_object() || !poe2, "{ascendancy}: not shown in its class's portrait");
        if poe2 {
            own.insert(ascendancy.clone(), json!({ "art": call("tree.art", json!({})), "words": self::words(&switched) }));
        }
        shifts.insert(ascendancy, shift);
    }
    let made = json!({ "gems": gems, "items": items, "passives": passives, "classes": classes, "art": art, "geometry": geometry, "words": words, "shifts": shifts, "own": own });
    std::fs::write(out.join(format!("{game}.json")), made.to_string()).unwrap();
}
