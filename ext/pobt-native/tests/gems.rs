// The support gem optimiser and the spectre library (service/gems.lua, service/minions.lua) on a real Path of
// Building: skipped without POB_DIR.
use pobt_native::host::service::{request, start, status};
use serde_json::{json, Value};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

fn ids(list: &Value, n: usize) -> Vec<String> {
    list.as_array().unwrap().iter().take(n).map(|c| c["id"].as_str().unwrap().to_string()).collect()
}

#[test]
fn gems_and_minions() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": xml }));
    let main = call("sidebar", json!({}))["mainSocketGroup"]["sel"].as_u64().unwrap();
    let before = call("sidebar", json!({}))["lines"].clone();

    // the main skill's group: its supports and every support that can link to it
    let c = call("gems.candidates", json!({ "group": main }));
    let candidates = c["candidates"].as_array().unwrap();
    println!("group {main}: {} candidates, {} supports, base {}", candidates.len(), c["supports"].as_array().unwrap().len(), c["baseText"]);
    assert!(candidates.len() > 10, "{c}");
    assert!(!c["supports"].as_array().unwrap().is_empty(), "{c}");
    assert!(c["base"].as_f64().unwrap() > 0.0, "{c}");

    // every candidate added, a few at a time as the page asks
    let t = std::time::Instant::now();
    let all: Vec<String> = ids(&c["candidates"], usize::MAX);
    let mut results = vec![];
    for chunk in all.chunks(8) {
        let r = call("gems.evaluate", json!({ "group": main, "ids": chunk, "mode": "add" }));
        results.extend(r["results"].as_array().unwrap().clone());
    }
    println!("add: {} gems in {:?}", results.len(), t.elapsed());
    assert_eq!(results.len(), all.len());
    results.sort_by(|a, b| b["value"].as_f64().unwrap().partial_cmp(&a["value"].as_f64().unwrap()).unwrap());
    for r in results.iter().take(5) {
        println!("  {} {} {} {} costs {}", r["id"], r["text"], r["deltaText"], r["pct"], r["costs"]);
    }
    assert!(results[0]["delta"].as_f64().unwrap() > 0.0, "no support adds damage: {:?}", &results[..3]);

    // in place of each support
    let t = std::time::Instant::now();
    let top = ids(&Value::Array(results.clone()), 4);
    let r = call("gems.evaluate", json!({ "group": main, "ids": top, "mode": "replace" }));
    println!("replace: {:?}", t.elapsed());
    for x in r["results"].as_array().unwrap() {
        println!("  {} for {} (slot {}): {} {}", x["id"], x["replaces"], x["slot"], x["text"], x["pct"]);
        assert!(x["slots"].as_array().unwrap().len() == c["supports"].as_array().unwrap().len());
    }

    // POB's compare tooltip
    let tip = call("gems.compare", json!({ "group": main, "id": top[0] }));
    assert!(tip["lines"].as_array().unwrap().len() > 3, "{tip}");

    // nothing changed: POB's sidebar is as it was
    call("settle", json!({}));
    assert_eq!(call("sidebar", json!({}))["lines"], before);

    // the best one applied through the Skills tab: POB's DPS is the one the search gave
    let best = &results[0];
    call("skills.setGem", json!({ "group": main, "id": best["id"] }));
    call("settle", json!({}));
    let after = call("gems.candidates", json!({ "group": main }));
    let (got, want) = (after["base"].as_f64().unwrap(), best["value"].as_f64().unwrap());
    println!("applied {}: {} (searched {})", best["id"], got, want);
    assert!((got - want).abs() <= 1e-6 * want.max(1.0), "{got} vs {want}");

    // a Raise Spectre group, and the spectres it can raise
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemRaiseSpectre" }));
    call("settle", json!({}));
    let l = call("minions.list", json!({}));
    let skill = l["skills"].as_array().unwrap().iter().find(|s| s["group"].as_u64() == Some(g)).expect("the spectre skill").clone();
    assert_eq!(skill["library"], "spectre");
    let lib = call("minions.list", json!({ "group": g, "skill": skill["skill"] }));
    let minions = lib["minions"].as_array().unwrap();
    println!("{} spectres", minions.len());
    assert!(minions.len() > 50);
    let recommended: Vec<String> = minions.iter().filter(|m| m["recommended"] == true).take(12).map(|m| m["id"].as_str().unwrap().to_string()).collect();
    let t = std::time::Instant::now();
    let mut found = vec![];
    for chunk in recommended.chunks(4) {
        let r = call("minions.evaluate", json!({ "group": g, "skill": skill["skill"], "ids": chunk }));
        found.extend(r["results"].as_array().unwrap().clone());
    }
    println!("spectres: {} in {:?}", found.len(), t.elapsed());
    found.sort_by(|a, b| b["value"].as_f64().unwrap().partial_cmp(&a["value"].as_f64().unwrap()).unwrap());
    for r in found.iter().take(5) {
        println!("  {} {} life {} speed {}", r["id"], r["text"], r["lifeText"], r["speedText"]);
    }
    assert!(found[0]["value"].as_f64().unwrap() > 0.0);
    assert!(found[0]["life"].as_f64().unwrap() > 0.0);
    let tip = call("minions.compare", json!({ "group": g, "skill": skill["skill"], "id": found[0]["id"] }));
    assert!(tip["lines"].as_array().unwrap().len() > 3, "{tip}");

    // chosen: in the library and the skill's minion, POB's number the search's
    call("minions.apply", json!({ "group": g, "skill": skill["skill"], "id": found[0]["id"] }));
    call("settle", json!({}));
    let lib = call("minions.list", json!({ "group": g, "skill": skill["skill"] }));
    assert_eq!(lib["current"], found[0]["id"]);
    assert!(lib["minions"].as_array().unwrap().iter().any(|m| m["id"] == found[0]["id"] && m["inBuild"] == true));
    let again = call("minions.evaluate", json!({ "group": g, "skill": skill["skill"], "ids": [found[0]["id"]] }));
    let (base, want) = (again["base"].as_f64().unwrap(), found[0]["value"].as_f64().unwrap());
    assert!((base - want).abs() <= 1e-6 * want.max(1.0), "{base} vs {want}");
    call("minions.remove", json!({ "library": "spectre", "id": found[0]["id"] }));
    call("settle", json!({}));
    let lib = call("minions.list", json!({ "group": g, "skill": skill["skill"] }));
    assert!(lib["minions"].as_array().unwrap().iter().all(|m| m["inBuild"] == false));
}
