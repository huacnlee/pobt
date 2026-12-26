// The whole-link optimiser (service/gems.lua `linkStart`, `linkStep`, `applyLink`) on a real Path of Building: skipped
// without POB_DIR. The search leaves the build as it was; the link found, applied, is what POB then calculates.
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

/// What the search must leave alone: the build as POB saves it, its revision, the main skill, the group's gems.
fn state(group: u64) -> (Value, Value, Value, Value) {
    let gems: Vec<Value> = call("skills.read", json!({ "group": group }))["detail"]["gems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|g| json!([g["id"], g["controls"]["level"]["text"], g["controls"]["quality"]["text"], g["enabled"]]))
        .collect();
    let summary = call("summary", json!({}));
    (
        call("export", json!({}))["xml"].clone(),
        json!([summary["revision"], summary["unsaved"]]),
        call("sidebar", json!({}))["mainSocketGroup"]["sel"].clone(),
        Value::Array(gems),
    )
}

/// Runs a search to its end, as the page steps it; the steps it took.
fn run(args: Value) -> (Value, usize) {
    call("gems.linkStart", args);
    let mut steps = 0;
    loop {
        let r = call("gems.linkStep", json!({ "budget": 200 }));
        steps += 1;
        assert!(r.get("stale").is_none(), "stale: {r}");
        if r["done"] == true {
            return (r, steps);
        }
        if steps % 20 == 0 {
            println!("  {}", r["progress"]);
        }
    }
}

/// The two states the same, the build's lines that differ shown when not.
fn same(a: &(Value, Value, Value, Value), b: &(Value, Value, Value, Value), what: &str) {
    let (x, y) = (a.0.as_str().unwrap_or(""), b.0.as_str().unwrap_or(""));
    let diff: Vec<String> = x.lines().zip(y.lines()).filter(|(l, r)| l != r).take(10).map(|(l, r)| format!("- {l}\n+ {r}")).collect();
    assert!(diff.is_empty() && x.lines().count() == y.lines().count(), "{what}: the build differs:\n{}", diff.join("\n"));
    assert_eq!((&a.1, &a.2, &a.3), (&b.1, &b.2, &b.3), "{what}");
}

#[test]
fn whole_link() {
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
    call("settle", json!({}));
    let main = call("sidebar", json!({}))["mainSocketGroup"]["sel"].as_u64().unwrap();
    let c = call("gems.candidates", json!({ "group": main }));
    let supports = c["supports"].as_array().unwrap().clone();
    println!("group {main}: {} supports, {} candidates, base {}", supports.len(), c["candidates"].as_array().unwrap().len(), c["baseText"]);
    assert!(supports.len() >= 2, "{c}");

    // another group shown, as the page may show while it runs: the search still works on its own group
    let other = if main == 1 { 2 } else { 1 };
    let before = state(main);

    // a search with the first support locked
    let locked = supports[0]["slot"].as_u64().unwrap();
    let t = std::time::Instant::now();
    call("gems.linkStart", json!({ "group": main, "locked": [locked] }));
    let mut steps = 0;
    let r = loop {
        let r = call("gems.linkStep", json!({ "budget": 200 }));
        steps += 1;
        assert!(r.get("stale").is_none(), "stale: {r}");
        if r["done"] == true {
            break r;
        }
        if steps == 3 {
            // between two steps the build is the user's
            same(&state(main), &before, "changed while searching");
            call("skills.read", json!({ "group": other }));
        }
    };
    println!("link: {steps} steps in {:?}", t.elapsed());
    let g = &r["groups"][0];
    println!("  {} → {} ({} {}), EHP {} → {}, costs {}", g["baseText"], g["text"], g["deltaText"], g["pct"], g["baseEHPText"], g["ehpText"], g["costs"]);
    for s in g["slots"].as_array().unwrap() {
        println!("  slot {} {}{} → {} {}", s["slot"], s["from"]["name"], if s["locked"] == true { " (locked)" } else { "" }, s["to"]["name"], s["gain"]);
    }
    for a in g["alternatives"].as_array().unwrap() {
        let names: Vec<String> = a["gems"].as_array().unwrap().iter().map(|x| format!("{}→{}", x["replaces"], x["name"])).collect();
        println!("  alt {} {} EHP {}: {}", a["text"], a["pct"], a["ehpDeltaText"], names.join(", "));
    }
    assert!(steps > 1, "the search ran in one step");
    same(&state(main), &before, "the search changed the build");
    let slots = g["slots"].as_array().unwrap();
    let locked_slot = slots.iter().find(|s| s["slot"].as_u64() == Some(locked)).unwrap();
    assert_eq!(locked_slot["locked"], true);
    assert_eq!(locked_slot["from"]["id"], locked_slot["to"]["id"]);
    assert!(g["value"].as_f64().unwrap() >= g["base"].as_f64().unwrap());
    // no support twice in the link
    let mut ids: Vec<&str> = slots.iter().map(|s| s["to"]["id"].as_str().unwrap()).collect();
    ids.sort();
    let n = ids.len();
    ids.dedup();
    assert_eq!(ids.len(), n, "a support twice: {slots:?}");

    // applied as one change: POB calculates what the search did
    assert_eq!(g["changed"], true, "this build's link should improve: {g}");
    let alt = &g["alternatives"][0];
    assert_eq!(alt["value"], g["value"]);
    call("gems.applyLink", json!({ "group": main, "gems": alt["gems"] }));
    call("settle", json!({}));
    let after = call("gems.candidates", json!({ "group": main }));
    let (got, want) = (after["base"].as_f64().unwrap(), g["value"].as_f64().unwrap());
    println!("applied: {got} (searched {want})");
    assert!((got - want).abs() <= 1e-6 * want.max(1.0), "{got} vs {want}");
    let now: Vec<Value> = call("skills.read", json!({ "group": main }))["detail"]["gems"].as_array().unwrap().iter().map(|x| x["id"].clone()).collect();
    for s in slots {
        assert_eq!(now[s["slot"].as_u64().unwrap() as usize - 1], s["to"]["id"]);
    }
    assert_eq!(call("sidebar", json!({}))["mainSocketGroup"]["sel"].as_u64().unwrap(), main);

    // again from the link found: nothing left to gain in it, and a stale search says so
    let (r, _) = run(json!({ "group": main, "passes": 1 }));
    println!("again: {} → {}", r["groups"][0]["baseText"], r["groups"][0]["text"]);
    call("gems.linkStart", json!({ "group": main }));
    call("skills.setGemEnabled", json!({ "group": main, "gem": locked, "value": false }));
    call("settle", json!({}));
    assert_eq!(call("gems.linkStep", json!({}))["stale"], true);
    keeps_waiting_supports();
}

fn gems(group: u64) -> Vec<Value> {
    call("skills.read", json!({ "group": group }))["detail"]["gems"]
        .as_array()
        .unwrap()
        .iter()
        .map(|g| json!([g["id"], g["controls"]["level"]["text"], g["controls"]["quality"]["text"], g["enabled"]]))
        .collect()
}

/// The search of group 1 of the golden corpus's bog-shaman-blight with `more` asked: its answer, the build unchanged.
fn waiting_link(more: Value) -> Value {
    let before = (call("summary", json!({}))["revision"].clone(), gems(1), call("sidebar", json!({})));
    let mut args = json!({ "group": 1, "passes": 1 });
    args.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    call("gems.linkStart", args);
    let r = loop {
        let r = call("gems.linkStep", json!({ "budget": 200 }));
        assert!(r.get("stale").is_none(), "stale: {r}");
        if r["done"] == true {
            break r["groups"][0].clone();
        }
    };
    let after = (call("summary", json!({}))["revision"].clone(), gems(1), call("sidebar", json!({})));
    assert!(after == before, "the search changed the build");
    r
}

/// Lifetap waits for something the configuration has off: it stays in the link unless its slot is released.
fn keeps_waiting_supports() {
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus/poe1/bog-shaman-blight.xml");
    call("open", json!({ "xml": std::fs::read_to_string(file).unwrap(), "name": "bog-shaman-blight" }));
    call("settle", json!({}));
    let slot_of = |r: &Value| r["slots"].as_array().unwrap().iter().find(|s| s["from"]["name"] == "Lifetap").unwrap().clone();

    let r = waiting_link(json!({}));
    let s = slot_of(&r);
    println!("{s}");
    assert!(s["kept"] == true && s["locked"] == false && s["changed"] == false, "{s}");
    assert_eq!(s["waits"]["reason"], "condition");
    assert!(!s["waits"]["conditions"].as_array().unwrap().is_empty(), "{s}");
    assert!(s["waits"]["met"].as_f64().unwrap() > s["waits"]["share"].as_f64().unwrap(), "{s}");
    for alt in r["alternatives"].as_array().into_iter().flatten() {
        assert!(alt["gems"].as_array().unwrap().iter().all(|g| g["slot"] != s["slot"]), "{alt}");
    }

    // released, it is searched as any other; locked by the user as well, it stays
    let free = slot_of(&waiting_link(json!({ "release": [s["slot"]] })));
    println!("released: {free}");
    assert!(free["kept"] == false && free["changed"] == true && free["waits"]["reason"] == "condition", "{free}");
    let both = slot_of(&waiting_link(json!({ "release": [s["slot"]], "locked": [s["slot"]] })));
    assert!(both["kept"] == true && both["locked"] == true && both["changed"] == false, "{both}");

    // the candidates that add nothing, asked a few at a time as the page does
    let before = (call("summary", json!({}))["revision"].clone(), gems(1), call("sidebar", json!({})));
    let c = call("gems.candidates", json!({ "group": 1 }));
    let ids: Vec<Value> = c["candidates"].as_array().unwrap().iter().map(|c| c["id"].clone()).collect();
    for mode in ["add", "replace"] {
        let v = call("gems.evaluate", json!({ "group": 1, "ids": ids, "mode": mode }));
        let results = v["results"].as_array().unwrap();
        let idle: Vec<Value> = results.iter().filter(|r| r["idle"] == true).map(|r| json!({ "id": r["id"], "slot": r["slot"] })).collect();
        let t = std::time::Instant::now();
        let (mut done, mut longest, mut found) = (0, std::time::Duration::ZERO, Vec::new());
        while done < idle.len() {
            let one = std::time::Instant::now();
            let r = call("gems.waits", json!({ "group": 1, "items": &idle[done..], "budget": 150 }));
            longest = longest.max(one.elapsed());
            let n = r["checked"].as_u64().unwrap() as usize;
            assert!(n > 0, "{r}");
            done += n;
            found.extend(r["waits"].as_array().into_iter().flatten().cloned());
        }
        println!("{mode}: {} of {} add nothing, {} wait, in {:?} (longest request {longest:?})", idle.len(), results.len(), found.len(), t.elapsed());
        for w in &found {
            println!("  {} {} {} {} {}", w["id"], w["reason"], w["conditions"], w["share"], w["met"]);
            assert!(idle.iter().any(|i| i["id"] == w["id"]), "{w}");
        }
        assert!(!found.is_empty(), "no support waits for anything");
    }
    let after = (call("summary", json!({}))["revision"].clone(), gems(1), call("sidebar", json!({})));
    assert!(after == before, "asking changed the build");
}
