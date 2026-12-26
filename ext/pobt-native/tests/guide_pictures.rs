// What scripts/guide-pictures.mjs makes the website's pictures of, for the build guides of one game (GAME, "poe1" or
// "poe2"), written to GUIDE_PICTURES/<game>.json: the passive tree's art and places as the editor's tree has them
// for each class (service/tree.lua `art`, `geometry`), and where each picture is kept of the gems, items, passives and ascendancies the
// guides name (art.rs, tree_icons.rs). Skipped without GUIDE_PICTURES; the pictures are downloaded once.
use pobt_native::{
    art,
    host::service::{request, start, status},
    tree_icons,
};
use serde_json::{Map, Value, json};
use std::path::PathBuf;

fn call(op: &str, arg: Value) -> Value {
    let rt = tokio::runtime::Builder::new_current_thread().build().unwrap();
    let v: Value = serde_json::from_str(&rt.block_on(request(op.into(), arg.to_string()))).unwrap();
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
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

    assert_eq!(start(dir), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    // the tree as each class of the guides sees it: some of Path of Exile 2's passives are others for a class
    let mut trees = Map::new();
    for route in list("routes").values() {
        let own = route["ascended"].as_object().unwrap().values().flat_map(|a| a.as_array().unwrap()).next().expect("an ascendancy passive");
        call("tree.click", json!({ "id": own, "choice": "continue" }));
        let class = call("tree.read", json!({}))["classId"].to_string();
        trees.insert(class, json!({ "art": call("tree.art", json!({})), "geometry": call("tree.geometry", json!({})) }));
    }
    let made = json!({ "gems": gems, "items": items, "passives": passives, "classes": classes, "trees": trees });
    std::fs::write(out.join(format!("{game}.json")), made.to_string()).unwrap();
}
