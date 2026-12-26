// What the respec's tests on both games share (service/respec.lua): a golden build opened, a respec looked for, and what
// every plan holds to: the build unchanged by looking, points no more than asked, passives waiting for a condition kept,
// the floors held, an order Path of Building's own tree takes a passive at a time, the numbers it said once applied, and one
// Undo taking it all back.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

const MODULE: &str = r#"return function(s)
	local ops = { }
	function ops.read()
		local b = s.build()
		local out = b.calcsTab.mainOutput
		local alloc = { }
		for id, node in pairs(b.spec.allocNodes) do
			alloc[#alloc + 1] = id .. ":" .. (node.allocMode or 0) .. ":" .. (node.isAttribute and node.dn or "")
		end
		table.sort(alloc)
		local stats = { }
		for _, k in ipairs({ "FullDPS", "CombinedDPS", "TotalEHP", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
			"Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "LifeUnreserved", "ManaUnreserved", "SpiritUnreserved" }) do
			stats[k] = tonumber(out[k])
		end
		stats.MinionDPS = out.Minion and out.Minion.CombinedDPS
		return { alloc = alloc, stats = stats }
	end
	-- the plan by POB's own refund and allocation, a passive at a time: each refund takes only itself with it, each passive
	-- taken is one point away
	function ops.walk(a)
		local sp = s.build().spec
		for _, id in ipairs(a.remove) do
			local node = sp.nodes[id]
			local depends = 0
			for _, d in ipairs(node.depends) do
				depends = depends + (d.alloc and 1 or 0)
			end
			assert(node.alloc and depends == 1, "refunding " .. id .. " takes " .. depends)
			sp:DeallocNode(node)
			assert(not node.alloc, "not refunded: " .. id)
		end
		for _, e in ipairs(a.add) do
			local node = sp.nodes[e.id]
			assert(not node.alloc and node.path, "no way to " .. e.id)
			if sp.allocMode ~= nil then
				sp.allocMode = e.set
				sp.attributeIndex = e.attribute or sp.attributeIndex
			end
			local before = 0
			for _ in pairs(sp.allocNodes) do before = before + 1 end
			sp:AllocNode(node)
			local after = 0
			for _ in pairs(sp.allocNodes) do after = after + 1 end
			assert(node.alloc and after == before + 1, "taking " .. e.id .. " takes " .. (after - before))
		end
		s.build().buildFlag = true
		return { }
	end
	return ops
end"#;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

pub fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

/// Path of Building of `var`'s folder started; false without one.
pub fn ready(var: &str) -> bool {
    let Some(dir) = std::env::var_os(var) else {
        eprintln!("skipped: no {var}");
        return false;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let answer = register("respectest".into(), MODULE.into());
    assert!(!answer.contains("err"), "{answer}");
    true
}

fn open(game: &str, build: &str) {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus").join(game).join(format!("{build}.xml"));
    call("open", json!({ "xml": std::fs::read_to_string(file).unwrap(), "name": build }));
    call("settle", json!({}));
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-6 * a.abs().max(b.abs()).max(1.0)
}

/// Looks for a respec to the end: its last answer.
pub fn search(args: Value) -> Value {
    let r = call("respec.start", args);
    assert!(r.get("noDamage").is_none(), "{r}");
    loop {
        let r = call("respec.step", json!({}));
        assert!(r.get("stale").is_none(), "{r}");
        if r["done"] == true {
            return r;
        }
        // POB answers other requests between steps
        call("summary", json!({}));
    }
}

/// `build` respecced for `goal` within a number of calculations (not a time, so any machine finds the same), all of the
/// above held to; the answer.
pub fn respec(game: &str, build: &str, goal: &str, points: usize, calculations: u32) -> Value {
    open(game, build);
    let state = || (call("respectest.read", json!({})), call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})));
    let before = state();
    let r = search(json!({ "goal": goal, "points": points, "seconds": 300, "calculations": calculations }));
    call("settle", json!({}));
    assert!(state() == before, "{build}: looking changed the build");

    let waiting: Vec<u64> = r["waiting"].as_array().unwrap().iter().map(|w| w["id"].as_u64().unwrap()).collect();
    println!("{build} {goal}: {} calculations, complete {}, waiting {}, unknown {}", r["evaluations"], r["complete"], r["waiting"], r["unknown"].as_array().unwrap().len());
    let plan = &r["plan"];
    if plan.is_null() {
        println!("  nothing found");
        return r;
    }
    let names = |k: &str| plan[k].as_array().unwrap().iter().map(|n| format!("{}{}", n["name"].as_str().unwrap(), if n["set"] == 0 { String::new() } else { format!(" ({})", n["set"]) })).collect::<Vec<_>>().join(", ");
    println!("  - {}\n  + {}\n  dps {}% ehp {}% free {} sets {}", names("remove"), names("add"), plan["dps"]["pct"], plan["ehp"]["pct"], plan["free"], plan["sets"]);
    let (remove, add) = (plan["remove"].as_array().unwrap(), plan["add"].as_array().unwrap());
    assert!(!remove.is_empty() && remove.len() <= points && add.len() <= remove.len(), "{plan}");
    for n in remove {
        assert!(!waiting.contains(&n["id"].as_u64().unwrap()), "{build}: refunds {n}, which waits for a condition");
    }
    // each weapon set spends its own points
    for set in 0..=3 {
        let count = |list: &[Value]| list.iter().filter(|n| n["set"] == set).count();
        assert!(set == 0 || count(add) <= count(remove), "{plan}");
    }
    let (dps, ehp) = (num(&plan["dps"]["pct"]), num(&plan["ehp"]["pct"]));
    let (least_dps, least_ehp) = match goal {
        "dps" => (0.0, -2.0),
        "ehp" => (-2.0, 0.0),
        _ => (-0.001, -0.001),
    };
    assert!(dps >= least_dps && ehp >= least_ehp, "{build} {goal}: {dps} {ehp}");
    for s in plan["sets"].as_array().unwrap() {
        let floor = if goal == "no_loss" { -0.001 } else { -2.0 };
        assert!(num(&s["dps"]["pct"]) >= floor && num(&s["ehp"]["pct"]) >= floor, "{s}");
    }

    // the numbers it said, and the floors, once applied as one change
    let ids: Vec<Value> = remove.iter().map(|n| n["id"].clone()).collect();
    let done = call("respec.apply", json!({ "remove": ids, "add": add }));
    assert_eq!(done["done"], true, "{done}");
    call("settle", json!({}));
    let after = call("respectest.read", json!({}));
    let (was, is) = (&before.0["stats"], &after["stats"]);
    let dps_stat = if plan["minion"] == true { "MinionDPS" } else if plan["full"] == true { "FullDPS" } else { "CombinedDPS" };
    assert!(close(num(&was[dps_stat]), num(&plan["dps"]["before"])), "{build}: {} {}", was[dps_stat], plan["dps"]);
    assert!(close(num(&is[dps_stat]), num(&plan["dps"]["after"])), "{build}: {} {}", is[dps_stat], plan["dps"]);
    assert!(close(num(&is["TotalEHP"]), num(&plan["ehp"]["after"])), "{build}: {} {}", is["TotalEHP"], plan["ehp"]);
    for k in ["FireResist", "ColdResist", "LightningResist", "ChaosResist"] {
        assert!(num(&is[k]) >= num(&was[k]) - 1e-6, "{build}: {k} {} -> {}", was[k], is[k]);
    }
    for k in ["LifeUnreserved", "ManaUnreserved", "SpiritUnreserved"] {
        assert!(num(&is[k]) >= num(&was[k]).min(0.0) - 1e-6, "{build}: {k} {} -> {}", was[k], is[k]);
    }
    for k in ["Str", "Dex", "Int"] {
        let short = |s: &Value| (num(&s[format!("Req{k}")]) - num(&s[k])).max(0.0);
        assert!(short(is) <= short(was) + 1e-6, "{build}: {k} {was} -> {is}");
    }
    let set = |v: &Value| v["alloc"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().to_string()).collect::<BTreeSet<_>>();
    assert_eq!(set(&after).len() + remove.len(), set(&before.0).len() + add.len(), "{build}");

    // one Undo takes all of it back
    call("undo", json!({}));
    call("settle", json!({}));
    let undone = call("respectest.read", json!({}));
    assert_eq!(set(&undone), set(&before.0), "{build}: undone");

    // the same by POB's own refunds and allocations, a passive at a time in the order given
    call("respectest.walk", json!({ "remove": ids, "add": add }));
    call("settle", json!({}));
    assert_eq!(set(&call("respectest.read", json!({}))), set(&after), "{build}: taken one by one");
    r
}
