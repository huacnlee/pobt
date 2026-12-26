// Both games' Path of Building at once, each finding its own files: the classic one of Path of Exile, the build editor's of
// Path of Exile 2 and an export, started together. A process has one working directory, and POB names its files from its
// own folder (folder.lua). Skipped without `POB_DIR` and `POB2_DIR`.
use pobt_native::host::{self, Shared, service::{register, request, start, status}};
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::atomic::Ordering,
    time::{Duration, Instant},
};

fn until(what: &str, mut done: impl FnMut() -> bool) {
    let begin = Instant::now();
    while !done() {
        assert!(begin.elapsed() < Duration::from_secs(120), "waited too long for {what}");
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// Which game's files a POB finds: its program, read as POB reads its own.
const WHOSE: &str = r#"(function()
    local out = ""
    for _, name in ipairs({ "Path of Building.exe", "Path of Building-PoE2.exe" }) do
        local f = io.open(name, "rb")
        if f then f:close() out = out .. name end
    end
    return out
end)()"#;

#[test]
fn each_finds_its_own_files() {
    let (Some(one), Some(two)) = (std::env::var_os("POB_DIR").map(PathBuf::from), std::env::var_os("POB2_DIR").map(PathBuf::from)) else {
        eprintln!("skipped: no POB_DIR or POB2_DIR");
        return;
    };
    let at = std::env::current_dir().unwrap();
    assert_eq!(register("whose".into(), format!("return function() return {{ exe = function() return {WHOSE} end }} end")), "");

    // all three loading at once
    let classic = Shared::new();
    let thread = host::start(one.clone(), classic.clone()).unwrap();
    assert_eq!(start(two.clone()), "");
    let export = std::thread::spawn(move || {
        let char = json!({
            "name": "Other", "class": "Witch", "level": 10, "league": "Standard", "equipment": [], "skills": [], "jewels": [],
            "passives": { "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": [] },
        });
        host::export(two, "Other".into(), char.to_string(), String::new(), String::new(), |_| {}).map(|out| out.xml)
    });
    until("the service", || !status().contains("\"loading\""));
    assert!(status().contains("\"ready\""), "{}", status());
    until("the classic one", || classic.loaded.load(Ordering::SeqCst) || classic.error.lock().unwrap().is_some());
    assert!(export.join().unwrap().unwrap().contains("<PathOfBuilding2>"));

    // each still at home, reading more of its files
    let ask = |op: &str| -> Value {
        let answer = tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(request(op.into(), "{}".into()));
        serde_json::from_str::<Value>(&answer).unwrap()
    };
    let opened = ask("new");
    assert!(opened.get("err").is_none(), "{opened}");
    assert_eq!(ask("whose.exe")["ok"], "Path of Building-PoE2.exe");
    classic.run_lua.lock().unwrap().push(format!("LoadModule('Data/Global') __sg.Report({WHOSE})"));
    until("the classic one's answer", || !classic.reports.lock().unwrap().is_empty() || classic.error.lock().unwrap().is_some());
    assert_eq!(*classic.error.lock().unwrap(), None);
    assert_eq!(*classic.reports.lock().unwrap(), ["Path of Building.exe"]);
    assert_eq!(std::env::current_dir().unwrap(), at);

    classic.quit.store(true, Ordering::SeqCst);
    until("the classic one to quit", || thread.is_finished());
}
