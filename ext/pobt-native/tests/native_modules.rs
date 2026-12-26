// Path of Building's native modules (lcurl, lua-utf8, lzip, socket) load from its own folder, whatever that is called: under
// a user's name in Chinese, say, which the system's code page may not hold. folder.lua gives each its whole path in UTF-8;
// POB's lua51.dll makes it wide (`LoadLibraryW`), and what they link to is found by `SetDllDirectoryW`. In the build
// editor's POB, a sub script (as its update check) and an export, on a copy of `POB_DIR` and of `POB2_DIR` without their
// art: skipped without them. Windows only: elsewhere POBT has its own (modules.lua).
#![cfg(windows)]
use pobt_native::{host::{export, service::{register, request, start, status}}, settings::Game};
use serde_json::{Value, json};
use std::{
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap().flatten() {
        let (path, file) = (entry.path(), entry.file_name());
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if entry.file_type().unwrap().is_dir() {
            if file != "Update" && file != "Builds" {
                copy(&path, &to.join(file));
            }
        } else if !matches!(ext.as_str(), "png" | "zst" | "jpg" | "jpeg" | "webp" | "bin") && file != "Settings.xml" {
            std::fs::copy(&path, to.join(file)).unwrap();
        }
    }
}

/// Whether the module file at `path`, whole, is loaded in this process.
fn loaded(path: &Path) -> bool {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetModuleHandleW(name: *const u16) -> *mut std::ffi::c_void;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    !unsafe { GetModuleHandleW(wide.as_ptr()) }.is_null()
}

fn ask(op: &str) -> Value {
    let answer = tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(request(op.into(), "{}".into()));
    serde_json::from_str::<Value>(&answer).unwrap()
}

/// Each module loaded and used once; "" when all of them answer. `@ZIP@`: a zip there is, its path plain (POB's lzip ends
/// the process over one it cannot open, and takes its path as the system's code page has it).
const USE: &str = r#"
    local wrong = ""
    local function try(name, use)
        local ok, m = pcall(require, name)
        local used, why = false, m
        if ok then used, why = pcall(use, m) end
        if not used or why ~= true then wrong = wrong .. name .. ": " .. tostring(why) .. "\n" end
    end
    try("lcurl.safe", function(m) local e = m.easy() local ok = e:setopt_url("http://127.0.0.1/") ~= nil e:close() return ok end)
    try("lua-utf8", function(m) return m.len("流放之路") == 4 end)
    try("lzip", function(m) local zip = m.open([[@ZIP@]]) local ok = zip:OpenFile("a.txt"):Read("*a") == "in a zip" zip:Close() return ok end)
    try("socket.core", function(m) return m.gettime() > 0 end)
    return wrong
"#;

const FILES: [&str; 4] = ["lcurl.dll", "lua-utf8.dll", "lzip.dll", "socket.dll"];

#[test]
fn native_modules_load_from_a_folder_of_any_name() {
    let root = std::env::temp_dir().join(format!("pobt-native-modules-{}", std::process::id()));
    let given = [(Game::Poe1, "POB_DIR"), (Game::Poe2, "POB2_DIR")];
    let given: Vec<_> = given.into_iter().filter_map(|(game, name)| Some((game, PathBuf::from(std::env::var_os(name)?)))).collect();
    if given.is_empty() {
        eprintln!("skipped: no POB_DIR or POB2_DIR");
        return;
    }
    std::fs::create_dir_all(&root).unwrap();
    let file = root.join("a.zip");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&file).unwrap());
    zip.start_file("a.txt", zip::write::SimpleFileOptions::default()).unwrap();
    std::io::Write::write_all(&mut zip, b"in a zip").unwrap();
    zip.finish().unwrap();
    let code = USE.replace("@ZIP@", &file.display().to_string());
    // what the sub script finds is told by the POB that started it, as its update check's is
    let module = format!(
        "local USE = [==[{code}]==]
        local found
        return function() return {{
            here = function() return assert(loadstring(USE))() end,
            launch = function()
                local id = LaunchSubScript(USE, '', '')
                launch.subScripts[id] = {{ type = 'CUSTOM', callback = function(out, err) found = tostring(out or err) end }}
                return true
            end,
            found = function() return found or false end,
        }} end"
    );
    assert_eq!(register("native".into(), module), "");
    for (game, from) in given {
        let dir = root.join(format!("{game:?} 流放之路 패스 é"));
        copy(&from, &dir);
        assert_eq!(start(dir.clone()), "");
        let begin = Instant::now();
        while status().contains("\"loading\"") {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(status().contains("\"ready\""), "{}", status());
        let here = ask("native.here");
        assert_eq!(here["ok"], "", "{game:?}, the build editor's: {here}");
        for file in FILES {
            assert!(loaded(&dir.join(file)), "{game:?}: {file} is not the folder's own");
        }
        assert_eq!(ask("native.launch")["ok"], true);
        let found = loop {
            let found = ask("native.found")["ok"].clone();
            if found != false {
                break found;
            }
            assert!(begin.elapsed() < Duration::from_secs(120), "no answer of the sub script");
            std::thread::sleep(Duration::from_millis(20));
        };
        assert_eq!(found, "", "{game:?}, a sub script's");

        // POB's code of the build (Deflate) and its import's names (lua-utf8) in an export
        let char = json!({ "name": "Other", "class": "Witch", "classId": 3, "ascendancyClass": 0, "level": 10, "league": "Standard", "equipment": [], "skills": [], "jewels": [],
            "passives": { "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": [] } });
        let (items, passives) = match game {
            Game::Poe1 => (json!({ "items": [] }).to_string(), json!({ "hashes": [], "items": [], "mastery_effects": {}, "jewel_data": {} }).to_string()),
            Game::Poe2 => (String::new(), String::new()),
        };
        let out = export(dir, "Other".into(), char.to_string(), items, passives, |_| {}).unwrap();
        assert!(!out.code.is_empty());
    }
    // the DLLs stay in use until this process ends: what can go, goes
    let _ = std::fs::remove_dir_all(&root);
}
