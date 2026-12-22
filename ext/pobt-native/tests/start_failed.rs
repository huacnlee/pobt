// A Path of Building whose main script fails to load still runs (its window would show why): the service says it
// failed, with POB's reason, rather than ready (service.lua `init`, host/service.rs `boot`). POB's own files beside a
// main script that fails, in a folder of their own (its top folder, `lua/`, `Modules/` and `Classes/`): skipped without POB_DIR.
use pobt_native::host::service::{start, status};
use std::path::PathBuf;

#[test]
fn a_pob_whose_main_script_fails() {
    let Some(pob) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let dir = std::env::temp_dir().join(format!("pobt-start-failed-{}", std::process::id()));
    std::fs::create_dir_all(dir.join("Modules")).unwrap();
    // POB's top folder, its Lua libraries (`lua/`: xml, dkjson, …), modules and classes: what Launch.lua and the service read
    // before the main script has made anything
    fn copy(from: &std::path::Path, to: &std::path::Path, deep: bool) {
        std::fs::create_dir_all(to).unwrap();
        for entry in std::fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            if entry.file_type().unwrap().is_file() {
                std::fs::copy(entry.path(), to.join(entry.file_name())).unwrap();
            } else if deep {
                copy(&entry.path(), &to.join(entry.file_name()), true);
            }
        }
    }
    let pob = PathBuf::from(pob);
    copy(&pob, &dir, false);
    copy(&pob.join("lua"), &dir.join("lua"), true);
    copy(&pob.join("Modules"), &dir.join("Modules"), true);
    copy(&pob.join("Classes"), &dir.join("Classes"), true);
    std::fs::write(dir.join("Modules/Main.lua"), "error(\"POBT's test: no main script\")\n").unwrap();

    assert_eq!(start(dir.clone()), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let s: serde_json::Value = serde_json::from_str(&status()).unwrap();
    println!("{s}");
    assert_eq!(s["state"], "failed", "{s}");
    let error = s["error"].as_str().unwrap();
    assert!(error.contains("Path of Building did not start") && error.contains("no main script"), "{error}");
    let _ = std::fs::remove_dir_all(PathBuf::from(&dir));
}
