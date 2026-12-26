// Planning N points of the tree (service/power.lua `plan*`) on a real Path of Building: skipped without POB_DIR. The
// test build planned for Life and for Full DPS, the build unchanged by planning; then a plan allocated, as one change.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

/// Plans `points` points for stat `stat` to the end, a step a request as the page does: its last answer and its steps.
fn plan(stat: usize, points: u32) -> (Value, usize) {
    call("power.planStart", json!({ "stat": stat, "points": points }));
    let mut steps = 0;
    let mut last = 0.0;
    loop {
        steps += 1;
        let s = call("power.planStep", json!({}));
        assert!(s.get("stale").is_none(), "{s}");
        let p = s["progress"].as_f64().unwrap();
        assert!((0.0..=100.0).contains(&p) && p >= last, "{s}");
        last = p;
        if s["done"] == true {
            return (s, steps);
        }
        // POB answers other requests between steps
        call("summary", json!({}));
    }
}

/// The build as far as a plan could change it: its allocated passives, its revision, its sidebar.
fn snapshot() -> (Vec<u64>, Value, Value) {
    let mut alloc: Vec<u64> = call("tree.read", json!({}))["alloc"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).collect();
    alloc.sort();
    (alloc, call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})))
}

/// What every plan holds to: steps within the budget, each gaining, totals adding up, the nodes of each step new.
fn check(s: &Value, points: u32, alloc: &[u64]) {
    let steps = s["steps"].as_array().unwrap();
    let mut spent = 0;
    let mut total = 0.0;
    let mut seen = std::collections::HashSet::new();
    for st in steps {
        let nodes = st["nodes"].as_array().unwrap();
        let cost = st["cost"].as_u64().unwrap();
        assert_eq!(nodes.len() as u64, cost, "{st}");
        assert_eq!(nodes.last().unwrap()["id"], st["id"], "{st}");
        for n in nodes {
            let id = n["id"].as_u64().unwrap();
            assert!(!alloc.contains(&id) && seen.insert(id), "{st}");
        }
        let gain = st["gain"].as_f64().unwrap();
        assert!(gain > 0.0, "{st}");
        total += gain;
        assert!((st["total"].as_f64().unwrap() - total).abs() <= 1e-6 * total.abs().max(1.0), "{st}");
        assert!(st["gainStr"].as_str().unwrap().starts_with('^'), "{st}");
        spent += cost;
    }
    assert_eq!(s["spent"].as_u64().unwrap(), spent);
    assert!(spent <= points as u64);
}

/// Plans `points` points for stat `stat` with the floors on or off: its last answer.
fn plan_floors(stat: usize, points: u32, floors: bool) -> Value {
    call("power.planStart", json!({ "stat": stat, "points": points, "floors": floors }));
    loop {
        let s = call("power.planStep", json!({}));
        assert!(s.get("stale").is_none(), "{s}");
        if s["done"] == true {
            return s;
        }
    }
}

/// `text` as the build's custom modifiers, calculated.
fn custom(text: &str) {
    let module = r#"return function(s)
	return { custom = function(a)
		local t = s.build().configTab
		local set = t.configSets and t.configSets[t.activeConfigSetId]
		if set and set.customModsList then
			set.customModsList = { { title = "Default", enabled = true, text = a.text } }
		else
			t.input.customMods = a.text
		end
		t:BuildModList()
		s.build().buildFlag = true
		return { }
	end }
end"#;
    pobt_native::host::service::register("plantest".into(), module.into());
    call("plantest.custom", json!({ "text": text }));
    call("settle", json!({}));
}

/// The whole plan calculated on the tree with it allocated is what its steps add up to, and what POB shows once applied.
fn final_holds(s: &Value) {
    let steps = s["steps"].as_array().unwrap();
    let last = steps.last().unwrap();
    let near = |a: &Value, b: &Value| (a.as_f64().unwrap() - b.as_f64().unwrap()).abs() <= 1e-6 * b.as_f64().unwrap().abs().max(1.0);
    assert!(near(&s["final"]["value"], &last["value"]) && near(&s["final"]["gain"], &last["total"]), "{} {last}", s["final"]);
    assert!(near(&s["final"]["ehp"], &last["ehpTotal"]), "{} {last}", s["final"]);
}

#[test]
fn plan_points() {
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

    let stats = call("power.read", json!({}))["stats"].as_array().unwrap().clone();
    let life = stats.iter().position(|s| s["stat"] == "Life").unwrap() + 1;
    let full = stats.iter().position(|s| s["stat"] == "FullDPS").unwrap() + 1;
    // "Offence/Defence" is no stat to plan for
    assert!(block(request("power.planStart".into(), json!({ "stat": 1, "points": 5 }).to_string())).contains("\"err\""));

    let before = snapshot();
    let t = std::time::Instant::now();
    let (s, steps) = plan(life, 10);
    println!("life (10) in {:?}, {steps} steps: base {} spent {}", t.elapsed(), s["base"], s["spent"]);
    for st in s["steps"].as_array().unwrap() {
        println!("  {} ({}): {} {} -> {}", st["name"], st["cost"], st["gainStr"], st["totalStr"], st["valueStr"]);
    }
    check(&s, 10, &before.0);
    let first = &s["steps"].as_array().unwrap()[0];
    assert!(first["cost"].as_u64().unwrap() >= 1);
    // the first step's path is as long as POB's own path to its passive
    let node = call("tree.node", json!({ "id": first["id"] }));
    assert_eq!(node["path"].as_array().unwrap().len() as u64, first["cost"].as_u64().unwrap(), "{node}");
    // planning changed nothing of the build
    assert_eq!(snapshot(), before);

    let t = std::time::Instant::now();
    let (d, steps) = plan(full, 6);
    println!("full DPS (6) in {:?}, {steps} steps: spent {}", t.elapsed(), d["spent"]);
    for st in d["steps"].as_array().unwrap() {
        println!("  {} ({}): {} {}", st["name"], st["cost"], st["gainStr"], st["totalStr"]);
    }
    check(&d, 6, &before.0);
    final_holds(&s);
    final_holds(&d);
    assert_eq!(snapshot(), before);

    // the build changed meanwhile: the plan is stale
    call("power.planStart", json!({ "stat": life, "points": 3 }));
    call("act", json!({ "path": ["configTab", "varControls", "enemyLevel"], "value": "70" }));
    assert_eq!(call("power.planStep", json!({}))["stale"], true);
    let before = snapshot();

    // the first two steps allocated, as one change: their passives allocated, nothing else
    let picked: Vec<Value> = s["steps"].as_array().unwrap().iter().take(2).map(|st| json!(st["nodes"].as_array().unwrap().iter().map(|n| n["id"].clone()).collect::<Vec<_>>())).collect();
    let r = call("power.planApply", json!({ "steps": picked }));
    assert_eq!(r["done"], true, "{r}");
    call("settle", json!({}));
    let after = snapshot();
    let mut want = before.0.clone();
    for ids in &picked {
        want.extend(ids.as_array().unwrap().iter().map(|v| v.as_u64().unwrap()));
    }
    want.sort();
    assert_eq!(after.0, want);
    assert_ne!(after.1, before.1);
    // Life as planned after the two steps
    let planned = s["steps"][1]["valueStr"].as_str().unwrap();
    let lines = after.2["lines"].as_array().unwrap();
    let life_line = lines.iter().find(|l| l["left"].as_str().is_some_and(|t| t.ends_with("Life:"))).unwrap();
    println!("life after: {life_line}, planned {planned}");
    assert!(life_line["right"].as_str().unwrap().ends_with(planned), "{life_line} {planned}");

    // a step that does not join the tree: nothing allocated, the build as it was
    let all: Vec<&Value> = d["steps"].as_array().unwrap().iter().chain(s["steps"].as_array().unwrap()).collect();
    let far = all.iter().map(|st| st["id"].clone()).find(|id| {
        let n = call("tree.node", json!({ "id": id }));
        n["alloc"] == false && n["path"].as_array().is_some_and(|p| p.len() > 1)
    });
    if let Some(id) = far {
        let r = call("power.planApply", json!({ "steps": [[id]] }));
        assert_eq!(r["done"], false, "{r}");
        call("settle", json!({}));
        assert_eq!(snapshot().0, after.0);
    }

    // a floor: more Life costs fire resistance here, so with the floors less of it is taken, with the resistance it costs
    call("new", json!({}));
    custom("-1% to Fire Resistance per 10 Strength\n-1% to Fire Resistance per 5 maximum Life");
    let free = plan_floors(life, 6, false);
    let held = plan_floors(life, 6, true);
    println!("floors off: {} steps, final {}; on: {} steps, blocked {}", free["steps"].as_array().unwrap().len(), free["final"], held["steps"].as_array().unwrap().len(), held["blocked"]);
    assert!(!free["steps"].as_array().unwrap().is_empty() && free["blocked"].is_null() && free["final"]["broken"] == "resistances", "{free}");
    assert!(held["final"]["broken"].is_null() && held["blocked"].is_null() || held["blocked"]["reason"] == "resistances", "{held}");
    let gain = |s: &Value| s["final"]["gain"].as_f64().unwrap_or(0.0);
    assert!(gain(&held) < gain(&free), "{held}");
}
