// The mods an item base can roll, for the stash search's regex (service/regex.lua), on a real Path of Building of
// each game: skipped without POB_DIR (Path of Exile) or POB2_DIR (Path of Exile 2). Their lines are then put in each
// client language's words (mod_texts.rs), as the build editor's stash search does. With REGEX_FIXTURES set, each pool
// and its words are written as the fixtures of the regex's tests (src/regex/core/test/fixtures).
use pobt_native::host::service::{request, start, status};
use pobt_native::mod_texts::client_texts;
use serde_json::{Value, json};
use std::path::PathBuf;

// Both games use the same process-wide POB service.
static SERVICE: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

fn load(dir: std::ffi::OsString) {
    // the source tree's translations
    unsafe { std::env::set_var("POBT_TRS", concat!(env!("CARGO_MANIFEST_DIR"), "/../../trs")) };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(status().contains("\"ready\""), "{}", status());
}

/// The families' labels: their best tier's lines.
fn labels(pool: &Value) -> Vec<String> {
    pool["families"].as_array().unwrap().iter().map(|f| f["tiers"][0]["lines"].as_array().unwrap().iter().map(|l| l.as_str().unwrap()).collect::<Vec<_>>().join(" / ")).collect()
}

/// Every line of the pool, the base name first, and how many each language words; with REGEX_FIXTURES set, the pool
/// and its words written as a fixture of the regex's tests.
fn coverage(game: &str, pool: &Value) {
    let mut lines = vec![pool["base"].as_str().unwrap().to_string()];
    lines.extend(pool["implicits"].as_array().unwrap().iter().map(|l| l.as_str().unwrap().to_string()));
    for f in pool["families"].as_array().unwrap() {
        for t in f["tiers"].as_array().unwrap() {
            lines.extend(t["lines"].as_array().unwrap().iter().map(|l| l.as_str().unwrap().to_string()));
        }
    }
    // the item's properties the regex must not match either (src/regex/core/properties.json)
    let properties: Vec<String> = serde_json::from_str(include_str!("../../../src/regex/core/properties.json")).unwrap();
    lines.extend(properties);
    let mut words = serde_json::Map::new();
    for language in ["zh-rCN", "zh-rTW", "ko-KR"] {
        let texts = client_texts(game, language, &lines);
        let missing: Vec<&String> = lines.iter().zip(&texts).filter(|(_, t)| t.is_none()).map(|(l, _)| l).collect();
        println!("{game} {language}: {}/{} worded; missing {:?}", lines.len() - missing.len(), lines.len(), &missing[..missing.len().min(8)]);
        assert!(texts[0].is_some(), "{language}: no base name");
        // most of a common base's mods are worded
        assert!(missing.len() * 5 < lines.len(), "{language}: {} of {} missing", missing.len(), lines.len());
        let map: serde_json::Map<String, Value> = lines.iter().zip(texts).map(|(l, t)| (l.clone(), json!(t))).collect();
        words.insert(language.to_string(), Value::Object(map));
    }
    if std::env::var_os("REGEX_FIXTURES").is_some() {
        let slug = pool["base"].as_str().unwrap().to_lowercase().replace(|c: char| !c.is_ascii_alphanumeric(), "-");
        let path = format!("{}/../../src/regex/core/test/fixtures/{game}-{slug}.json", env!("CARGO_MANIFEST_DIR"));
        let fixture = json!({ "game": game, "pool": pool, "words": words });
        std::fs::write(&path, serde_json::to_string_pretty(&fixture).unwrap() + "\n").unwrap();
        println!("wrote {path}");
    }
}

#[test]
fn poe1_pool() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let _one = SERVICE.lock().unwrap_or_else(|e| e.into_inner());
    load(dir);

    let bases = call("regex.bases", json!({}));
    let types = bases["types"].as_array().unwrap();
    let ring = types.iter().find(|t| t["type"] == "Ring").expect("a Ring type");
    assert!(ring["bases"].as_array().unwrap().iter().any(|b| b == "Two-Stone Ring"), "{ring}");

    let pool = call("regex.pool", json!({ "base": "Two-Stone Ring" }));
    assert_eq!(pool["type"], "Ring");
    assert!(pool["implicits"][0].as_str().unwrap().contains("Resistance"), "{}", pool["implicits"]);
    let labels = labels(&pool);
    println!("{} families: {labels:?}", labels.len());
    let fams = pool["families"].as_array().unwrap();
    // prefixes first, then suffixes
    let first_suffix = fams.iter().position(|f| f["kind"] == "suffix").unwrap();
    assert!(fams[..first_suffix].iter().all(|f| f["kind"] == "prefix") && fams[first_suffix..].iter().all(|f| f["kind"] == "suffix"));
    // life, its tiers best first
    let life = fams.iter().find(|f| f["tiers"][0]["lines"][0].as_str().unwrap().ends_with("to maximum Life")).expect("life");
    let levels: Vec<u64> = life["tiers"].as_array().unwrap().iter().map(|t| t["level"].as_u64().unwrap()).collect();
    assert!(levels.len() >= 8 && levels.windows(2).all(|w| w[0] >= w[1]), "{levels:?}");
    // a ring rolls no weapon or armour mods, nor Delve's
    assert!(!labels.iter().any(|l| l.contains("Physical Damage to Attacks") && l.contains("Local")));
    assert!(!labels.iter().any(|l| l.contains("to Armour") && !l.contains("Evasion")), "{labels:?}");
    assert!(fams.iter().all(|f| f["tiers"].as_array().unwrap().iter().all(|t| t["affix"] != "Subterranean" && t["affix"] != "of the Underground")));
    coverage("poe1", &pool);

    // a base of another mod table (jewels)
    let jewel = call("regex.pool", json!({ "base": "Cobalt Jewel" }));
    assert!(jewel["families"].as_array().unwrap().len() > 20, "{jewel}");
    assert!(jewel["implicits"].as_array().unwrap().is_empty());
    coverage("poe1", &jewel);
    coverage("poe1", &call("regex.pool", json!({ "base": "Vaal Regalia" })));
}

#[test]
fn poe2_pool() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    let _one = SERVICE.lock().unwrap_or_else(|e| e.into_inner());
    load(dir);

    let bases = call("regex.bases", json!({}));
    assert!(bases["types"].as_array().unwrap().iter().any(|t| t["type"] == "Ring"));
    let ring = bases["types"].as_array().unwrap().iter().find(|t| t["type"] == "Ring").unwrap();
    // a base every client has (the newest are not in every dictionary yet)
    let base = "Sapphire Ring";
    assert!(ring["bases"].as_array().unwrap().iter().any(|b| b == base), "{ring}");
    let pool = call("regex.pool", json!({ "type": "Ring", "base": base }));
    let labels = labels(&pool);
    println!("{base}: {} families: {labels:?}", labels.len());
    assert!(labels.iter().any(|l| l.ends_with("to maximum Life")), "{labels:?}");
    coverage("poe2", &pool);
}
