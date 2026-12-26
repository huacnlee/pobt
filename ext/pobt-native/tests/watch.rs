// The character being played, calculated beside the editor's build (host/watch.rs, service/watch.lua) on a real Path of
// Building of each game: skipped without POB_DIR, POB2_DIR. The editor's build stays as it was, undo history and all.
use pobt_native::host::{
    service::{request, start, status},
    watch::{Source, calculate},
};
use serde_json::{Value, json};
use std::path::PathBuf;

fn call(op: &str, args: Value) -> Value {
    let answer = tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// With WATCH_FIXTURES=1, keeps an answer for the campaign page's tests (src/leveling/testdata/watch-<game>.json).
fn keep(game: &str, v: &Value) {
    if std::env::var_os("WATCH_FIXTURES").is_some() {
        let mut v = v.clone();
        v["ready"] = json!([]);
        let file = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("../../src/leveling/testdata/watch-{game}.json"));
        std::fs::write(file, serde_json::to_string_pretty(&v).unwrap() + "\n").unwrap();
    }
}

fn gem(name: &str, level: u32, support: bool, socket: u32) -> Value {
    json!({ "typeLine": name, "baseType": name, "frameType": 4, "support": support, "socket": socket,
        "properties": [{ "name": "Level", "values": [[level.to_string(), 0]] }] })
}

fn resist<'a>(v: &'a Value, t: &str) -> &'a Value {
    v["resists"].as_array().unwrap().iter().find(|r| r["type"] == t).unwrap()
}

#[test]
fn a_poe1_character() {
    let Some(dir) = std::env::var_os("POB_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB_DIR") };
    // a build open in the editor, changed and not saved
    assert_eq!(start(dir.clone()), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    call("notes.write", json!({ "text": "being edited" }));
    let before = (call("summary", json!({})), call("history", json!({})), call("notes.read", json!({})));

    let source = || {
        let character = json!({ "name": "Tester", "league": "Standard", "classId": 3, "ascendancyClass": 0, "class": "Witch", "level": 41 });
        let items = json!({ "items": [
            { "id": "a", "inventoryId": "BodyArmour", "frameType": 1, "ilvl": 12, "name": "", "typeLine": "Simple Robe", "baseType": "Simple Robe",
              "explicitMods": ["+30% to Fire Resistance"],
              "sockets": [{ "group": 0, "sColour": "B" }, { "group": 0, "sColour": "B" }],
              "socketedItems": [gem("Fireball", 5, false, 0), gem("Added Lightning Damage Support", 8, true, 1)] },
            { "id": "w", "inventoryId": "Weapon", "frameType": 0, "ilvl": 3, "name": "", "typeLine": "Driftwood Wand", "baseType": "Driftwood Wand" },
        ]});
        let passives = json!({ "hashes": [], "items": [], "mastery_effects": {}, "jewel_data": {} });
        Source::Character { name: "Tester".into(), character: character.to_string(), items: items.to_string(), passives: passives.to_string() }
    };
    let v = calculate(dir.clone(), source(), json!({ "act": 5, "areaLevel": 43 })).unwrap();
    keep("poe1", &v);
    assert_eq!(v["level"], 41);
    // Act 5: no penalty yet; its end brings the first, the campaign's the second
    assert_eq!(v["penalty"], 0);
    assert_eq!(v["penalties"], json!([{ "from": 1, "value": 0 }, { "from": 6, "value": -30 }, { "from": 11, "value": -60 }]));
    assert_eq!(v["penaltyChaos"], true);
    assert_eq!(resist(&v, "Chaos")["value"], 0);
    assert_eq!(resist(&v, "Fire")["value"], 30);
    assert_eq!(resist(&v, "Fire")["max"], 75);
    assert_eq!(v["enemyLevel"], 43);
    assert_eq!(v["skill"]["name"], "Fireball");
    assert!(v["damage"]["value"].as_f64().unwrap() > 0.0);
    assert_eq!(v["monsterLife"].as_array().unwrap().len(), 100);
    assert_eq!(v["passives"]["used"], 0);
    let gems = v["groups"][0]["gems"].as_array().unwrap();
    assert_eq!(gems[0]["name"], "Fireball");
    assert!(gems[0]["could"].as_i64().unwrap() == 12, "{}", gems[0]);
    let wand = v["items"].as_array().unwrap().iter().find(|i| i["weapon"] == true).unwrap();
    assert_eq!(wand["ilvl"], 3);
    assert!(wand["bestLevel"].as_i64().unwrap() > 30, "{wand}");
    // past it, the penalty
    let v = calculate(dir, source(), json!({ "act": 6, "areaLevel": 45 })).unwrap();
    assert_eq!(v["penalty"], -30);
    assert_eq!(resist(&v, "Fire")["value"], 0);
    assert_eq!(resist(&v, "Chaos")["value"], -30);

    assert_eq!((call("summary", json!({})), call("history", json!({})), call("notes.read", json!({}))), before);
}

#[test]
fn a_poe2_character() {
    let Some(dir) = std::env::var_os("POB2_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB2_DIR") };
    let character = json!({
        "name": "Tester", "realm": "poe2", "class": "Witch", "league": "Standard", "level": 30,
        "equipment": [{ "id": "b1", "inventoryId": "BodyArmour", "frameType": 1, "ilvl": 14, "name": "", "typeLine": "Tattered Robe", "baseType": "Tattered Robe",
            "identified": true, "explicitMods": ["+20% to [Resistances|Cold Resistance]"] }],
        "skills": [{ "typeLine": "Spark", "baseType": "Spark", "frameType": 4, "properties": [{ "name": "Level", "values": [["5", 0]] }], "socketedItems": [] }],
        "jewels": [],
        "passives": { "hashes": [34570], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": ["+10% to [Resistances|Cold Resistance]"] },
    });
    let source = Source::Character { name: "Tester".into(), character: character.to_string(), items: String::new(), passives: String::new() };
    let v = calculate(dir, source, json!({ "act": 3, "areaLevel": 36, "quests": ["+10% to [Resistances|Cold Resistance]", "+30 to [Spirit]", "+5 to [Strength]"] })).unwrap();
    keep("poe2", &v);
    assert_eq!(v["penalty"], -20);
    assert_eq!(v["penalties"][1], json!({ "from": 2, "value": -10 }));
    assert_eq!(v["penalties"].as_array().unwrap().last().unwrap(), &json!({ "from": 7, "value": -60 }));
    assert_eq!(v["penaltyChaos"], false);
    assert_eq!(resist(&v, "Chaos")["value"], 0);
    assert_eq!(v["enemyLevel"], 36);
    assert_eq!(v["skill"]["name"], "Spark");
    // Beira's reward, a passive of the tree: taken once, and in the resistance; those the tree did not say, by their words,
    // one of two that give the same, and the choice made of one that has several
    assert_eq!(v["rewards"]["taken"], json!(["+10% to Cold Resistance", "+30 to Spirit", "+5 to Strength"]));
    assert!(v["rewards"]["open"].as_array().unwrap().contains(&json!("+30 to Spirit")));
    assert_eq!(v["passives"]["used"], 0);
    assert_eq!(resist(&v, "Cold")["value"], 10);
    assert_eq!(v["hits"].as_array().unwrap().len(), 5);
}
