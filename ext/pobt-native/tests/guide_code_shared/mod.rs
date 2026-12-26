// What guide_code.rs and guide_code_poe2.rs share: each guide of a game, in both variants, made a build code by the
// guide's own code and opened by Path of Building.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::Command;

const MODULE: &str = r#"return function(s)
	local ops = { }
	function ops.read()
		local b = s.build()
		local gems, unknown = 0, { }
		for _, group in ipairs(b.skillsTab.socketGroupList) do
			-- a group with a source is a passive's skill, POB's own
			for _, gem in ipairs(group.source and { } or group.gemList) do
				gems = gems + 1
				if not gem.gemData then unknown[#unknown + 1] = gem.nameSpec end
			end
		end
		local used, asc, _, _, set1, set2 = b.spec:CountAllocNodes()
		return { gems = gems, unknown = table.concat(unknown, ", "), used = used, asc = asc, set1 = set1 or 0, set2 = set2 or 0,
			class = b.spec.curClassName, ascendancy = b.spec.curAscendClassName }
	end
	return ops
end"#;

// what the app copies, by the guide's own functions
const MAKE: &str = r#"
const { pobCode, pobLinks, pobXml, setsOf, takenBy } = await import("./src/leveling/core/guide-page.ts");
const { readdirSync, readFileSync } = await import("node:fs");
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const refs = json("src/leveling/data/builds-ref.json");
const out = [];
for (const f of readdirSync("src/leveling/builds").filter((f) => f.startsWith(process.env.GAME) && f.endsWith(".json"))) {
  const b = json("src/leveling/builds/" + f);
  for (const v of ["start", "rich"]) {
    const r = refs[b.game];
    const stages = b.stages.map((s) => {
      const { had, now } = takenBy(b, r.routes[b.id], s, v);
      const [one, two] = setsOf(r.routes[b.id], s, v);
      const sets = { set1: one.filter((n) => !two.includes(n)).length, set2: two.filter((n) => !one.includes(n)).length };
      // Path of Building takes none that nothing leads to: a jewel's, with no jewel in the code
      const apart = s.tree?.apart?.length ?? 0;
      return { title: s.name.en, ...sets, used: had.length + now.length + new Set([...one, ...two]).size + (r.routes[b.id].masteries[v][s.id]?.length ?? 0) - apart, asc: r.routes[b.id].ascended[s.id].length, gems: pobLinks(r, s, v).flatMap((l) => l.gems).length };
    });
    out.push({ id: b.id, variant: v, class: b.class, ascendancy: b.ascendancy, stages, code: pobCode(pobXml(b, r, v, b.stages.at(-1), (s) => s.name.en)) });
  }
}
console.log(JSON.stringify(out));
"#;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let a = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&a).unwrap_or_else(|_| panic!("{op}: {a}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

pub fn opened(dir: &str, game: &str) {
    let Some(pob) = std::env::var_os(dir) else {
        eprintln!("skipped: no {dir}");
        return;
    };
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let made = Command::new("bun").args(["-e", MAKE]).env("GAME", game).current_dir(root).output().expect("bun");
    assert!(made.status.success(), "{}", String::from_utf8_lossy(&made.stderr));
    let guides: Value = serde_json::from_slice(&made.stdout).unwrap();
    assert_eq!(start(PathBuf::from(pob)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    assert_eq!(register("guide".into(), MODULE.into()), "");
    for g in guides.as_array().unwrap() {
        let what = format!("{} {}", g["id"], g["variant"]);
        call("open", json!({ "code": g["code"], "name": "guide" }));
        call("settle", json!({}));
        for s in g["stages"].as_array().unwrap() {
            call("loadouts.switch", json!({ "name": s["title"] }));
            call("settle", json!({}));
            let r = call("guide.read", json!({}));
            assert_eq!(r["unknown"], "", "{what} {}", s["title"]);
            for k in ["gems", "used", "asc", "set1", "set2"] {
                assert_eq!(r[k], s[k], "{what} {}: {k}", s["title"]);
            }
            assert_eq!(r["class"], g["class"], "{what}");
            if s["asc"] != 0 {
                assert_eq!(r["ascendancy"], g["ascendancy"], "{what}");
            }
        }
    }
}
