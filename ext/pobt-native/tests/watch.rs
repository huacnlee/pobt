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

/// The editor's service and the calculation that runs are the process's (`stop` stops whichever it is): one test at a time.
static TURN: std::sync::Mutex<()> = std::sync::Mutex::new(());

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

/// The guide's stage "one", as `guideWork` writes it (core/watch.ts): its main skills, each with the links worn with it.
fn stage(mains: &[(&str, &[&[&str]])], way: Value) -> Value {
    let uses = ["clear", "boss"];
    let mains: Vec<Value> = mains.iter().zip(uses).map(|((gem, links), of)| json!({ "use": of, "gem": gem, "links": links })).collect();
    json!({ "stage": "one", "mains": mains, "way": way })
}

fn resist<'a>(v: &'a Value, t: &str) -> &'a Value {
    v["resists"].as_array().unwrap().iter().find(|r| r["type"] == t).unwrap()
}

#[test]
fn a_poe1_character() {
    let Some(dir) = std::env::var_os("POB_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB_DIR") };
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    // a build open in the editor, changed and not saved
    assert_eq!(start(dir.clone()), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    call("notes.write", json!({ "text": "being edited" }));
    let before = (call("summary", json!({})), call("history", json!({})), call("notes.read", json!({})));

    let source = |int: u32| {
        let character = json!({ "name": "Tester", "league": "Standard", "classId": 3, "ascendancyClass": 0, "class": "Witch", "level": 41 });
        let items = json!({ "items": [
            { "id": "a", "inventoryId": "BodyArmour", "frameType": 1, "ilvl": 12, "name": "", "typeLine": "Simple Robe", "baseType": "Simple Robe",
              "explicitMods": ["+30% to Fire Resistance", format!("+{int} to Intelligence")],
              "sockets": [{ "group": 0, "sColour": "B" }, { "group": 0, "sColour": "B" }],
              "socketedItems": [gem("Fireball", 5, false, 0), gem("Added Lightning Damage Support", 8, true, 1)] },
            { "id": "w", "inventoryId": "Weapon", "frameType": 0, "ilvl": 3, "name": "", "typeLine": "Driftwood Wand", "baseType": "Driftwood Wand" },
        ]});
        let passives = json!({ "hashes": [], "items": [], "mastery_effects": {}, "jewel_data": {} });
        Source::Character { name: "Tester".into(), character: character.to_string(), items: items.to_string(), passives: passives.to_string() }
    };
    let fireball: &[&str] = &["Fireball", "Added Lightning Damage"];
    let v = calculate(dir.clone(), source(100), json!({ "act": 5, "areaLevel": 43 }), stage(&[("Fireball", &[fireball])], json!([27203]))).unwrap();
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
    let g = &v["guide"]["mains"][0];
    assert_eq!((v["guide"]["stage"].as_str(), &g["mine"]["done"]), (Some("one"), &json!(true)));
    assert_eq!((&g["use"], &g["gem"], &g["skills"]["left"]), (&json!("clear"), &json!("Fireball"), &json!([])));
    assert_eq!(g["mine"]["value"], v["damage"]["value"]);
    assert!(g["skills"]["value"].as_f64() > g["mine"]["value"].as_f64(), "{g}");
    assert!(g["tree"]["value"].as_f64() > g["skills"]["value"].as_f64(), "{g}");
    assert_eq!(g["skills"]["stat"], g["mine"]["stat"]);
    // the gems it could not use are not in what the guide deals: Grace asks for Dexterity it lacks, and of the auras the
    // last does not fit its mana; the skill for bosses, which it does not have, against its own
    let auras: [&[&str]; 4] = [&["Grace"], &["Wrath"], &["Discipline"], &["Zealotry"]];
    // the skill for bosses in the first's place, with its supports
    let more = stage(&[("Fireball", &[&[fireball], &auras[..]].concat()), ("Arc", &[&[&["Arc", "Added Lightning Damage"][..]], &auras[..]].concat())], json!([]));
    let two = calculate(dir.clone(), source(100), json!({ "act": 5, "areaLevel": 43 }), more.clone()).unwrap();
    let mains = &two["guide"]["mains"];
    assert_eq!(mains[0]["skills"]["left"], json!(["Grace", "Zealotry"]), "{mains}");
    assert!(mains[0]["skills"]["value"].as_f64() > g["skills"]["value"].as_f64(), "{mains}");
    assert_eq!((&mains[1]["mine"]["done"], &mains[1]["mine"]["value"]), (&json!(false), &g["mine"]["value"]));
    assert!(mains[1]["skills"]["value"].as_f64().unwrap() > 0.0, "{mains}");
    // with little Intelligence the same gems at the levels it allows: less
    let weak = calculate(dir.clone(), source(1), json!({ "act": 5, "areaLevel": 43 }), more).unwrap();
    let weak = &weak["guide"]["mains"][0]["skills"];
    assert!(weak["value"].as_f64() < mains[0]["skills"]["value"].as_f64(), "{weak}");
    // the main skill itself out of reach: nothing to compare with
    let none = stage(&[("Ice Shot", &[&["Ice Shot"]])], json!([]));
    let none = calculate(dir.clone(), source(100), json!({ "act": 5, "areaLevel": 43 }), none).unwrap();
    println!("weak: {weak}\nnone: {}", none["guide"]);
    assert_eq!(none["guide"]["mains"][0]["skills"]["value"], 0);
    // past it, the penalty
    let v = calculate(dir, source(100), json!({ "act": 6, "areaLevel": 45 }), Value::Null).unwrap();
    assert_eq!(v["guide"], Value::Null);
    assert_eq!(v["penalty"], -30);
    assert_eq!(resist(&v, "Fire")["value"], 0);
    assert_eq!(resist(&v, "Chaos")["value"], -30);

    assert_eq!((call("summary", json!({})), call("history", json!({})), call("notes.read", json!({}))), before);
}

#[test]
fn a_poe2_character() {
    let Some(dir) = std::env::var_os("POB2_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB2_DIR") };
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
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
        stage(&[("Spark", &[&["Spark", "Arc"], &["Arc"]])], json!([]))).unwrap();
    let g = &v["guide"]["mains"][0];
    println!("{g}");
    assert!(g["skills"]["value"].as_f64() > Some(0.0), "{g}");
    assert_eq!(g["mine"]["done"], true);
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

/// A mastery of the guide's way is taken with its effect: Path of Exile 1's guide in the maps, with and without them.
#[test]
fn a_guides_masteries() {
    let Some(dir) = std::env::var_os("POB_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB_DIR") };
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let refs = std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../src/leveling/data/builds-ref.json")).unwrap();
    let route = serde_json::from_str::<Value>(&refs).unwrap()["poe1"]["routes"]["poe1-deadeye-one-arrow-three-links"].take();
    let nodes: Vec<Value> = ["act1", "act2", "act3", "act4", "act6", "t1"].iter().flat_map(|s| route["taken"]["rich"][s].as_array().unwrap().clone()).collect();
    let masteries = route["masteries"]["rich"]["t1"].as_array().unwrap().clone();
    assert!(!masteries.is_empty());
    let source = || Source::Character {
        name: "Tester".into(),
        character: json!({ "name": "Tester", "league": "Standard", "classId": 2, "ascendancyClass": 0, "class": "Ranger", "level": 95 }).to_string(),
        items: json!({ "items": [
            { "id": "w", "inventoryId": "Weapon", "frameType": 0, "ilvl": 5, "name": "", "typeLine": "Short Bow", "baseType": "Short Bow", "explicitMods": ["Adds 10 to 20 Cold Damage"],
              "sockets": [{ "group": 0, "sColour": "G" }], "socketedItems": [gem("Lightning Arrow", 1, false, 0)] },
        ]}).to_string(),
        passives: json!({ "hashes": [], "items": [], "mastery_effects": {}, "jewel_data": {} }).to_string(),
    };
    let deals = |way: Vec<Value>| {
        let v = calculate(dir.clone(), source(), json!({ "act": 11, "areaLevel": 80 }), stage(&[("Lightning Arrow", &[&["Lightning Arrow"]])], way.into())).unwrap();
        v["guide"]["mains"][0]["tree"]["value"].as_f64().unwrap()
    };
    let without = deals(nodes.clone());
    let with = deals([nodes, masteries].concat());
    println!("{without} without its masteries, {with} with them");
    assert!(with > without);
}

/// What the guide's gems ask of a Path of Exile 2 character, by its ice shot guide: the skills that reserve Spirit past
/// what it has are left out, the last first, on either tree; supports past its attributes are, as they are counted together.
#[test]
fn a_poe2_guide_past_the_character() {
    let Some(dir) = std::env::var_os("POB2_DIR").map(PathBuf::from) else { return eprintln!("skipped: no POB2_DIR") };
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let left = |attributes: u32, quests: Value| {
        let mods = json!([format!("+{attributes} to Strength"), format!("+{attributes} to Dexterity"), format!("+{attributes} to Intelligence"), "+500 to maximum Mana"]);
        let character = json!({
            "name": "Tester", "realm": "poe2", "class": "Ranger", "league": "Standard", "level": 45,
            "equipment": [
                { "id": "w", "inventoryId": "Weapon", "frameType": 1, "ilvl": 5, "name": "", "typeLine": "Crude Bow", "baseType": "Crude Bow", "identified": true, "explicitMods": ["Adds 10 to 20 Cold Damage"] },
                { "id": "b", "inventoryId": "Belt", "frameType": 1, "ilvl": 5, "name": "", "typeLine": "Rawhide Belt", "baseType": "Rawhide Belt", "identified": true, "explicitMods": mods },
            ],
            "skills": [gem("Lightning Arrow", 1, false, 0)], "jewels": [],
            "passives": { "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": quests },
        });
        let links: &[&[&str]] = &[
            &["Ice Shot", "Rapid Attacks II", "Elemental Armament II", "Ice Bite I"],
            &["Herald of Ice", "Magnified Area I", "Elemental Armament II", "Elemental Focus"],
            &["Combat Frenzy", "Lunar Bombardment"],
        ];
        let source = Source::Character { name: "Tester".into(), character: character.to_string(), items: String::new(), passives: String::new() };
        let v = calculate(dir.clone(), source, json!({ "act": 3, "areaLevel": 45, "quests": quests }), stage(&[("Ice Shot", links)], json!([]))).unwrap();
        let g = v["guide"]["mains"][0].clone();
        println!("{attributes} {quests}: {g}");
        assert!(g["tree"]["value"].as_f64() > Some(0.0), "{g}");
        assert_eq!(g["skills"]["left"], g["tree"]["left"]);
        g["skills"]["left"].clone()
    };
    let spirit = "+30 to [Spirit]";
    assert_eq!(left(200, json!([])), json!(["Combat Frenzy", "Herald of Ice"]));
    assert_eq!(left(200, json!([spirit])), json!(["Combat Frenzy"]));
    assert_eq!(left(200, json!([spirit, spirit])), json!([]));
    // Intelligence for one of the two supports that ask for it: the last goes
    assert_eq!(left(8, json!([spirit, spirit])), json!(["Lunar Bombardment"]));
}

/// A build of the golden corpus, as its file is.
fn corpus(build: &str) -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("tests/golden/corpus/{build}.xml"))).unwrap()
}

/// The corpus's largest build of Path of Exile 1 open in the editor, asked all the while for its numbers (each time
/// changed, so POB calculates), and the largest of Path of Exile 2 calculated beside it with a guide's skills: the longest
/// answer, alone and during. Then one stopped at once.
#[test]
fn the_editor_does_not_wait() {
    let (Some(one), Some(two)) = (std::env::var_os("POB_DIR").map(PathBuf::from), std::env::var_os("POB2_DIR").map(PathBuf::from)) else { return eprintln!("skipped: no POB_DIR, POB2_DIR") };
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    assert_eq!(start(one), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": corpus("poe1/ascendant-kinetic-fusillade"), "name": "largest" }));
    call("settle", json!({}));
    let code = {
        use base64::{Engine, engine::general_purpose::URL_SAFE};
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        std::io::Write::write_all(&mut z, corpus("poe2/stormweaver-frost-bomb").as_bytes()).unwrap();
        URL_SAFE.encode(z.finish().unwrap())
    };
    let ask = |n: u32| {
        let since = std::time::Instant::now();
        call("config.set", json!({ "var": "enemyLevel", "value": 40 + n % 40 }));
        call("settle", json!({}));
        call("sidebar", json!({}));
        since.elapsed()
    };
    let longest = |mut all: Vec<std::time::Duration>| {
        all.sort();
        (all[all.len() / 2], all[all.len() - 1])
    };
    let alone = longest((0..100).map(ask).collect());
    let place = json!({ "act": 7, "areaLevel": 65 });
    let guide = stage(&[("Spark", &[&["Spark"], &["Arc"]]), ("Arc", &[&["Arc"], &["Spark"]])], json!([]));
    let run = {
        let (dir, place, code) = (two.clone(), place.clone(), code.clone());
        std::thread::spawn(move || {
            let since = std::time::Instant::now();
            (calculate(dir, Source::Code(code), place, guide), since.elapsed())
        })
    };
    let mut during = Vec::new();
    while !run.is_finished() {
        during.push(ask(during.len() as u32));
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    let (out, took) = run.join().unwrap();
    assert!(out.unwrap()["guide"]["mains"][1]["skills"]["value"].as_f64() > Some(0.0));
    let n = during.len();
    let during = longest(during);
    println!("the editor's answers, median and longest: {alone:?} alone, {during:?} during a calculation of {took:?} ({n} asked)");
    assert!(during.1 < alone.1 * 3 + std::time::Duration::from_millis(500), "{during:?}");

    let run = std::thread::spawn(move || calculate(two, Source::Code(code), place, Value::Null));
    std::thread::sleep(std::time::Duration::from_millis(700));
    let since = std::time::Instant::now();
    stop();
    assert_eq!(run.join().unwrap().unwrap_err(), "busy");
    println!("stopped in {:?}", since.elapsed());
}
