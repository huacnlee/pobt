// The whole-link optimiser (service/gems.lua `linkStart`, `linkStep`, `applyLink`) on Path of Building for PoE2:
// skipped without POB2_DIR. A new build with two skills, each with a few supports, both groups searched in one run.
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

fn gems(group: u64) -> Vec<Value> {
    call("skills.read", json!({ "group": group }))["detail"]["gems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|g| json!([g["id"], g["controls"]["level"]["text"], g["controls"]["quality"]["text"], g["enabled"]]))
        .collect()
}

/// A group of skill `skill` with the first `n` supports POB offers it (by name), as the Skills page adds them.
fn group(skill: &str, n: usize) -> u64 {
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": skill }));
    call("settle", json!({}));
    let c = call("gems.candidates", json!({ "group": g }));
    for x in c["candidates"].as_array().unwrap().iter().take(n) {
        call("skills.setGem", json!({ "group": g, "id": x["id"] }));
    }
    call("settle", json!({}));
    g
}

#[test]
fn whole_link_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let a = group("Metadata/Items/Gems/SkillGemFireball", 3);
    let b = group("Metadata/Items/Gems/SkillGemSpark", 3);
    call("skills.setMain", json!({ "group": a }));
    call("settle", json!({}));
    let before = (call("export", json!({}))["xml"].clone(), call("summary", json!({}))["revision"].clone(), gems(a), gems(b));

    let t = std::time::Instant::now();
    call("gems.linkStart", json!({ "groups": [{ "group": a }, { "group": b, "locked": [2] }] }));
    let mut steps = 0;
    let r = loop {
        let r = call("gems.linkStep", json!({ "budget": 200 }));
        steps += 1;
        assert!(r.get("stale").is_none(), "stale: {r}");
        if r["done"] == true {
            break r;
        }
    };
    println!("{steps} steps in {:?}", t.elapsed());
    let after = (call("export", json!({}))["xml"].clone(), call("summary", json!({}))["revision"].clone(), gems(a), gems(b));
    assert!(after == before, "the search changed the build");

    let groups = r["groups"].as_array().unwrap();
    assert_eq!(groups.len(), 2);
    // a lineage support once in the build (MaxLineageCount 1)
    let mut lineage = std::collections::HashMap::<String, usize>::new();
    for g in groups {
        println!("group {}: {} → {} ({}), EHP {}", g["group"], g["baseText"], g["text"], g["pct"], g["ehpDeltaText"]);
        let slots = g["slots"].as_array().unwrap();
        for s in slots {
            println!("  slot {} {} → {} {}", s["slot"], s["from"]["name"], s["to"]["name"], s["gain"]["pct"]);
            if s["to"]["lineage"] == true {
                *lineage.entry(s["to"]["id"].as_str().unwrap().to_string()).or_default() += 1;
            }
        }
        let mut ids: Vec<&str> = slots.iter().map(|s| s["to"]["id"].as_str().unwrap()).collect();
        ids.sort();
        let n = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), n, "a support twice in a group");
        assert!(g["value"].as_f64().unwrap() >= g["base"].as_f64().unwrap());
    }
    println!("lineage supports: {lineage:?}");
    assert!(lineage.values().all(|&n| n == 1), "{lineage:?}");
    assert!(groups[0]["changed"] == true, "Fireball's first supports by name should not be its best");
    let locked = groups[1]["slots"].as_array().unwrap().iter().find(|s| s["slot"] == 2).unwrap();
    assert_eq!(locked["from"]["id"], locked["to"]["id"]);

    // both groups applied as one change: POB calculates what the search did
    let links: Vec<Value> = groups
        .iter()
        .filter(|g| g["changed"] == true)
        .map(|g| json!({ "group": g["group"], "gems": g["alternatives"][0]["gems"] }))
        .collect();
    call("gems.applyLink", json!({ "links": links }));
    call("settle", json!({}));
    for g in groups.iter().filter(|g| g["changed"] == true) {
        let now = call("gems.candidates", json!({ "group": g["group"] }));
        let (got, want) = (now["base"].as_f64().unwrap(), g["value"].as_f64().unwrap());
        println!("group {}: applied {got} (searched {want})", g["group"]);
        assert!((got - want).abs() <= 1e-6 * want.max(1.0), "{got} vs {want}");
    }
    assert_eq!(call("sidebar", json!({}))["mainSocketGroup"]["sel"].as_u64().unwrap(), a);
}
