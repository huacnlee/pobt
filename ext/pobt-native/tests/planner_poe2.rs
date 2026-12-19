// PoE2's in-game build planner (service/overview.lua `planner`): skipped without POB2_DIR. The build as the planner
// loads it, for a new build and (POBT_PLANNER_BUILD) a build of the user's, never written to the game's folder here.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let a = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&a).unwrap_or_else(|_| panic!("{op}: {a}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

#[test]
fn planner_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("new", json!({}));
    let p = call("overview.planner", json!({ "preview": true }));
    let file: Value = serde_json::from_str(p["text"].as_str().unwrap()).unwrap();
    assert!(file["name"].is_string() && file.get("passives").is_some(), "{file}");
    if let Some(path) = std::env::var_os("POBT_PLANNER_BUILD") {
        call("open", json!({ "xml": std::fs::read_to_string(path).unwrap() }));
        call("settle", json!({}));
        let p = call("overview.planner", json!({ "preview": true }));
        let file: Value = serde_json::from_str(p["text"].as_str().unwrap()).unwrap();
        println!("skills {}", file["skills"]);
        assert!(!file["skills"].as_array().unwrap().is_empty(), "no skills");
    }
    // POBT_PLANNER_DIR: every build there exports (POB's exporter on each), or names the gems POB no longer knows
    // (an older build's: POB's exporter stops on them) and writes nothing
    if let Some(dir) = std::env::var_os("POBT_PLANNER_DIR") {
        let mut failed = vec![];
        let mut stack = vec![PathBuf::from(dir)];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() {
                    stack.push(p);
                } else if p.extension().is_some_and(|x| x == "xml") {
                    let Ok(xml) = std::fs::read_to_string(&p) else { continue };
                    if block(request("open".into(), json!({ "xml": xml }).to_string())).contains("\"err\"") {
                        continue;
                    }
                    call("settle", json!({}));
                    let r = block(request("overview.planner".into(), json!({ "preview": true }).to_string()));
                    if r.contains("\"err\"") {
                        failed.push(format!("{}: {}", p.display(), r.chars().take(300).collect::<String>()));
                    } else {
                        let v: Value = serde_json::from_str(&r).unwrap();
                        let ok = &v["ok"];
                        if let Some(u) = ok["unknown"].as_array() {
                            assert!(!u.is_empty() && ok.get("text").is_none(), "{ok}");
                            println!("UNKNOWN {}: {}", p.display(), Value::Array(u.clone()));
                        } else {
                            assert!(ok["text"].is_string(), "{ok}");
                        }
                    }
                }
            }
        }
        for f in &failed {
            println!("FAILED {f}");
        }
        assert!(failed.is_empty(), "{} builds do not export", failed.len());
    }
}
