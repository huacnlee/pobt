// golden.rs: the builds of `tests/golden/corpus/<game>` opened on a real Path of Building through the service's own
// `open`, each one's main skill, POB's numbers and what the build editor shows of it kept in `tests/golden/<game>.json`
// (one build per line, the POB version that made it recorded). A run compares with that file: a number that moved by
// more than a millionth, a main skill or warning that changed, a build that no longer opens, one missing or new, fails
// it, with a report of what moved (`target/tmp/golden/<game>.txt`, and the run itself beside it as `<game>.json`).
// `GOLDEN_ACCEPT=1` writes the file anew instead. Skipped for a game without its POB (POB_DIR, POB2_DIR);
// `GOLDEN_GAME=poe1` or `poe2` runs only that one. `bun scripts/golden.mjs` runs it.
//
// What moves the numbers is an update of POB (users run whichever they have, and it updates itself) or POBT's own
// glue: opening, converting a build of another game version, choosing the main skill, the service's operations.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

/// A number differs when it moved by more than this, relative to the larger of the two (and at least 1).
const TOLERANCE: f64 = 1e-6;

/// POB's output kept for each build (calcsTab.mainOutput): what it costs to run, its damage, its defences.
const STATS: &[&str] = &[
    "Life", "Mana", "EnergyShield", "Spirit", "Ward", "Armour", "Evasion", "TotalEHP", "PhysicalMaximumHitTaken",
    "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken", "FireResist",
    "ColdResist", "LightningResist", "ChaosResist", "BlockChance", "SpellBlockChance", "SpellSuppressionChance",
    "LifeRegenRecovery", "ManaRegenRecovery", "EnergyShieldRegenRecovery", "LifeUnreserved", "ManaUnreserved", "Str",
    "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "MovementSpeedMod", "EffectiveMovementSpeedMod", "AverageHit",
    "AverageDamage", "Speed", "HitChance", "CritChance", "CritMultiplier", "TotalDPS", "CombinedDPS", "FullDPS",
    "TotalDotDPS", "BleedDPS", "IgniteDPS", "PoisonDPS", "ImpaleDPS", "ManaCost", "LifeCost",
];
/// A minion's, under `Minion.`.
const MINION_STATS: &[&str] = &["Life", "EnergyShield", "TotalDPS", "CombinedDPS", "AverageHit", "Speed"];

/// The module of the run's own reads (`golden.read`), registered as any page's: it depends on no page module another
/// change may be reworking, only on POB's build.
const MODULE: &str = r#"return function(s)
	local ops = { }
	function ops.read(a)
		local b = s.build()
		local out = assert(b.calcsTab and b.calcsTab.mainOutput, "no build is calculated")
		local stats = { }
		local function put(prefix, t, keys)
			for _, k in ipairs(keys) do
				local v = t[k]
				if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then
					stats[prefix .. k] = v
				end
			end
		end
		put("", out, a.stats)
		if type(out.Minion) == "table" then
			put("Minion.", out.Minion, a.minion)
		end
		-- the main skill as the sidebar picks it: its socket group, the skill of it, the skill's part
		local c = b.controls
		local function chosen(control)
			local item = control and (control.IsShown == nil or control:IsShown()) and control.list and control.list[control.selIndex]
			return type(item) == "table" and (item.label or item.val and tostring(item.val)) or item or nil
		end
		local group = b.skillsTab.socketGroupList[b.mainSocketGroup]
		local skill = { group and group.displayLabel or s.json.null }
		for _, name in ipairs({ "mainSkill", "mainSkillPart", "mainSkillMinion", "mainSkillMinionSkill" }) do
			local v = chosen(c[name])
			if v then
				skill[#skill + 1] = tostring(v)
			end
		end
		return { skill = table.concat(skill, " / "), stats = stats }
	end
	return ops
end"#;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

/// The answer of `op`: its `ok`, or its `err` as an error.
fn call(op: &str, args: Value) -> Result<Value, String> {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).map_err(|_| format!("{op}: {answer}"))?;
    match v.get("err") {
        Some(e) => Err(format!("{op}: {}", e.as_str().map_or_else(|| e.to_string(), str::to_string))),
        None => Ok(v["ok"].clone()),
    }
}

/// POB's version, as its manifest names it.
fn pob_version(dir: &Path) -> String {
    let manifest = std::fs::read_to_string(dir.join("manifest.xml")).unwrap_or_default();
    manifest
        .split("<Version ")
        .nth(1)
        .and_then(|v| v.split("number=\"").nth(1))
        .and_then(|v| v.split('"').next())
        .unwrap_or("")
        .to_string()
}

/// What a baseline says of the POB that made it: its version, and what `scripts/fetch-pob.mjs` was given to fetch it
/// (its `fetched.txt`) when that is a version POB did not release, which CI could not find by its number.
fn pob_made(dir: &Path) -> Value {
    let mut pob = json!({ "version": pob_version(dir) });
    if let Ok(fetched) = std::fs::read_to_string(dir.join("fetched.txt")) {
        pob["fetched"] = json!(fetched.trim());
    }
    pob
}

/// That, for a report: the version, and what was fetched when the version alone does not say.
fn pob_name(pob: &Value) -> String {
    let version = pob["version"].as_str().unwrap_or("none");
    pob["fetched"].as_str().map_or_else(|| version.to_string(), |fetched| format!("{version} ({fetched})"))
}

/// One build of the corpus as POB opened it, or why it did not.
fn record(xml: &str, id: &str) -> Value {
    let summary = match call("open", json!({ "xml": xml, "name": id })) {
        Ok(s) => s,
        Err(e) => return json!({ "error": e }),
    };
    let mut entry = json!({
        "class": summary["className"],
        "ascendancy": summary["ascendClassName"],
        "level": summary["level"],
        "points": [summary["pointsUsed"], summary["ascUsed"]],
    });
    match call("golden.read", json!({ "stats": STATS, "minion": MINION_STATS })) {
        Ok(r) => {
            entry["skill"] = r["skill"].clone();
            entry["stats"] = r["stats"].clone();
        }
        Err(e) => entry["error"] = json!(e),
    }
    // what the build editor shows besides: POB's sidebar warnings (sorted: POB gathers them in no set order), and the
    // Overview's headline and hints
    match call("sidebar", json!({})) {
        Ok(s) => {
            let mut warnings: Vec<String> =
                s["warnings"].as_array().into_iter().flatten().map(|w| w.as_str().unwrap_or("").to_string()).collect();
            warnings.sort();
            entry["warnings"] = json!(warnings);
        }
        Err(e) => entry["warnings"] = json!(e),
    }
    match call("overview.read", json!({})) {
        Ok(o) => {
            let headline: Vec<Value> = o["headline"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|h| json!(format!("{}: {}", h["label"].as_str().unwrap_or(""), h["value"].as_str().unwrap_or(""))))
                .collect();
            let hints: Vec<Value> = o["hints"].as_array().into_iter().flatten().map(|h| h["kind"].clone()).collect();
            entry["overview"] = json!({ "headline": headline, "hints": hints });
        }
        Err(e) => entry["overview"] = json!(e),
    }
    entry
}

/// The file: what made it, then one build per line, so a new one reads as a diff.
fn write(path: &Path, game: &str, pob: &Value, builds: &BTreeMap<String, Value>) {
    let mut text = format!(
        "{{\n\"game\": {},\n\"pob\": {pob},\n\"tolerance\": {TOLERANCE:e},\n\"builds\": {{\n",
        json!(game)
    );
    for (i, (id, b)) in builds.iter().enumerate() {
        text.push_str(&format!("{}: {b}{}\n", json!(id), if i + 1 < builds.len() { "," } else { "" }));
    }
    text.push_str("}\n}\n");
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, text).unwrap();
}

fn close(x: f64, y: f64) -> bool {
    (x - y).abs() <= TOLERANCE * x.abs().max(y.abs()).max(1.0)
}

fn percent(x: f64, y: f64) -> String {
    if x == 0.0 { "new".into() } else { format!("{:+.2}%", (y - x) / x.abs() * 100.0) }
}

/// What differs between the baseline's builds and this run's, as a report; empty when nothing does.
fn compare(base: &Map<String, Value>, now: &BTreeMap<String, Value>) -> Vec<String> {
    let mut lines = Vec::new();
    let mut per_stat: BTreeMap<String, (usize, f64)> = BTreeMap::new();
    let mut moved: Vec<(f64, String)> = Vec::new();
    for (id, after) in now {
        let Some(before) = base.get(id) else {
            lines.push(format!("added (not in the baseline): {id}"));
            continue;
        };
        if let Some(e) = after.get("error") {
            if before.get("error") != Some(e) {
                // its first line: the whole of it, POB's stack too, is in the run's file
                lines.push(format!("{id}: did not open: {}", e.as_str().unwrap_or("").lines().next().unwrap_or("")));
            }
            continue;
        }
        if let Some(e) = before.get("error") {
            lines.push(format!("{id}: opens now; the baseline has {e}"));
            continue;
        }
        for key in ["class", "ascendancy", "level", "points", "skill", "warnings", "overview"] {
            if before[key] != after[key] {
                lines.push(format!("{id}: {key} {} -> {}", before[key], after[key]));
            }
        }
        let empty = Map::new();
        let (sa, sb) = (before["stats"].as_object().unwrap_or(&empty), after["stats"].as_object().unwrap_or(&empty));
        let keys: BTreeSet<&String> = sa.keys().chain(sb.keys()).collect();
        for k in keys {
            let (x, y) = (sa.get(k).and_then(Value::as_f64), sb.get(k).and_then(Value::as_f64));
            let (change, text) = match (x, y) {
                (Some(x), Some(y)) if close(x, y) => continue,
                (Some(x), Some(y)) => ((y - x).abs() / x.abs().max(1e-9), format!("{x} -> {y} ({})", percent(x, y))),
                (x, y) => (f64::INFINITY, format!("{} -> {}", json!(x), json!(y))),
            };
            let e = per_stat.entry(k.clone()).or_insert((0, 0.0));
            e.0 += 1;
            e.1 = e.1.max(change);
            moved.push((change, format!("{id}: {k} {text}")));
        }
    }
    for id in base.keys().filter(|id| !now.contains_key(*id)) {
        lines.push(format!("missing (in the baseline, not in the corpus): {id}"));
    }
    if !per_stat.is_empty() {
        lines.push(String::new());
        lines.push("Each stat's largest change:".into());
        for (k, (n, max)) in &per_stat {
            let max = if max.is_finite() { format!("{:.4}%", max * 100.0) } else { "appeared or went".into() };
            lines.push(format!("  {k}: {n} build(s), at most {max}"));
        }
        lines.push(String::new());
        lines.push("The values that moved, largest first:".into());
        moved.sort_by(|p, q| q.0.total_cmp(&p.0));
        lines.extend(moved.into_iter().map(|(_, t)| format!("  {t}")));
    }
    lines
}

/// The corpus of `game`: each `.xml` by its name without the extension.
fn corpus(game: &str) -> Vec<(String, String)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus").join(game);
    let mut out: Vec<(String, String)> = std::fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .filter_map(|e| {
            let p = e.ok()?.path();
            if p.extension()? != "xml" {
                return None;
            }
            Some((p.file_stem()?.to_str()?.to_string(), std::fs::read_to_string(&p).ok()?))
        })
        .collect();
    out.sort();
    out
}

/// Runs `game`'s corpus on the POB in `dir`: the baseline written anew (`accept`), or compared with; the report, if
/// anything differs.
fn run(game: &str, dir: PathBuf, accept: bool) -> Option<String> {
    let pob = pob_made(&dir);
    let name = pob_name(&pob);
    assert_eq!(start(dir.clone()), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert!(status().contains("\"ready\""), "{}", status());
    assert_eq!(register("golden".into(), MODULE.into()), "");

    let started = Instant::now();
    let builds: BTreeMap<String, Value> = corpus(game).into_iter().map(|(id, xml)| (id.clone(), record(&xml, &id))).collect();
    let seconds = started.elapsed().as_secs_f64();
    let errors = builds.values().filter(|b| b.get("error").is_some()).count();
    eprintln!("{game}: {} builds on Path of Building {name} in {seconds:.1} s, {errors} did not open", builds.len());

    let baseline = Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("tests/golden/{game}.json"));
    let out = Path::new(env!("CARGO_TARGET_TMPDIR")).join("golden");
    if accept {
        write(&baseline, game, &pob, &builds);
        eprintln!("{game}: written {}", baseline.display());
        return None;
    }
    write(&out.join(format!("{game}.json")), game, &pob, &builds);
    let base: Value = std::fs::read_to_string(&baseline)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| json!({ "pob": {}, "builds": {} }));
    let diff = compare(base["builds"].as_object().unwrap_or(&Map::new()), &builds);
    let made = pob_name(&base["pob"]);
    let mut report = vec![format!(
        "{game}: {} builds on Path of Building {name}, the baseline's: {made}, {seconds:.1} s",
        builds.len()
    )];
    if diff.is_empty() {
        report.push("Nothing differs from the baseline.".into());
    } else {
        report.push(format!(
            "Differs from {} (GOLDEN_ACCEPT=1 to take this run as the baseline):",
            baseline.strip_prefix(env!("CARGO_MANIFEST_DIR")).unwrap_or(&baseline).display()
        ));
        report.push(String::new());
        report.extend(diff.iter().cloned());
    }
    let text = report.join("\n") + "\n";
    std::fs::write(out.join(format!("{game}.txt")), &text).unwrap();
    eprintln!("{text}");
    (!diff.is_empty()).then_some(text)
}

#[test]
fn golden() {
    let accept = std::env::var_os("GOLDEN_ACCEPT").is_some_and(|v| v != "0" && !v.is_empty());
    let only = std::env::var("GOLDEN_GAME").ok();
    let mut failed = Vec::new();
    for (game, var) in [("poe1", "POB_DIR"), ("poe2", "POB2_DIR")] {
        if only.as_deref().is_some_and(|g| g != game) {
            continue;
        }
        let Some(dir) = std::env::var_os(var) else {
            eprintln!("{game} skipped: no {var}");
            continue;
        };
        if let Some(report) = run(game, PathBuf::from(dir), accept) {
            failed.push(report);
        }
    }
    assert!(failed.is_empty(), "the golden builds differ:\n{}", failed.join("\n"));
}
