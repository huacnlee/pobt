// Runes and soul cores measured on a build (service/runes.lua) on Path of Building for PoE2: skipped without POB2_DIR. The
// golden corpus's builds: the search leaves the build as it was, what it offers keeps the floors, limits and locks, and an
// option applied gives what the search said.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

/// The build's numbers the options are checked by, and what the game's data says of a rune.
const MODULE: &str = r#"return function(s)
	local ops = { }
	function ops.numbers()
		local env = s.build().calcsTab.mainEnv
		local out = s.build().calcsTab.mainOutput
		local own = s.skillFlags(env.player.mainSkill).showAverage and out.CombinedAvg or out.CombinedDPS or 0
		local r = { ehp = out.TotalEHP or 0,
			dps = (out.FullDPS or 0) > 0 and out.FullDPS or own ~= 0 and own or out.Minion and out.Minion.CombinedDPS or 0 }
		for _, k in ipairs({ "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "SpiritUnreserved", "FireResist", "ColdResist",
			"LightningResist", "ChaosResist" }) do
			r[k] = out[k] or 0
		end
		return r
	end
	function ops.rune(a)
		local r = { corrupted = true, level = 0 }
		for _, mod in pairs(data.itemMods.Runes[a.name]) do
			r.corrupted = r.corrupted and mod.canSocketInCorruptedSanctified or false
			r.bound = r.bound or mod.isSocketBound
			r.level = math.max(r.level, mod.levelReq or 0)
			r.limit = mod.limit
			r.limitId = mod.limitId or mod.limit and a.name
		end
		return r
	end
	function ops.items(a)
		local t = s.build().itemsTab
		local r = { items = { }, slots = { } }
		for id, item in pairs(t.items) do
			local e = { id = id, object = a.objects and tostring(item) or nil, runes = { unpack(item.runes) }, lines = { } }
			for _, line in ipairs(item.runeModLines) do
				e.lines[#e.lines + 1] = line.line
			end
			r.items[#r.items + 1] = e
		end
		table.sort(r.items, function(x, y) return x.id < y.id end)
		for name, slot in pairs(t.slots) do
			r.slots[name] = slot.selItemId
		end
		return r
	end
	function ops.level()
		return s.build().characterLevel
	end
	return ops
end"#;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

/// The items, their runes and what they give, and what is in each slot, as POB holds them. (Not POB's export: each one reads
/// every item again and can change what its runes say.)
fn items(objects: bool) -> Value {
    call("runetest.items", json!({ "objects": objects }))
}

fn snapshot() -> (Value, Value, Value) {
    (call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})), items(true))
}

fn list(v: &Value) -> &Vec<Value> {
    v.as_array().unwrap()
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap()
}

fn search(build: &str, args: Value) -> Value {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus/poe2").join(format!("{build}.xml"));
    call("open", json!({ "xml": std::fs::read_to_string(file).unwrap(), "name": build }));
    call("settle", json!({}));
    let before = snapshot();
    let t = std::time::Instant::now();
    call("runes.start", args);
    let mut last = 0.0;
    let r = loop {
        let r = call("runes.step", json!({ "budget": 200 }));
        assert!(r.get("stale").is_none(), "{build}: stale");
        if r["done"] == true {
            break r;
        }
        assert!(num(&r["progress"]["done"]) >= last && num(&r["progress"]["done"]) <= num(&r["progress"]["total"]), "{r}");
        last = num(&r["progress"]["done"]);
        // POB answers other requests between steps
        call("summary", json!({}));
    };
    println!("== {build}: {last} tries in {:?}, dps {}", t.elapsed(), r["dps"]);
    let after = snapshot();
    assert_eq!(before.0, after.0, "{build}: the revision");
    assert_eq!(before.1, after.1, "{build}: the sidebar");
    assert_eq!(before.2, after.2, "{build}: the search changed the build");
    let level = num(&call("runetest.level", json!({})));
    let mut replaced = false;
    for item in list(&r["items"]) {
        println!("{} {} {} corrupted {} {}", item["slot"], item["name"], item["runes"], item["corrupted"], item["reason"]);
        assert!(!(replaced && num(&item["empty"]) > 0.0 && item["reason"].is_null()), "{build}: empty sockets first");
        replaced |= num(&item["empty"]) == 0.0;
        let mut destroyed = false;
        for o in list(&item["options"]).iter().chain(list(&item["waiting"])) {
            let to: Vec<&str> = list(&o["changes"]).iter().map(|c| c["to"].as_str().unwrap()).collect();
            println!("   dps {:.2} ehp {:.2} {:?} destroys {} cheaper {} waits {} met {}", num(&o["dps"]), num(&o["ehp"]), to, o["destroys"], o["cheaper"]["swaps"], o["conditions"], o["met"]);
            for c in list(&o["changes"]) {
                let rune = call("runetest.rune", json!({ "name": c["to"] }));
                assert!(rune["bound"] != true && num(&rune["level"]) <= level, "{c} {rune}");
                assert!(item["corrupted"] != true || rune["corrupted"] == true, "{build}: {c} in a corrupted item");
                let socket = c["socket"].as_u64().unwrap() as usize - 1;
                assert!(item["bound"][socket] != true, "{build}: a bound rune replaced");
                assert!(!list(&c["lines"]).is_empty(), "{c}");
            }
        }
        for o in list(&item["options"]) {
            assert!(num(&o["gain"]) >= 0.5, "{o}");
            assert!(num(&o["dps"]) >= -10.0 && num(&o["ehp"]) >= -10.0, "{o}");
            assert!(!(destroyed && o["destroys"] == 0), "{build}: what destroys nothing first");
            destroyed |= o["destroys"] != 0;
            for stat in list(&o["stats"]) {
                assert!(!stat["stat"].as_str().unwrap().ends_with("Resist") || num(&stat["delta"]) > 0.0, "{o}");
            }
        }
        for w in list(&item["waiting"]) {
            assert!(!list(&w["conditions"]).is_empty() && num(&w["met"]) > num(&w["gain"]), "{w}");
        }
        if !item["reason"].is_null() {
            assert!(list(&item["options"]).is_empty(), "{item}");
        }
    }
    r
}

/// The option of the most gain, and its item.
fn best(r: &Value) -> Option<(Value, Value)> {
    list(&r["items"])
        .iter()
        .flat_map(|i| list(&i["options"]).iter().map(move |o| (i.clone(), o.clone())))
        .max_by(|a, b| num(&a.1["gain"]).total_cmp(&num(&b.1["gain"])))
}

/// How much `key` changed, percent; nothing when it was 0 (a main skill of no damage).
fn change(now: &Value, was: &Value, key: &str) -> f64 {
    if num(&was[key]) == 0.0 { 0.0 } else { (num(&now[key]) / num(&was[key]) - 1.0) * 100.0 }
}

/// Applies `runes` in the item and holds the build to what the search said; undone after.
fn applies(build: &str, item: &Value, runes: &Value, dps: f64, ehp: f64) {
    let was = call("runetest.numbers", json!({}));
    let held = items(false);
    call("runes.apply", json!({ "slot": item["slot"], "runes": runes, "now": item["runes"] }));
    call("settle", json!({}));
    let now = call("runetest.numbers", json!({}));
    println!("{build}: applied {} {runes}: {} -> {}", item["slot"], was["dps"], now["dps"]);
    let close = |got: f64, want: f64| assert!((got - want).abs() <= 0.01, "{build}: {got}% applied, {want}% searched");
    close(change(&now, &was, "dps"), dps);
    close(change(&now, &was, "ehp"), ehp);
    for a in ["Str", "Dex", "Int"] {
        let short = |v: &Value| (num(&v[format!("Req{a}")]) - num(&v[a])).max(0.0);
        assert!(short(&now) <= short(&was) + 1e-6, "{build}: {a}");
    }
    for k in ["FireResist", "ColdResist", "LightningResist", "ChaosResist"] {
        assert!(num(&now[k]) >= num(&was[k]) - 1e-6, "{build}: {k}");
    }
    let spirit = num(&now["SpiritUnreserved"]);
    assert!(spirit >= 0.0 || spirit >= num(&was["SpiritUnreserved"]) - 1e-6, "{build}: Spirit");
    let read = call("runes.read", json!({}));
    let mut worn = std::collections::HashMap::<String, (f64, f64)>::new();
    for i in list(&read["items"]) {
        if i["slot"] == item["slot"] {
            assert_eq!(&i["runes"], runes, "{build}");
        }
        for name in list(&i["runes"]).iter().filter(|n| *n != "None") {
            let rune = call("runetest.rune", json!({ "name": name }));
            if let Some(id) = rune["limitId"].as_str() {
                let e = worn.entry(id.into()).or_insert((0.0, num(&rune["limit"])));
                e.0 += 1.0;
            }
        }
    }
    for change in list(runes) {
        if change != "None" {
            if let Some(id) = call("runetest.rune", json!({ "name": change }))["limitId"].as_str() {
                assert!(worn[id].0 <= worn[id].1, "{build}: {id} {:?}", worn[id]);
            }
        }
    }
    // POB's own frames can add a step after a change (it sets a build's skill groups right as it calculates)
    while call("history", json!({}))["undoOp"] == "" {
        call("undo", json!({}));
    }
    assert_eq!(call("history", json!({}))["undoOp"], "runes.apply");
    call("undo", json!({}));
    call("settle", json!({}));
    assert_eq!(held, items(false), "{build}: undone in one step");
    close(change(&call("runetest.numbers", json!({})), &was, "dps"), 0.0);
}

#[test]
fn runes_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    register("runetest".into(), MODULE.into());
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let builds = std::env::var("RUNES_BUILDS").unwrap_or_else(|_| "pathfinder-viper-strike,titan-shield-wall,stormweaver-cast-on-shock".into());
    let goal = std::env::var("RUNES_GOAL").unwrap_or_else(|_| "dps".into());
    for build in builds.split(',') {
        let r = search(build, json!({ "goal": goal }));
        let Some((item, o)) = best(&r) else { continue };
        if build == "pathfinder-viper-strike" && goal == "dps" {
            assert!(num(&o["dps"]) > 10.0, "{o}");
        }
        applies(build, &item, &o["runes"], num(&o["dps"]), num(&o["ehp"]));
        for i in list(&r["items"]) {
            if let Some(o) = list(&i["options"]).iter().find(|o| !o["cheaper"].is_null()) {
                // the lower tiers give as much
                assert!(o["cheaper"]["runes"] != o["runes"]);
                applies(build, i, &o["runes"], num(&o["dps"]), num(&o["ehp"]));
                break;
            }
        }
    }
}
