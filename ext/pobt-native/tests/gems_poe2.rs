// The support gem optimiser and the minion library (service/gems.lua, service/minions.lua) on Path of Building for
// PoE2: skipped without POB2_DIR. A new build with Fireball and a spectre gem, as the Skills page makes them.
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

#[test]
fn gems_and_minions_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let g = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": g, "id": "Metadata/Items/Gems/SkillGemFireball" }));
    call("settle", json!({}));

    let c = call("gems.candidates", json!({ "group": g }));
    let ids: Vec<String> = c["candidates"].as_array().unwrap().iter().map(|x| x["id"].as_str().unwrap().to_string()).collect();
    println!("{} candidates, base {}", ids.len(), c["baseText"]);
    assert!(ids.len() > 10, "{c}");
    let t = std::time::Instant::now();
    let mut results = vec![];
    for chunk in ids.chunks(6) {
        let r = call("gems.evaluate", json!({ "group": g, "ids": chunk, "mode": "add" }));
        results.extend(r["results"].as_array().unwrap().clone());
    }
    println!("add: {} in {:?}", results.len(), t.elapsed());
    results.sort_by(|a, b| b["value"].as_f64().unwrap().partial_cmp(&a["value"].as_f64().unwrap()).unwrap());
    for r in results.iter().take(5) {
        println!("  {} {} {} costs {}", r["id"], r["text"], r["pct"], r["costs"]);
    }
    assert!(results[0]["delta"].as_f64().unwrap() > 0.0);
    let best = results[0]["id"].as_str().unwrap().to_string();
    call("skills.setGem", json!({ "group": g, "id": best }));
    call("settle", json!({}));
    let r = call("gems.evaluate", json!({ "group": g, "ids": [results[1]["id"]], "mode": "replace" }));
    println!("replace: {}", r["results"]);
    assert_eq!(r["results"][0]["replaces"].as_str().is_some(), true);
    // with what else each changes, for a page that weighs more than the damage
    let ids: Vec<&Value> = results.iter().take(6).map(|r| &r["id"]).collect();
    let r = call("gems.evaluate", json!({ "group": g, "ids": ids, "mode": "replace", "changes": true }));
    for slot in r["results"].as_array().unwrap().iter().flat_map(|x| x["slots"].as_array().unwrap()) {
        assert!(slot["ehp"].is_number(), "{slot}");
        for c in slot["changes"].as_array().into_iter().flatten() {
            assert!(c["label"].is_string() && c["diff"].as_f64().unwrap() != 0.0, "{c}");
        }
    }
    assert!(r["results"].as_array().unwrap().iter().flat_map(|x| x["slots"].as_array().unwrap()).any(|s| s["changes"].as_array().is_some_and(|c| !c.is_empty())));
    println!("changes: {}", r["results"][0]["slots"][0]);
    assert!(call("gems.compare", json!({ "group": g, "id": results[1]["id"] }))["lines"].as_array().unwrap().len() > 3);

    let s = call("skills.newGroup", json!({}))["group"].as_u64().unwrap();
    call("skills.setGem", json!({ "group": s, "id": "Metadata/Items/Gems/SkillGemSummonSpectre" }));
    call("settle", json!({}));
    let l = call("minions.list", json!({}));
    println!("minion skills: {}", l["skills"]);
    let skill = l["skills"].as_array().unwrap().iter().find(|x| x["group"].as_u64() == Some(s)).expect("the spectre skill").clone();
    assert_eq!(skill["library"], "spectre");
    let lib = call("minions.list", json!({ "group": s, "skill": skill["skill"] }));
    let some: Vec<String> = lib["minions"].as_array().unwrap().iter().filter(|m| m["recommended"] == true).take(6).map(|m| m["id"].as_str().unwrap().to_string()).collect();
    println!("{} spectres, trying {:?}", lib["minions"].as_array().unwrap().len(), some);
    let r = call("minions.evaluate", json!({ "group": s, "skill": skill["skill"], "ids": some }));
    for x in r["results"].as_array().unwrap() {
        println!("  {} {} life {}", x["id"], x["text"], x["lifeText"]);
    }
    let first = r["results"][0]["id"].clone();
    call("minions.apply", json!({ "group": s, "skill": skill["skill"], "id": first }));
    call("settle", json!({}));
    assert_eq!(call("minions.list", json!({ "group": s, "skill": skill["skill"] }))["current"], first);
}
