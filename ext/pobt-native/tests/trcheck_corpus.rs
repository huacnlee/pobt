// The translation check over a folder of builds: every build of TR_BUILDS opened in turn on the Path of Building of
// POB_DIR, its text read as the build editor's translation check reads it (src/trcheck.ts `buildTexts`: the items'
// names and tooltips, the tree's passives, the skills' gems and tooltips, the configuration, the Calcs tab, the
// sidebar), and the lines the dictionary of TR_LANGUAGE (zh-rCN by default) has no translation for written to TR_OUT
// as JSON: `{ "<build>": ["<line>", ...] }`, each line once, under the first build that has it. Skipped without
// POB_DIR and TR_BUILDS; it is a tool, not a check:
//   POB_DIR=... TR_BUILDS=".../Builds" TR_OUT=missing.json cargo test --release --test trcheck_corpus -- --nocapture
use pobt_native::host::service::{request, start, status};
use pobt_native::translate::Dictionary;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

/// An operation's answer, or None when it failed (a page a build has not, a node gone).
fn call(op: &str, args: Value) -> Option<Value> {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).ok()?;
    if v.get("err").is_some() { None } else { Some(v["ok"].clone()) }
}

/// POB's colour codes ("^7", "^xFFFFFF") taken out.
fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '^' {
            match chars.peek() {
                Some(d) if d.is_ascii_digit() => {
                    chars.next();
                    continue;
                }
                Some('x') | Some('X') => {
                    let rest: String = chars.clone().skip(1).take(6).collect();
                    if rest.len() == 6 && rest.chars().all(|h| h.is_ascii_hexdigit()) {
                        for _ in 0..7 {
                            chars.next();
                        }
                        continue;
                    }
                }
                _ => {}
            }
        }
        out.push(c);
    }
    out.trim().to_string()
}

/// A unique's flavour text and POB's tips, which are no game words to translate (trcheck.ts NOT_GAME).
fn not_game(text: &str) -> bool {
    let t = text.trim_start().to_ascii_lowercase();
    t.starts_with("^xaf6025") || t.starts_with("^x80a080")
}

#[derive(Default)]
struct Texts(Vec<String>);

impl Texts {
    fn add(&mut self, text: Option<&str>) {
        for line in text.unwrap_or("").split('\n') {
            if !plain(line).is_empty() {
                self.0.push(line.trim().to_string());
            }
        }
    }
    fn label(&mut self, text: Option<&str>) {
        let p = plain(text.unwrap_or(""));
        let p = p.trim_end_matches(':').trim_end().to_string();
        self.add(Some(&p));
    }
    fn lines(&mut self, v: Option<&Value>) {
        for line in v.and_then(Value::as_array).into_iter().flatten() {
            if let Some(t) = line["text"].as_str() {
                if !not_game(t) {
                    self.add(Some(t));
                }
            }
        }
    }
}

/// The open build's text, as trcheck.ts `buildTexts` reads it.
fn build_texts() -> Vec<String> {
    let mut out = Texts::default();
    let s = |v: &Value, k: &str| v[k].as_str().map(str::to_string);

    if let Some(items) = call("items.read", json!({})) {
        for item in items["items"].as_array().into_iter().flatten() {
            out.add(s(item, "title").as_deref());
            out.add(s(item, "name").as_deref());
            out.add(s(item, "base").as_deref());
            if let Some(id) = item["id"].as_i64() {
                out.lines(call("items.tooltip", json!({ "id": id })).as_ref().map(|t| &t["lines"]));
            }
        }
        for slot in items["slots"].as_array().into_iter().flatten() {
            out.label(s(slot, "label").as_deref());
        }
    }

    if let Some(tree) = call("tree.read", json!({})) {
        out.add(s(&tree, "className").as_deref());
        out.add(s(&tree, "ascendancyName").as_deref());
        let mut ids: Vec<i64> = ["alloc", "granted"].iter().flat_map(|k| tree[*k].as_array().cloned().unwrap_or_default()).filter_map(|v| v.as_i64()).collect();
        ids.sort();
        ids.dedup();
        for id in ids {
            out.lines(call("tree.node", json!({ "id": id })).as_ref().map(|n| &n["lines"]));
        }
    }

    let first = call("skills.read", json!({ "group": 1 }));
    let count = first.as_ref().and_then(|v| v["groups"].as_array()).map_or(0, Vec::len);
    for group in 1..=count {
        let view = if group == 1 { first.clone() } else { call("skills.read", json!({ "group": group })) };
        let Some(view) = view else { continue };
        out.add(view["groups"][group - 1]["source"].as_str());
        out.label(view["detail"]["sourceNote"]["label"].as_str());
        for gem in view["detail"]["gems"].as_array().into_iter().flatten() {
            out.add(s(gem, "name").as_deref());
            out.add(s(gem, "errMsg").as_deref());
            out.lines(Some(&gem["tip"]));
        }
        out.lines(call("skills.tip", json!({ "what": "group", "group": group })).as_ref().map(|t| &t["lines"]));
    }

    if let Some(config) = call("config.read", json!({})) {
        for section in config["sections"].as_array().into_iter().flatten() {
            let rows: Vec<&Value> = section["rows"].as_array().into_iter().flatten().filter(|r| r["shown"] == true).collect();
            if !rows.is_empty() {
                out.add(section["name"].as_str());
            }
            for row in rows {
                out.label(row["label"].as_str());
                for item in row["control"]["items"].as_array().into_iter().flatten() {
                    out.add(item.as_str().map(plain).as_deref());
                }
                if let Some(var) = row["var"].as_str() {
                    out.lines(call("config.tooltip", json!({ "var": var })).as_ref().map(|t| &t["lines"]));
                }
            }
        }
    }

    if let Some(calcs) = call("calcs.read", json!({})) {
        for section in calcs["sections"].as_array().into_iter().flatten() {
            if section["enabled"] != true {
                continue;
            }
            for sub in section["subsections"].as_array().into_iter().flatten() {
                out.label(sub["label"].as_str());
                for row in sub["rows"].as_array().into_iter().flatten() {
                    out.label(row["label"].as_str());
                    for cell in row["cells"].as_array().into_iter().flatten() {
                        out.label(cell["text"].as_str());
                    }
                    for control in row["controls"].as_array().into_iter().flatten() {
                        out.label(control["label"].as_str());
                    }
                }
            }
        }
    }

    if let Some(sidebar) = call("sidebar", json!({})) {
        for line in sidebar["lines"].as_array().into_iter().flatten() {
            out.label(line["left"].as_str());
            out.label(line["right"].as_str());
        }
        for w in sidebar["warnings"].as_array().into_iter().flatten() {
            out.add(w.as_str());
        }
    }
    out.0
}

fn builds(dir: &Path, out: &mut Vec<PathBuf>) {
    let mut entries: Vec<_> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    entries.sort();
    for p in entries {
        if p.is_dir() {
            builds(&p, out);
        } else if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("xml")) {
            out.push(p);
        }
    }
}

#[test]
fn trcheck_corpus() {
    let (Some(pob), Some(folder)) = (std::env::var_os("POB_DIR"), std::env::var_os("TR_BUILDS")) else {
        eprintln!("skipped: no POB_DIR and TR_BUILDS");
        return;
    };
    let language = std::env::var("TR_LANGUAGE").unwrap_or_else(|_| "zh-rCN".into());
    let out_file = std::env::var("TR_OUT").unwrap_or_else(|_| "missing.json".into());
    let dict = Dictionary::load(&language);
    assert_eq!(start(PathBuf::from(pob)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let mut files = Vec::new();
    builds(Path::new(&folder), &mut files);
    let mut seen: HashSet<String> = HashSet::new();
    let mut report: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let total = files.len();
    for (i, file) in files.iter().enumerate() {
        let name = file.strip_prefix(&folder).unwrap_or(file).display().to_string();
        let Ok(xml) = std::fs::read_to_string(file) else { continue };
        if call("open", json!({ "xml": xml })).is_none() {
            eprintln!("[{}/{total}] {name}: POB did not open it", i + 1);
            continue;
        }
        call("settle", json!({}));
        let texts = build_texts();
        let missing: Vec<String> = dict.missing(&texts).into_iter().map(|t| plain(t)).filter(|t| seen.insert(t.clone())).collect();
        eprintln!("[{}/{total}] {name}: {} lines, {} new missing", i + 1, texts.len(), missing.len());
        if !missing.is_empty() {
            report.insert(name, missing);
        }
        std::fs::write(&out_file, serde_json::to_string_pretty(&report).unwrap()).unwrap();
    }
    eprintln!("{} lines missing, written to {out_file}", report.values().map(Vec::len).sum::<usize>());
}
