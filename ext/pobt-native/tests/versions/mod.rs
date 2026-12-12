// open_versions.rs and open_versions_poe2.rs: opening a build POB refuses, or one of another game version, on a real Path of Building (service.lua `ops.open`):
// skipped without POB_DIR (or POB2_DIR for Path of Exile 2's). A refused build answers with POB's reason, even as the
// first build a run opens; a build given as code or XML of another game version (poe.ninja's characters, an old code)
// opens converted, as POB's conversion popup's Convert does, and the build after it opens as ever.
use pobt_native::host::service::{request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn answer(op: &str, args: Value) -> Value {
    let a = block(request(op.into(), args.to_string()));
    serde_json::from_str(&a).unwrap_or_else(|_| panic!("{op}: {a}"))
}

pub fn versions(var: &str, root: &str, class: &str) {
    let Some(dir) = std::env::var_os(var) else {
        eprintln!("skipped: no {var}");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    // refused first: POB's reason, not a fault of POBT's
    let bad = answer("open", json!({ "xml": "<PathOfBuilding><Build" }));
    let err = bad["err"].as_str().unwrap_or_else(|| panic!("{bad}"));
    assert!(err.contains("did not open the build") && !err.contains("outputRevision"), "{err}");
    // no game version, as an old code: opened converted
    let old = format!(r#"<{root}><Build level="42" className="{class}" ascendClassName="None"/></{root}>"#);
    let o = answer("open", json!({ "xml": old, "name": "Old" }));
    assert_eq!(o["ok"]["level"], 42, "{o}");
    assert_eq!(o["ok"]["name"], "Old", "{o}");
    let o = answer("open", json!({ "xml": old.replace("<Build ", r#"<Build targetVersion="9_9" "#), "name": "Newer" }));
    assert_eq!(o["ok"]["name"], "Newer", "{o}");
}

