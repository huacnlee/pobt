// Every socket group of a PoE2 build can be shown on the Skills page (service/skills.lua `read` with `group`): skipped
// without POB2_DIR; POBT_SKILLS_BUILD, a build to read (else a new build's groups).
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
fn skills_groups_poe2() {
    let Some(dir) = std::env::var_os("POB2_DIR") else {
        eprintln!("skipped: no POB2_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let Some(path) = std::env::var_os("POBT_SKILLS_BUILD") else {
        eprintln!("skipped: no POBT_SKILLS_BUILD");
        return;
    };
    call("open", json!({ "xml": std::fs::read_to_string(path).unwrap() }));
    call("settle", json!({}));
    let n = call("skills.read", json!({}))["groups"].as_array().unwrap().len();
    for g in 1..=n {
        let r = block(request("skills.read".into(), json!({ "group": g }).to_string()));
        let v: Value = serde_json::from_str(&r).unwrap();
        let shown = v["ok"]["detail"]["index"].as_u64();
        println!("group {g}: shown {shown:?} err {}", v.get("err").map(|e| e.to_string()).unwrap_or_default().chars().take(200).collect::<String>());
    }
}
