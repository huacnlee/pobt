// Planning N points of the tree (service/power.lua `plan*`) on Path of Building for PoE2: skipped without POB2_DIR. A
// new build planned for Life, the build unchanged by planning; then the plan allocated, as one change.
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
fn plan_points_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    // a level of its own: the build's otherwise goes up with the points spent, and its life with it
    call("act", json!({ "path": ["controls", "characterLevel"], "value": "1" }));
    call("settle", json!({}));

    let stats = call("power.read", json!({}))["stats"].as_array().unwrap().clone();
    let life = stats.iter().position(|s| s["stat"] == "Life").unwrap() + 1;
    let before = snapshot();
    let t = std::time::Instant::now();
    let (s, steps) = plan(life, 8);
    println!("life (8) in {:?}, {steps} steps: base {} spent {}", t.elapsed(), s["base"], s["spent"]);
    for st in s["steps"].as_array().unwrap() {
        println!("  {} ({}): {} {} -> {}", st["name"], st["cost"], st["gainStr"], st["totalStr"], st["valueStr"]);
    }
    check(&s, 8, &before.0);
    assert!(!s["steps"].as_array().unwrap().is_empty(), "{s}");
    let first = &s["steps"].as_array().unwrap()[0];
    let node = call("tree.node", json!({ "id": first["id"] }));
    assert_eq!(node["path"].as_array().unwrap().len() as u64, first["cost"].as_u64().unwrap(), "{node}");
    assert_eq!(snapshot(), before);

    // the whole plan allocated, as one change
    let picked: Vec<Value> = s["steps"].as_array().unwrap().iter().map(|st| json!(st["nodes"].as_array().unwrap().iter().map(|n| n["id"].clone()).collect::<Vec<_>>())).collect();
    // the attribute passives on the way as the plan took them: Strength, for its Life
    let attributes: serde_json::Map<String, Value> = s["steps"].as_array().unwrap().iter().flat_map(|st| st["nodes"].as_array().unwrap().clone()).filter(|n| !n["attribute"].is_null()).map(|n| (n["id"].to_string(), n["attribute"].clone())).collect();
    println!("attributes: {attributes:?}");
    final_holds(&s);
    let r = call("power.planApply", json!({ "steps": picked, "attributes": attributes }));
    assert_eq!(r["done"], true, "{r}");
    call("settle", json!({}));
    let after = snapshot();
    let mut want = before.0.clone();
    for ids in &picked {
        want.extend(ids.as_array().unwrap().iter().map(|v| v.as_u64().unwrap()));
    }
    want.sort();
    assert_eq!(after.0, want);
    let lines = after.2["lines"].as_array().unwrap();
    let life_line = lines.iter().find(|l| l["left"].as_str().is_some_and(|t| t.contains("Life:"))).unwrap();
    let planned = s["steps"].as_array().unwrap().last().unwrap()["valueStr"].as_str().unwrap();
    println!("life after: {life_line}, planned {planned}");
    assert!(life_line["right"].as_str().unwrap().ends_with(planned), "{life_line} {planned}");

    // a floor: more Life costs fire resistance here, so with the floors nothing is taken, and the plan says why
    call("new", json!({}));
    custom("-1% to Fire Resistance per 10 Strength\n-1% to Fire Resistance per 5 maximum Life");
    let free = plan_floors(life, 6, false);
    let held = plan_floors(life, 6, true);
    println!("floors off: {} steps, final {}; on: {} steps, blocked {}", free["steps"].as_array().unwrap().len(), free["final"], held["steps"].as_array().unwrap().len(), held["blocked"]);
    assert!(!free["steps"].as_array().unwrap().is_empty() && free["blocked"].is_null() && free["final"]["broken"] == "resistances", "{free}");
    assert!(held["steps"].as_array().unwrap().is_empty() && held["blocked"]["reason"] == "resistances", "{held}");

    // on the way, an attribute requirement not met comes first: Intelligence for its gear before what damage would take
    let corpus = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/golden/corpus/poe2/infernalist-skeletal-arsonist.xml");
    call("open", json!({ "xml": std::fs::read_to_string(corpus).unwrap() }));
    call("settle", json!({}));
    let dps = stats.iter().position(|s| s["stat"] == "CombinedDPS").unwrap() + 1;
    let names = |s: &Value| s["steps"].as_array().unwrap().iter().flat_map(|st| st["nodes"].as_array().unwrap().split_last().unwrap().1.to_vec()).filter(|n| !n["attribute"].is_null()).map(|n| n["name"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    let s = plan_floors(dps, 6, true);
    println!("attributes for damage: {:?}", names(&s));
    assert!(!names(&s).is_empty() && names(&s).iter().all(|n| n != "Intelligence"), "{s}");
    final_holds(&s);
    custom("-500 to Intelligence");
    let s = plan_floors(dps, 6, true);
    println!("short of Intelligence: {:?}", names(&s));
    assert!(!names(&s).is_empty() && names(&s).iter().all(|n| n == "Intelligence"), "{s}");
}
