// The character being played, calculated in a process of its own (host/watch.rs, service/watch.lua) on a real Path of
// Building of each game: skipped without POB_DIR, POB2_DIR. The editor's build stays as it was, undo history and all, and
// its requests do not wait. The process is this test program, running `worker` alone.
use pobt_native::host::{
    service::{request, start, status},
    watch::{Source, Work, program, serve, stop},
};
use serde_json::{Value, json};
use std::path::PathBuf;

/// What the process started for a calculation runs (`program_here`): nothing in the tests' own.
#[test]
fn worker() {
    serve();
}

fn calculate(pob_dir: PathBuf, source: Source, place: Value, guide: Value) -> Result<Value, String> {
    let mut program = program().unwrap();
    program.args(["worker", "--exact", "--nocapture"]);
    pobt_native::host::watch::calculate(program, &Work { pob_dir, source, place, guide })
}

/// The editor's service is the process's: one test has it at a time.
static EDITOR: std::sync::Mutex<()> = std::sync::Mutex::new(());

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
    let _editor = EDITOR.lock().unwrap_or_else(|e| e.into_inner());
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
    let v = calculate(dir.clone(), source(), json!({ "act": 5, "areaLevel": 43 }), json!({ "stage": "one", "links": [["Fireball", "Added Lightning Damage"]], "nodes": [27203] })).unwrap();
    keep("poe1", &v);
    // a spell's: no accuracy asked for
    assert_eq!((&v["suppress"], &v["needsAccuracy"], v["mana"].as_f64().unwrap() > 0.0), (&json!(0), &json!(false), true));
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
    // the guide's skill on the character: its own at the level it could have, so more; then on the guide's tree
    let g = &v["guide"];
    assert_eq!((g["stage"].as_str(), &g["mine"]["done"], &g["skills"]["done"], &g["tree"]["done"]), (Some("one"), &json!(true), &json!(1), &json!(1)));
    assert_eq!(g["mine"]["value"], v["damage"]["value"]);
    assert!(g["skills"]["value"].as_f64() > g["mine"]["value"].as_f64(), "{g}");
    assert_eq!(g["skills"]["stat"], g["mine"]["stat"]);
    // past it, the penalty
    let v = calculate(dir, source(), json!({ "act": 6, "areaLevel": 45 }), Value::Null).unwrap();
    assert_eq!(v["guide"], Value::Null);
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
    let v = calculate(dir, source, json!({ "act": 3, "areaLevel": 36, "quests": ["+10% to [Resistances|Cold Resistance]", "+30 to [Spirit]", "+5 to [Strength]"] }),
        json!({ "stage": "one", "links": [["Spark", "Arc"], ["Arc"]], "nodes": [] })).unwrap();
    let g = &v["guide"];
    assert!(g["skills"]["value"].as_f64() > g["mine"]["value"].as_f64(), "{g}");
    assert_eq!((&g["mine"]["done"], &g["skills"]["done"]), (&json!(true), &json!(2)));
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

/// The editor on Path of Exile 1's POB, asked all the while for its build's numbers (each time changed, so POB calculates)
/// and Path of Exile 2's character calculated beside it: the longest answer, alone and during. Then one stopped at once.
#[test]
fn the_editor_does_not_wait() {
    let (Some(one), Some(two)) = (std::env::var_os("POB_DIR").map(PathBuf::from), std::env::var_os("POB2_DIR").map(PathBuf::from)) else { return eprintln!("skipped: no POB_DIR, POB2_DIR") };
    let _editor = EDITOR.lock().unwrap_or_else(|e| e.into_inner());
    assert_eq!(start(one), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let source = || {
        let character = json!({ "name": "Tester", "class": "Witch", "level": 30, "equipment": [], "jewels": [],
            "skills": [{ "typeLine": "Spark", "baseType": "Spark", "frameType": 4, "properties": [{ "name": "Level", "values": [["5", 0]] }] }], "passives": { "hashes": [], "jewel_data": {} } });
        Source::Character { name: "Tester".into(), character: character.to_string(), items: String::new(), passives: String::new() }
    };
    let ask = |n: u32| {
        let since = std::time::Instant::now();
        call("config.set", json!({ "var": "enemyLevel", "value": 40 + n % 40 }));
        call("summary", json!({}));
        since.elapsed()
    };
    let alone = (0..100).map(ask).max().unwrap();
    let place = json!({ "act": 3, "areaLevel": 36 });
    let run = { let (dir, place, source) = (two.clone(), place.clone(), source()); std::thread::spawn(move || (std::time::Instant::now(), calculate(dir, source, place, Value::Null))) };
    let (mut during, mut n) = (std::time::Duration::ZERO, 0);
    while !run.is_finished() {
        during = during.max(ask(n));
        n += 1;
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    let (since, out) = run.join().unwrap();
    assert_eq!(out.unwrap()["level"], 30);
    println!("the editor's longest answer: {alone:?} alone, {during:?} during a calculation of {:?} ({n} asked)", since.elapsed());
    assert!(during < std::time::Duration::from_millis(500), "{during:?}");

    let run = std::thread::spawn(move || calculate(two, source(), place, Value::Null));
    std::thread::sleep(std::time::Duration::from_millis(700));
    let since = std::time::Instant::now();
    stop();
    assert_eq!(run.join().unwrap().unwrap_err(), "busy");
    println!("stopped in {:?}", since.elapsed());
}
