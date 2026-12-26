// What holds whatever the build is, on every build of the golden corpora on a real Path of Building (POB_DIR, POB2_DIR;
// a game without its folder is skipped): a build saved twice is the same, one saved and opened again calculates the same,
// and any change undone, in one step, leaves the build and every number of POB's as they were.
// `INVARIANTS_GAME=poe1` or `poe2` runs one game, `INVARIANTS_PART=0/2` the first of two parts of its builds.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const PROBE: &str = r#"return function(s)
	local ops = { }
	-- every number POB calculated, the minion's too
	function ops.stats()
		local out = { }
		local function put(prefix, t, depth)
			for k, v in pairs(t) do
				if type(k) == "string" then
					if type(v) == "number" then
						out[prefix .. k] = v ~= v and "nan" or (v == math.huge or v == -math.huge) and tostring(v) or v
					elseif type(v) == "table" and depth < 2 and (k == "Minion" or k == "MainHand" or k == "OffHand") then
						put(prefix .. k .. ".", v, depth + 1)
					end
				end
			end
		end
		put("", s.build().calcsTab.mainOutput, 0)
		return out
	end
	-- whether POB still reads its uniques, a little in each frame: an item's required level is by them
	function ops.reading()
		return { on = main.uniqueDB and main.uniqueDB.loading and true or false }
	end
	-- calculates the build again
	function ops.again()
		s.build().buildFlag = true
		return { }
	end
	-- takes off what the slot holds, as the Items tab's slot does
	function ops.takeOff(a)
		local t = s.build().itemsTab
		for _, slot in ipairs(t.orderedSlots) do
			if slot.selItemId ~= 0 and not slot.nodeId and slot:IsShown() then
				slot:SetSelItemId(0)
				t:PopulateSlots()
				t:AddUndoState()
				s.build().buildFlag = true
				return { slot = slot.slotName }
			end
		end
		return { }
	end
	return ops
end"#;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn ask(op: &str, args: Value) -> Result<Value, String> {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).map_err(|_| answer.clone())?;
    match v.get("err") {
        Some(e) => Err(format!("{op}: {}", e.as_str().unwrap_or("").lines().next().unwrap_or(""))),
        None => Ok(v["ok"].clone()),
    }
}

fn call(op: &str, args: Value) -> Value {
    ask(op, args).unwrap()
}

type Stats = BTreeMap<String, Value>;

struct State {
    stats: Stats,
    xml: Vec<String>,
}

fn stats() -> Stats {
    call("settle", json!({}));
    serde_json::from_value(call("probe.stats", json!({}))).unwrap()
}

/// The build as saved, without the numbers POB writes of it, and its order where POB has none.
fn xml() -> (String, Vec<String>) {
    let raw = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    let mut lines: Vec<String> = raw.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty() && !l.starts_with("<PlayerStat") && !l.starts_with("<MinionStat") && !l.starts_with("<FullDPSSkill")).collect();
    for l in &mut lines {
        if let Some((head, rest)) = l.split_once(" nodes=\"").map(|(h, r)| (h.to_string(), r.to_string())) {
            let (nodes, tail) = rest.split_once('"').unwrap();
            let mut nodes: Vec<&str> = nodes.split(',').collect();
            nodes.sort();
            *l = format!("{head} nodes=\"{}\"{tail}", nodes.join(","));
        }
    }
    // a skill granted with nothing chosen for it, as POB made it or as it reads it back
    for l in &mut lines {
        *l = l.replace(" socketFilterDistance=\"0\"", "");
        if l.starts_with("<Skill ") || l.starts_with("<Gem ") {
            *l = l.trim_end_matches(['/', '>']).split(' ').filter(|a| !["\"nil\"", "\"false\"", "\"1\""].iter().any(|v| a.trim_end_matches(['/', '>']).ends_with(v))).collect::<Vec<_>>().join(" ");
        }
    }
    // and its masteries
    for l in &mut lines {
        if let Some((head, rest)) = l.split_once(" masteryEffects=\"{").map(|(h, r)| (h.to_string(), r.to_string())) {
            let (effects, tail) = rest.split_once("}\"").unwrap();
            let mut effects: Vec<&str> = effects.split("},{").collect();
            effects.sort();
            *l = format!("{head} masteryEffects=\"{}\"{tail}", effects.join(";"));
        }
    }
    lines.sort();
    (raw, lines)
}

fn state() -> State {
    let stats = stats();
    State { stats, xml: xml().1 }
}

fn moved(a: &Stats, b: &Stats) -> Vec<String> {
    let mut out = Vec::new();
    for k in a.keys().chain(b.keys().filter(|k| !a.contains_key(*k))) {
        let (x, y) = (a.get(k), b.get(k));
        let same = match (x.and_then(Value::as_f64), y.and_then(Value::as_f64)) {
            (Some(x), Some(y)) => (x - y).abs() <= 1e-9 * x.abs().max(y.abs()).max(1.0),
            _ => x == y,
        };
        if !same {
            out.push(format!("{k} {} -> {}", x.unwrap_or(&Value::Null), y.unwrap_or(&Value::Null)));
        }
    }
    out
}

fn lines_moved(a: &[String], b: &[String]) -> Vec<String> {
    let gone = a.iter().filter(|l| !b.contains(l)).map(|l| format!("- {l}"));
    let new = b.iter().filter(|l| !a.contains(l)).map(|l| format!("+ {l}"));
    let mut out: Vec<String> = gone.chain(new).collect();
    if out.is_empty() && a.len() != b.len() {
        // the same lines, some more often
        let times = |of: &[String], l: &String| of.iter().filter(|x| *x == l).count();
        let mut more: Vec<&String> = a.iter().filter(|l| times(a, l) != times(b, l)).collect();
        more.dedup();
        out.extend(more.iter().map(|l| format!("{} times -> {}: {l}", times(a, l), times(b, l))));
    }
    out
}

fn compare(what: &str, a: &State, b: &State, wrong: &mut Vec<String>) {
    let n = moved(&a.stats, &b.stats);
    if !n.is_empty() {
        wrong.push(format!("{what}: {} numbers moved: {}", n.len(), n.iter().take(4).cloned().collect::<Vec<_>>().join("; ")));
    }
    let l = lines_moved(&a.xml, &b.xml);
    if !l.is_empty() {
        wrong.push(format!("{what}: {} lines of the build: {}", l.len(), l.iter().take(4).cloned().collect::<Vec<_>>().join(" | ")));
    }
}

fn check(name: &str, text: &str) -> Vec<String> {
    let mut wrong = Vec::new();
    if let Err(e) = ask("open", json!({ "xml": text, "name": name })) {
        return vec![e];
    }
    // POB finishes some of what it read as it first calculates it (the skills items grant)
    call("probe.again", json!({}));
    call("settle", json!({}));
    let was = state();
    // calculated again, nothing changed
    call("probe.again", json!({}));
    compare("calculated again", &was, &state(), &mut wrong);
    // saved over and over
    for _ in 0..3 {
        xml();
    }
    call("probe.again", json!({}));
    let saved = state();
    compare("saved four times", &was, &saved, &mut wrong);

    // changes, each undone
    let undone = |what: &str, wrong: &mut Vec<String>, change: &mut dyn FnMut() -> bool| {
        let was = state();
        let before = call("history", json!({}))["undo"].as_u64().unwrap();
        if !change() {
            return;
        }
        call("settle", json!({}));
        let then = state();
        let steps = call("history", json!({}))["undo"].as_u64().unwrap() - before;
        if steps != 1 {
            wrong.push(format!("{what}: {steps} steps to undo"));
        }
        for _ in 0..steps {
            call("undo", json!({}));
            call("settle", json!({}));
        }
        compare(&format!("{what} undone"), &was, &state(), wrong);
        call("redo", json!({}));
        compare(&format!("{what} redone"), &then, &state(), wrong);
        call("undo", json!({}));
        compare(&format!("{what} undone twice"), &was, &state(), wrong);
    };
    undone("an item taken off", &mut wrong, &mut || call("probe.takeOff", json!({}))["slot"].is_string());
    undone("a passive taken away", &mut wrong, &mut || {
        let alloc = call("tree.read", json!({}))["alloc"].as_array().unwrap().clone();
        alloc.iter().rev().any(|id| ask("tree.click", json!({ "id": id })).is_ok_and(|r| r["done"] == true))
    });
    undone("a gem turned off", &mut wrong, &mut || {
        let group = call("sidebar", json!({}))["mainSocketGroup"]["sel"].as_u64().unwrap_or(1);
        ask("skills.setGemEnabled", json!({ "group": group, "gem": 1, "value": false })).is_ok()
    });

    // saved and opened again
    let was = state();
    let (raw, _) = xml();
    match ask("open", json!({ "xml": raw, "name": name })) {
        Err(e) => wrong.push(format!("opened again: {e}")),
        Ok(_) => compare("opened again", &was, &state(), &mut wrong),
    }
    wrong
}

fn game(name: &str, dir: PathBuf) {
    let corpus = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus").join(name);
    let mut builds: Vec<PathBuf> = std::fs::read_dir(corpus).unwrap().map(|f| f.unwrap().path()).filter(|p| p.extension().is_some_and(|e| e == "xml")).collect();
    builds.sort();
    if let Some((i, n)) = std::env::var("INVARIANTS_PART").ok().and_then(|p| p.split_once('/').map(|(i, n)| (i.parse::<usize>().unwrap(), n.parse::<usize>().unwrap()))) {
        builds = builds.into_iter().enumerate().filter(|(k, _)| k % n == i).map(|(_, b)| b).collect();
    }
    register("probe".into(), PROBE.into());
    assert_eq!(start(dir), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    for _ in 0..200 {
        if call("probe.reading", json!({}))["on"] != true {
            break;
        }
        call("settle", json!({}));
    }
    let mut wrong = 0;
    for b in &builds {
        let label = b.file_stem().unwrap().to_str().unwrap();
        for w in check(label, &std::fs::read_to_string(b).unwrap()) {
            println!("WRONG {name} {label}: {w}");
            wrong += 1;
        }
    }
    assert_eq!(wrong, 0, "{wrong} of what must hold does not, on {} builds", builds.len());
}

#[test]
fn invariants() {
    let only = std::env::var("INVARIANTS_GAME").unwrap_or_default();
    for (name, var) in [("poe1", "POB_DIR"), ("poe2", "POB2_DIR")] {
        if !only.is_empty() && only != name {
            continue;
        }
        match std::env::var_os(var) {
            Some(dir) => game(name, dir.into()),
            None => eprintln!("skipped {name}: no {var}"),
        }
    }
}
