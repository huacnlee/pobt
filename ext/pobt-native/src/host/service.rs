//! The official Path of Building, with no window, serving POBT's own build screens. It loads as the launcher's POB
//! does, on a thread of its own, and then answers requests: each runs one operation of `service.lua` on the build it
//! holds (open one, read its stats, change it) and returns JSON. The data and the calculations are POB's own, so the
//! screens follow every POB update with nothing in POBT to change.

use std::{
    path::PathBuf,
    sync::{Arc, Mutex, atomic::Ordering, mpsc},
};

use tokio::sync::oneshot;

use super::{CALLBACK_INIT, PRELUDE, Shared, callback, enter, frame, launch, set_dll_directory};
use crate::lua::{self, LUA_MULTRET, Lua, Value};

const SERVICE: &str = include_str!("../service.lua");
/// The Lua of `file` (under `src/`): in a development build the file as it is now, so a change to it needs no Rust
/// rebuild (`nsh run` rebuilds only for Rust), only POBT started again; in a release, the copy built in.
fn source(file: &str, embedded: &'static str) -> std::borrow::Cow<'static, str> {
    if cfg!(debug_assertions) {
        // This file's own path (src/host/service.rs) leads to src/: CARGO_MANIFEST_DIR may be a crate nsh generated
        // elsewhere (.nsh/rust/app-crates), with no Lua beside it.
        let here = std::path::Path::new(file!());
        let here = if here.is_absolute() { here.to_path_buf() } else { std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(here) };
        let Some(src) = here.parent().and_then(|p| p.parent()) else { return embedded.into() };
        let path = src.join(file);
        if let Ok(text) = std::fs::read_to_string(path) {
            return text.into();
        }
    }
    embedded.into()
}

/// The pages' operations (`<page>.<op>`), each a module of its own; more are added at run time (`register`).
const MODULES: &[(&str, &str)] = &[
    // what the other modules share (`s.damage`, `s.conditions`, `s.budget`, `s.passives`), before them
    ("damage", include_str!("../service/damage.lua")),
    ("conditions", include_str!("../service/conditions.lua")),
    ("budget", include_str!("../service/budget.lua")),
    ("runes", include_str!("../service/runes.lua")),
    ("passives", include_str!("../service/passives.lua")),
    ("respec", include_str!("../service/respec.lua")),
    ("skills", include_str!("../service/skills.lua")),
    ("items", include_str!("../service/items.lua")),
    ("config", include_str!("../service/config.lua")),
    ("tree", include_str!("../service/tree.lua")),
    ("calcs", include_str!("../service/calcs.lua")),
    ("notes", include_str!("../service/notes.lua")),
    ("power", include_str!("../service/power.lua")),
    ("gems", include_str!("../service/gems.lua")),
    ("minions", include_str!("../service/minions.lua")),
    ("pool", include_str!("../service/pool.lua")),
    ("timeless", include_str!("../service/timeless.lua")),
    ("configsets", include_str!("../service/configsets.lua")),
    ("overview", include_str!("../service/overview.lua")),
    ("review", include_str!("../service/review.lua")),
    ("loadouts", include_str!("../service/loadouts.lua")),
    ("mcp", include_str!("../service/mcp.lua")),
    ("regex", include_str!("../service/regex.lua")),
    ("watch", include_str!("../service/watch.lua")),
];

struct Job {
    op: String,
    args: String,
    reply: oneshot::Sender<String>,
}

/// The job that registers a module given at run time (`register`): its name is the job's `args`.
const REGISTER: &str = "\0register";

/// The job that keeps the service still (`with_folder`): answered once nothing of its POB uses the process's folder, then
/// held until its `Hold` is dropped.
const HOLD: &str = "\0hold";

/// What a held service waits on: closed when the POB of the other folder is done.
static HELD: Mutex<Option<mpsc::Receiver<()>>> = Mutex::new(None);

/// Held while a POB takes the process's folder, which POB reads its files from by relative paths: one at a time.
static FOLDER: Mutex<()> = Mutex::new(());

/// How long a held service may take to finish what it does (POB's update downloading) before it is given up on.
const HOLD_WAIT: std::time::Duration = std::time::Duration::from_secs(60);

/// The modules given at run time (`register`), by name, in the order given: each service registers them as it starts,
/// after the built-in ones.
static REGISTERED: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

struct Running {
    pob_dir: PathBuf,
    jobs: mpsc::Sender<Job>,
    thread: std::thread::JoinHandle<()>,
}

static RUNNING: Mutex<Option<Running>> = Mutex::new(None);
/// `{ state: "idle" | "loading" | "ready" | "failed", error, version }` as JSON.
static STATUS: Mutex<String> = Mutex::new(String::new());

fn set_status(state: &str, error: &str, version: &str) {
    *STATUS.lock().unwrap() = serde_json::json!({ "state": state, "error": error, "version": version }).to_string();
}

/// Where the service stands, as JSON `{ state, error, version }`.
pub fn status() -> String {
    let s = STATUS.lock().unwrap().clone();
    if s.is_empty() { r#"{"state":"idle","error":"","version":""}"#.into() } else { s }
}

/// Starts the service on the POB in `pob_dir` unless it runs there; "" once started (it goes on loading: `status`),
/// or why not. The POB of another folder (the other game's) is stopped first, its build dropped; the LuaJIT loaded
/// first serves both, as it does the launcher's POB.
/// The process's folder before Path of Building moved it into its own: what a relative path given by POBT means.
pub static FIRST_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

pub fn start(pob_dir: PathBuf) -> String {
    if let Ok(d) = std::env::current_dir() {
        let _ = FIRST_DIR.set(d);
    }
    let mut running = RUNNING.lock().unwrap();
    if running.as_ref().is_some_and(|r| r.pob_dir == pob_dir) {
        return String::new();
    }
    if let Some(r) = running.take() {
        super::pool::shutdown();
        // No more jobs: `serve` ends after the one it runs, closing its Lua state.
        drop(r.jobs);
        let _ = r.thread.join();
    }
    // An update POB downloaded goes in before it loads (in a POBT that loaded its DLLs already, at its next start, or
    // by `apply_update`).
    if let Err(e) = crate::install::apply_waiting(&pob_dir, lua::loaded_from()) {
        log::warn!("updating Path of Building: {e}");
    }
    if let Err(e) = lua::init(&pob_dir) {
        set_status("failed", &e, "");
        return e;
    }
    let (tx, rx) = mpsc::channel::<Job>();
    let dir = pob_dir.clone();
    set_status("loading", "", "");
    let thread = match std::thread::Builder::new().name("pobt-service".into()).stack_size(64 << 20).spawn(move || serve(dir, rx)) {
        Ok(t) => t,
        Err(e) => {
            let why = e.to_string();
            set_status("failed", &why, "");
            return why;
        }
    };
    *running = Some(Running { pob_dir, jobs: tx, thread });
    String::new()
}

/// Whether the service runs, on the POB in `pob_dir` or on another.
pub fn running_in(pob_dir: &std::path::Path) -> Option<bool> {
    RUNNING.lock().unwrap().as_ref().map(|r| r.pob_dir == pob_dir)
}

/// The process's folder and what runs, both held. A `start` holds what runs while the service it stops may wait for the
/// folder: the folder is let go until it is done.
fn hold_folder() -> (std::sync::MutexGuard<'static, ()>, std::sync::MutexGuard<'static, Option<Running>>) {
    loop {
        let folder = FOLDER.lock().unwrap_or_else(|e| e.into_inner());
        match RUNNING.try_lock() {
            Ok(running) => return (folder, running),
            Err(std::sync::TryLockError::Poisoned(e)) => return (folder, e.into_inner()),
            Err(std::sync::TryLockError::WouldBlock) => {}
        }
        drop(folder);
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
}

/// Runs `f`, which changes the files in `pob_dir`, while no POB reads them: true once done, false when the service runs
/// there (it started since). One starting there waits.
pub fn unless_running(pob_dir: &std::path::Path, f: impl FnOnce() -> Result<(), String>) -> Result<bool, String> {
    let (_folder, running) = hold_folder();
    if running.as_ref().is_some_and(|r| r.pob_dir == pob_dir) {
        return Ok(false);
    }
    f().map(|()| true)
}

/// Runs `f` with the process in `pob_dir`, for a POB of its own there (`host::export`): the service's POB of the other
/// game, if it runs, does nothing meanwhile (its build stays as it is, its requests wait), then goes on in its folder.
/// `f` hears whether the service runs on `pob_dir` itself (asking here would wait for a `start` that waits for this).
/// "busy" when it does not come to rest.
pub fn with_folder<T>(pob_dir: &std::path::Path, f: impl FnOnce(bool) -> Result<T, String>) -> Result<T, String> {
    let (_folder, running) = hold_folder();
    let mut back = None;
    // Dropped at the end, which lets the service go on.
    let (_hold, held) = mpsc::channel::<()>();
    let (reply, still) = oneshot::channel();
    let mut here = false;
    if let Some(r) = running.as_ref() {
        here = r.pob_dir == pob_dir;
        if !here {
            *HELD.lock().unwrap() = Some(held);
            if r.jobs.send(Job { op: HOLD.into(), args: String::new(), reply }).is_ok() {
                back = Some(r.pob_dir.clone());
            }
        }
    }
    drop(running);
    if back.is_some() && still.blocking_recv().is_ok_and(|a| a == "busy") {
        return Err("busy".into());
    }
    set_dll_directory(pob_dir);
    let out = std::env::set_current_dir(pob_dir).map_err(|e| format!("{}: {e}", pob_dir.display())).and_then(|()| f(here));
    if let Some(dir) = back {
        set_dll_directory(&dir);
        if let Err(e) = std::env::set_current_dir(&dir) {
            log::error!("{}: {e}", dir.display());
        }
    }
    out
}

/// Applies the update Path of Building downloaded (`pobUpdate`), as its Update button does: the service stops, the
/// update goes in, and the next `start` loads the new POB. "" once done; "restart" when this process loaded POB's
/// runtime (its DLLs on Windows) and must start again for the rest of it; or why it failed.
pub fn apply_update() -> String {
    let Some(r) = RUNNING.lock().unwrap().take() else { return "Path of Building is not running".into() };
    super::pool::shutdown();
    drop(r.jobs);
    let _ = r.thread.join();
    set_status("idle", "", "");
    let loaded = lua::loaded_from().is_some_and(|d| d == r.pob_dir);
    if let Err(e) = crate::install::apply_update(&r.pob_dir, loaded) {
        return format!("updating Path of Building: {e}");
    }
    if loaded && crate::install::pending_runtime_update(&r.pob_dir).is_some() { "restart".into() } else { String::new() }
}

/// Adds module `name` of operations (`<name>.<op>`), `source` its Lua (a chunk returning `function(s)`, as
/// `service/*.lua`), for the rest of the run: a module of that name given before is replaced. The service running
/// registers it after the requests already sent; each service registers it as it starts. "" once kept, or why not.
pub fn register(name: String, source: String) -> String {
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return format!("not a module name: {name:?}");
    }
    {
        let mut modules = REGISTERED.lock().unwrap();
        match modules.iter_mut().find(|(n, _)| *n == name) {
            Some(m) => m.1 = source,
            None => modules.push((name.clone(), source)),
        }
    }
    // Registering it again is harmless: a service still starting may register it twice.
    if let Some(r) = RUNNING.lock().unwrap().as_ref() {
        let (reply, _) = oneshot::channel();
        let _ = r.jobs.send(Job { op: REGISTER.into(), args: name, reply });
    }
    String::new()
}

/// Registers module `name` with `__pobt_register`: `code` its Lua, `chunk` the name its errors give.
fn register_module(l: Lua, name: &str, code: &str, chunk: &str) -> Result<(), String> {
    l.get_global("__pobt_register");
    l.push_str(name);
    l.load(code.as_bytes(), chunk)?;
    l.pcall(0, 1)?;
    l.pcall(2, 0)
}

/// Runs operation `op` of `service.lua` with `args` (JSON); its answer as JSON `{ ok }` or `{ err }`.
pub async fn request(op: String, args: String) -> String {
    let (reply, rx) = oneshot::channel();
    let sent = RUNNING.lock().unwrap().as_ref().map(|r| r.jobs.send(Job { op, args, reply }).is_ok());
    if sent != Some(true) {
        return serde_json::json!({ "err": "Path of Building is not running" }).to_string();
    }
    rx.await.unwrap_or_else(|_| serde_json::json!({ "err": "Path of Building stopped" }).to_string())
}

/// `request` for a thread that is not async (the browser extension's, `bridge.rs`): waits for the answer there.
pub fn request_blocking(op: String, args: String) -> String {
    let (reply, rx) = oneshot::channel();
    let sent = RUNNING.lock().unwrap().as_ref().map(|r| r.jobs.send(Job { op, args, reply }).is_ok());
    if sent != Some(true) {
        return serde_json::json!({ "err": "Path of Building is not running" }).to_string();
    }
    rx.blocking_recv().unwrap_or_else(|_| serde_json::json!({ "err": "Path of Building stopped" }).to_string())
}

/// The folder of the Path of Building the service runs, if it runs one.
pub fn pob_dir() -> Option<PathBuf> {
    RUNNING.lock().unwrap().as_ref().map(|r| r.pob_dir.clone())
}

fn serve(pob_dir: PathBuf, jobs: mpsc::Receiver<Job>) {
    {
        let _folder = FOLDER.lock().unwrap_or_else(|e| e.into_inner());
        set_dll_directory(&pob_dir);
        if let Err(e) = std::env::set_current_dir(&pob_dir) {
            set_status("failed", &format!("{}: {e}", pob_dir.display()), "");
            return;
        }
    }
    let shared = Shared::new();
    // POB's text stays English: the screens translate what they show.
    shared.translate.store(false, Ordering::SeqCst);
    let Some(l) = Lua::new() else {
        set_status("failed", "cannot create a Lua state", "");
        return;
    };
    enter(l, &pob_dir, &shared);
    let boot = boot(l, &pob_dir, &shared, false);
    match boot {
        Ok(answer) => {
            super::pool::install(l);
            let version = serde_json::from_str::<serde_json::Value>(&answer)
                .ok()
                .and_then(|v| v["ok"]["version"].as_str().map(str::to_owned))
                .unwrap_or_default();
            set_status("ready", "", &version);
        }
        Err(e) => {
            set_status("failed", &e, "");
            *RUNNING.lock().unwrap() = None;
            return;
        }
    }
    loop {
        // While a sub script runs (POB's update check, its downloads), what it asks of POB (MakeDir, GetScriptPath:
        // each waits for its answer) is answered within a few milliseconds, not only when the next request comes: an
        // update check makes the folders of each file it brings, thousands of calls.
        let busy = super::with_host(|h| !h.subs.is_empty()).unwrap_or(false);
        let job = if busy {
            match jobs.recv_timeout(std::time::Duration::from_millis(4)) {
                Ok(job) => job,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    super::run_subscripts(l);
                    continue;
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        } else {
            match jobs.recv() {
                Ok(job) => job,
                Err(_) => break,
            }
        };
        if job.op == REGISTER {
            let code = REGISTERED.lock().unwrap().iter().find(|(n, _)| *n == job.args).map(|(_, c)| c.clone());
            if let Some(code) = code {
                let base = l.top();
                if let Err(e) = register_module(l, &job.args, &code, &format!("pobt/service/{}.lua", job.args)) {
                    log::warn!("registering the service module {}: {e}", job.args);
                }
                l.set_top(base);
            }
            continue;
        }
        if job.op == HOLD {
            let Some(held) = HELD.lock().unwrap().take() else { continue };
            // Its sub scripts and its workers read the folder too.
            let since = std::time::Instant::now();
            while super::with_host(|h| !h.subs.is_empty()).unwrap_or(false) && since.elapsed() < HOLD_WAIT {
                super::run_subscripts(l);
                std::thread::sleep(std::time::Duration::from_millis(4));
            }
            if since.elapsed() >= HOLD_WAIT {
                let _ = job.reply.send("busy".into());
                continue;
            }
            super::pool::shutdown();
            let _ = job.reply.send(String::new());
            let _ = held.recv();
            continue;
        }
        // What POB's sub scripts (its update check, its downloads) finished meanwhile, as its window's frames would.
        super::run_subscripts(l);
        let answer = run(l, &shared, &job.op, &job.args).unwrap_or_else(|e| serde_json::json!({ "err": e }).to_string());
        let _ = job.reply.send(answer);
    }
    l.close();
}

/// Whether POB started: its main object made and its Init done; else why, without its colour codes. An error it shows
/// and works on after (a Settings.xml it could not read) is only logged.
const STARTED: &str = r#"
local why = __pobt_lastError
__pobt_lastError = nil
if not launch.main or (why and (why:find("^Error loading main script") or why:find("^In 'Init'"))) then
	why = tostring(why or "its main script made nothing"):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")
	error("Path of Building did not start: " .. why, 0)
end
launch.promptMsg = nil
"#;

/// Boots Path of Building in the Lua state `l` this thread hosts (`enter`) as the service runs it: the prelude, POB's
/// `Launch.lua` and `OnInit`, `service.lua` and every module of operations; `init`'s answer. A `worker` of the pool
/// (pool.rs) never checks for POB's update: the service does.
pub(super) fn boot(l: Lua, pob_dir: &std::path::Path, shared: &Arc<Shared>, worker: bool) -> Result<String, String> {
    let failed = |what: &str| shared.error.lock().unwrap().take().map(|e| format!("{what}: {e}"));
    l.load(PRELUDE.as_bytes(), "pobt/prelude.lua").and_then(|_| l.pcall(0, 0))?;
    launch(l, pob_dir)?;
    l.get_global("__pobt_hookLaunch");
    let _ = l.pcall(0, 0);
    if worker {
        l.load(b"if launch then launch.CheckForUpdate = function() end end", "pobt/worker")?;
        l.pcall(0, 0)?;
    }
    callback(l, CALLBACK_INIT, &[])?;
    // A POB that could not load its main script (or whose Init failed) still runs, its window showing why in a prompt
    // (Launch.lua ShowErrMsg, which prelude.lua's hook keeps): here no one sees it, and nothing after would work.
    l.load(STARTED.as_bytes(), "pobt/started")?;
    l.pcall(0, 0)?;
    // POB's classes, hooked as the window's are (prelude.lua: a rare named by a placeholder is named by its base)
    l.get_global("__pobt_hookClasses");
    let _ = l.pcall(0, 0);
    // The dispatcher, kept as a global for every request.
    l.load(source("service.lua", SERVICE).as_bytes(), "pobt/service.lua")?;
    l.pcall(0, 1)?;
    l.set_global("__pobt_service");
    for (name, code) in MODULES {
        let file = format!("service/{name}.lua");
        register_module(l, name, &source(&file, code), &format!("pobt/{file}"))?;
    }
    let given = REGISTERED.lock().unwrap().clone();
    for (name, code) in &given {
        register_module(l, name, code, &format!("pobt/service/{name}.lua"))?;
    }
    let version = run(l, shared, "init", "{}")?;
    if let Some(e) = failed("starting") {
        return Err(e);
    }
    Ok(version)
}

/// One operation: `__pobt_service(op, args)` answers JSON, or asks for frames first (`nil, frames`) and is then called
/// with `"__after"` until it answers, as POB changes mode and recalculates in its frames.
pub(super) fn run(l: Lua, shared: &Arc<Shared>, op: &str, args: &str) -> Result<String, String> {
    let (mut op, mut args) = (op.to_string(), args.to_string());
    for _ in 0..32 {
        let base = l.top();
        l.get_global("__pobt_service");
        l.push_str(&op);
        l.push_str(&args);
        let called = l.pcall(2, LUA_MULTRET);
        let out = l.values_from(base + 1);
        l.set_top(base);
        called?;
        match out.as_slice() {
            [Value::Str(json), ..] => return Ok(String::from_utf8_lossy(json).into_owned()),
            [Value::Nil, Value::Num(n), ..] => {
                for _ in 0..(*n as u32).max(1) {
                    frame(l, shared);
                }
                if let Some(e) = shared.error.lock().unwrap().take() {
                    return Ok(serde_json::json!({ "err": e }).to_string());
                }
                op = "__after".into();
                args = String::new();
            }
            _ => return Err(format!("service.lua: {op} answered nothing")),
        }
    }
    Err(format!("service.lua: {op} did not settle"))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn block<F: std::future::Future>(f: F) -> F::Output {
        tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
    }

    /// The service is one for the process: its tests, of either game's POB, go one after another.
    pub(crate) fn one_at_a_time() -> std::sync::MutexGuard<'static, ()> {
        static ONE: Mutex<()> = Mutex::new(());
        ONE.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Needs `POB_DIR` and `POB2_DIR` (both games' Path of Building) and `POBT_TEST_BUILD2` (a PoE2 build's XML):
    /// one process runs one, then the other, as switching games in POBT does.
    #[test]
    fn switches_games() {
        let _one = one_at_a_time();
        let (Some(dir), Some(dir2), Some(xml)) =
            (std::env::var_os("POB_DIR"), std::env::var_os("POB2_DIR"), std::env::var_os("POBT_TEST_BUILD2"))
        else {
            eprintln!("POB_DIR, POB2_DIR or POBT_TEST_BUILD2 not set: skipped");
            return;
        };
        let ready = || loop {
            let s = status();
            if !s.contains("\"loading\"") {
                break s;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        };
        assert_eq!(start(PathBuf::from(dir)), "");
        assert!(ready().contains("\"ready\""), "{}", status());
        assert_eq!(start(PathBuf::from(dir2)), "");
        assert!(ready().contains("\"ready\""), "{}", status());
        let xml = std::fs::read_to_string(xml).unwrap();
        let opened = block(request("open".into(), serde_json::json!({ "xml": xml }).to_string()));
        assert!(opened.contains("\"ok\""), "{opened}");
    }

    /// A character of one game made a build while the build screens run the other's Path of Building (`POB_DIR`,
    /// `POB2_DIR`): no start again, and the build open stays, answered for in its own folder.
    #[test]
    fn exports_beside_the_other_game() {
        let _one = one_at_a_time();
        let (Some(dir), Some(dir2)) = (std::env::var_os("POB_DIR").map(PathBuf::from), std::env::var_os("POB2_DIR").map(PathBuf::from)) else {
            eprintln!("POB_DIR or POB2_DIR not set: skipped");
            return;
        };
        let at = |d: &std::path::Path| std::env::current_dir().unwrap().canonicalize().unwrap() == d.canonicalize().unwrap();
        assert_eq!(start(dir.clone()), "");
        while status().contains("\"loading\"") {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        assert!(status().contains("\"ready\""), "{}", status());
        let opened = block(request("new".into(), String::new()));
        assert!(!opened.contains("\"err\""), "{opened}");
        let before = block(request("summary".into(), "{}".into()));
        let char = serde_json::json!({
            "name": "Other", "class": "Witch", "level": 10, "league": "Standard", "equipment": [], "skills": [], "jewels": [],
            "passives": { "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": [] },
        });
        let out = crate::host::export(dir2, "Other".into(), char.to_string(), String::new(), String::new(), |_| {}).unwrap();
        assert!(out.xml.contains("<PathOfBuilding2>"), "{}", out.xml);
        assert!(at(&dir));
        assert_eq!(block(request("summary".into(), "{}".into())), before);
        let again = block(request("new".into(), String::new()));
        assert!(!again.contains("\"err\""), "{again}");
    }

    /// A build open while an update goes in is opened again after it as it was, unsaved changes and all (`POB2_DIR`).
    #[test]
    fn keeps_the_build_over_an_update() {
        let _one = one_at_a_time();
        let Some(dir) = std::env::var_os("POB2_DIR").map(PathBuf::from) else {
            eprintln!("POB2_DIR not set: skipped");
            return;
        };
        let ready = || {
            assert_eq!(start(dir.clone()), "");
            while status().contains("\"loading\"") {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            assert!(status().contains("\"ready\""), "{}", status());
        };
        let ask = |op: &str, args: serde_json::Value| -> serde_json::Value {
            let answer = block(request(op.into(), args.to_string()));
            assert!(!answer.contains("\"err\""), "{op}: {answer}");
            serde_json::from_str::<serde_json::Value>(&answer).unwrap()["ok"].clone()
        };
        let none = || serde_json::json!({});
        ready();
        ask("new", none());
        ask("closed", none());
        ask("notes.write", serde_json::json!({ "text": "kept over the update" }));
        ask("leave", none());
        let left = ask("closed", none());
        assert!(left["now"].is_null(), "{left}");
        let kept = &left["builds"][0];
        assert_eq!(apply_update(), "");
        ready();
        ask("open", serde_json::json!({ "xml": kept["xml"], "name": kept["summary"]["name"], "unsaved": true }));
        assert_eq!(ask("notes.read", none())["text"], "kept over the update");
        assert_eq!(ask("summary", none())["unsaved"], true);
    }

    /// Path of Building's own update, as the build list shows it: its version, whether one is ready; and a check the
    /// user asks for runs POB's `UpdateCheck.lua` and its answer comes back. Needs `POB_DIR`; skipped without it.
    #[test]
    fn reports_its_own_update() {
        let _one = one_at_a_time();
        let Some(dir) = std::env::var_os("POB_DIR") else {
            eprintln!("POB_DIR not set: skipped");
            return;
        };
        assert_eq!(start(PathBuf::from(dir)), "");
        while status().contains("\"loading\"") {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        assert!(status().contains("\"ready\""), "{}", status());
        let read = |op: &str| -> serde_json::Value {
            let answer = block(request(op.into(), String::new()));
            serde_json::from_str::<serde_json::Value>(&answer).unwrap()["ok"].clone()
        };
        let u = read("pobUpdate");
        eprintln!("{u}");
        assert!(u["version"].as_str().is_some_and(|v| !v.is_empty()), "{u}");
        assert!(u["available"].is_string() && u["checking"].is_boolean(), "{u}");
        // A check the user asks for (or the one POB started with) runs POB's sub script, whose progress and answer
        // come back. Followed for POBT_TEST_UPDATE_WAIT seconds (20): long enough to see it run; a POB missing files
        // (scripts/fetch-pob.mjs leaves some out) downloads them all, which takes longer.
        let wait = std::env::var("POBT_TEST_UPDATE_WAIT").ok().and_then(|s| s.parse().ok()).unwrap_or(20);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(wait);
        let mut u = read("pobUpdateCheck");
        let mut ran = false;
        while u["checked"].as_i64() == Some(0) && std::time::Instant::now() < deadline {
            ran |= u["progress"].as_str().is_some_and(|p| !p.is_empty());
            std::thread::sleep(std::time::Duration::from_millis(500));
            u = read("pobUpdate");
        }
        eprintln!("{u}");
        assert!(ran || u["checked"].as_i64().is_some_and(|t| t > 0), "{u}");
        // POBT_TEST_APPLY_UPDATE: an update found is applied, and POB starts again with none left.
        if std::env::var_os("POBT_TEST_APPLY_UPDATE").is_some() && u["available"].as_str().is_some_and(|a| !a.is_empty()) {
            let dir = RUNNING.lock().unwrap().as_ref().unwrap().pob_dir.clone();
            assert!(crate::install::pending_update(&dir).is_some());
            assert_eq!(apply_update(), "");
            assert!(crate::install::pending_update(&dir).is_none());
            assert_eq!(start(dir), "");
            while status().contains("\"loading\"") {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            assert!(status().contains("\"ready\""), "{}", status());
            let after = read("pobUpdate");
            eprintln!("after the update: {after}");
            assert_eq!(after["available"], "", "{after}");
        }
    }

    /// A module given at run time: registered on the service running (after the requests sent before), and replaced
    /// when given again (a service that starts registers it as it boots: the Pro tests, which give theirs first).
    /// Needs `POB_DIR`; skipped without it.
    #[test]
    fn registers_modules_at_run_time() {
        let _one = one_at_a_time();
        let Some(dir) = std::env::var_os("POB_DIR") else {
            eprintln!("POB_DIR not set: skipped");
            return;
        };
        assert!(!register("not a name".into(), String::new()).is_empty());
        assert_eq!(start(PathBuf::from(&dir)), "");
        let probe = |v: &str| format!("return function(s) local ops = {{}} function ops.hello() return {{ v = {v} }} end return ops end");
        assert_eq!(register("probe".into(), probe("1")), "");
        let hello = || block(request("probe.hello".into(), String::new()));
        assert_eq!(hello(), r#"{"ok":{"v":1}}"#);
        assert_eq!(register("probe".into(), probe("2")), "");
        assert_eq!(hello(), r#"{"ok":{"v":2}}"#);
    }

    /// Needs `POB_DIR` (an installed Path of Building) and `POBT_TEST_BUILD` (a build's XML); skipped without them.
    #[test]
    fn opens_a_build_and_reads_its_sidebar() {
        let _one = one_at_a_time();
        let (Some(dir), Some(xml)) = (std::env::var_os("POB_DIR"), std::env::var_os("POBT_TEST_BUILD")) else {
            eprintln!("POB_DIR or POBT_TEST_BUILD not set: skipped");
            return;
        };
        let xml = std::fs::read_to_string(xml).unwrap();
        assert_eq!(start(PathBuf::from(dir)), "");
        let opened = block(request("open".into(), serde_json::json!({ "xml": xml }).to_string()));
        assert!(opened.contains("\"ok\""), "{opened}");
        // POB's own update, as the build list shows it: its version, and no update ready in a fresh install.
        let update = block(request("pobUpdate".into(), String::new()));
        let u: serde_json::Value = serde_json::from_str(&update).unwrap();
        assert!(u["ok"]["version"].as_str().is_some_and(|v| !v.is_empty()), "{update}");
        assert!(u["ok"]["available"].is_string() && u["ok"]["checking"].is_boolean(), "{update}");
        let sidebar = block(request("sidebar".into(), String::new()));
        let v: serde_json::Value = serde_json::from_str(&sidebar).unwrap();
        let lines = v["ok"]["lines"].as_array().unwrap_or_else(|| panic!("{sidebar}"));
        eprintln!("{}", serde_json::to_string_pretty(&v["ok"]["summary"]).unwrap());
        for l in lines.iter().take(40) {
            eprintln!("{} | {}", l["left"].as_str().unwrap_or(""), l["right"].as_str().unwrap_or(""));
        }
        assert!(lines.iter().any(|l| l["left"].as_str().is_some_and(|s| s.contains("Life"))), "{sidebar}");
        // POBT_TEST_OPS: more operations to try, as JSON [[op, args], ...]; each answer is printed.
        if let Some(extra) = std::env::var_os("POBT_TEST_OPS") {
            let list: Vec<(String, serde_json::Value)> = serde_json::from_str(&extra.to_string_lossy()).unwrap();
            for (op, args) in list {
                let answer = block(request(op.clone(), args.to_string()));
                let end = answer.char_indices().nth(4000).map_or(answer.len(), |(i, _)| i);
                eprintln!("== {op}: {}", &answer[..end]);
            }
        }
        let code = block(request("export".into(), String::new()));
        assert!(code.contains("\"code\""), "{}", &code[..code.len().min(300)]);
    }

    /// The builds the editor keeps open: each build closed by opening another comes back as it was (`closed`), and
    /// opens again with its file and its unsaved mark. Needs `POB_DIR` and `POBT_TEST_BUILD`; skipped without them.
    #[test]
    fn keeps_the_builds_it_closes() {
        let _one = one_at_a_time();
        let (Some(dir), Some(xml)) = (std::env::var_os("POB_DIR"), std::env::var_os("POBT_TEST_BUILD")) else {
            eprintln!("POB_DIR or POBT_TEST_BUILD not set: skipped");
            return;
        };
        let xml = std::fs::read_to_string(xml).unwrap();
        let folder = std::env::temp_dir().join(format!("pobt-open-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let builds = format!("{}/", folder.to_string_lossy().replace('\\', "/"));
        assert_eq!(start(PathBuf::from(dir)), "");
        let call = |op: &str, args: serde_json::Value| -> serde_json::Value {
            let answer: serde_json::Value = serde_json::from_str(&block(request(op.into(), args.to_string()))).unwrap();
            assert!(answer.get("ok").is_some(), "{op}: {answer}");
            answer["ok"].clone()
        };
        call("__buildPath", serde_json::json!({ "path": builds }));
        call("open", serde_json::json!({ "xml": xml, "name": "A" }));
        call("closed", serde_json::json!({}));
        let saved = call("save", serde_json::json!({ "name": "A" }));
        let path = saved["path"].as_str().unwrap().to_string();
        // an edit, then another build: A is kept with it
        call("notes.write", serde_json::json!({ "text": "kept" }));
        call("settle", serde_json::json!({}));
        call("new", serde_json::json!({}));
        let closed = call("closed", serde_json::json!({}));
        let kept = &closed["builds"][0];
        assert_eq!(kept["summary"]["path"], path.as_str(), "{closed}");
        assert_eq!(kept["summary"]["unsaved"], true, "{closed}");
        assert_eq!(closed["now"]["name"], "Unnamed build", "{closed}");
        // A again as it was: its file, unsaved, its notes
        let again = call("open", serde_json::json!({ "xml": kept["xml"], "path": path, "name": "A", "unsaved": true }));
        assert_eq!(again["path"], path.as_str());
        assert_eq!(again["unsaved"], true);
        assert_eq!(call("notes.read", serde_json::json!({}))["text"], "kept");
        assert_eq!(call("closed", serde_json::json!({}))["builds"][0]["summary"]["name"], "Unnamed build");
        // saved, and opened clean
        assert_eq!(call("save", serde_json::json!({}))["path"], path.as_str());
        let clean = call("open", serde_json::json!({ "xml": xml, "path": path, "name": "A", "unsaved": false }));
        assert_eq!(clean["unsaved"], false);
        // closed: none open, nothing closed by the next open
        call("close", serde_json::json!({}));
        let closed = call("closed", serde_json::json!({}));
        assert!(closed["now"].is_null(), "{closed}");
        assert_eq!(closed["builds"].as_array().unwrap().len(), 1, "{closed}");
        call("new", serde_json::json!({}));
        assert!(call("closed", serde_json::json!({}))["builds"].as_array().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&folder);
    }
}
