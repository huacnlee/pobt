//! The character being played, calculated for the campaign page's checks, in a process of its own: a Path of Building with
//! no window takes the character (as `export` does, or a build code), is set to where the character is in the campaign
//! (`service/watch.lua`), read, and compared with the guide's skills. The editor's POB shares nothing with it but the
//! processor, which this one gets when nothing else wants it: no request of the editor's waits for it, whichever game's
//! build is open. Nothing is saved, neither builds nor POB's settings.
//!
//! The process is POBT's own program, started with `ASKED` set: it reads the work on its input, answers on its output and
//! ends (`serve`, before POBT's window and single instance). It ends too when its input closes: POBT did.

use std::{
    io::{BufRead, Read, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, atomic::Ordering},
};

use serde::{Deserialize, Serialize};
use serde_json::Value as Json;

use super::{EXPORT, HOST, Shared, enter, frame, service, set_dll_directory};
use crate::lua::{self, Lua, Value};

/// The character to calculate.
#[derive(Serialize, Deserialize)]
pub enum Source {
    /// As an account's site gives it (`export`'s): the character, its items, its passives (both empty for Path of Exile 2's).
    Character { name: String, character: String, items: String, passives: String },
    /// A Path of Building build code.
    Code(String),
}

/// What is calculated.
#[derive(Serialize, Deserialize)]
pub struct Work {
    pub pob_dir: PathBuf,
    pub source: Source,
    /// Where the character is in the campaign: `watch.prepare`'s arguments.
    pub place: Json,
    /// The guide's stage: `watch.follow`'s arguments, or null.
    pub guide: Json,
}

/// The variable that makes POBT's program calculate and end.
pub const ASKED: &str = "POBT_WATCH";
/// Before the answer on the process's output, which POB may write on too.
const ANSWER: &str = "\u{1}pobt-watch:";

/// One calculation at a time.
static TURN: Mutex<()> = Mutex::new(());
/// The process calculating now.
static CHILD: Mutex<Option<Child>> = Mutex::new(None);

/// This program, to be started for a calculation.
pub fn program() -> std::io::Result<Command> {
    let exe = std::env::current_exe()?;
    #[cfg(windows)]
    let command = {
        use std::os::windows::process::CommandExt;
        use windows_sys::Win32::System::Threading::{CREATE_NO_WINDOW, IDLE_PRIORITY_CLASS};
        let mut c = Command::new(exe);
        c.creation_flags(CREATE_NO_WINDOW | IDLE_PRIORITY_CLASS);
        c
    };
    #[cfg(not(windows))]
    let command = {
        let mut c = Command::new("nice");
        c.args(["-n", "19"]).arg(exe);
        c
    };
    Ok(command)
}

/// `work` calculated by `program` (this module's): `watch.read`'s answer, with what the review found (`review`), the items
/// this POB does not know (`missing`) and the guide's skills on this character (`guide`). "busy" when it was stopped.
pub fn calculate(mut program: Command, work: &Work) -> Result<Json, String> {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let mut child = program.env(ASKED, "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    let mut input = child.stdin.take().ok_or("no input")?;
    let mut output = child.stdout.take().ok_or("no output")?;
    *CHILD.lock().unwrap() = Some(child);
    let sent = writeln!(input, "{}", serde_json::to_string(work).map_err(|e| e.to_string())?);
    let mut said = Vec::new();
    let read = output.read_to_end(&mut said);
    // its input open till here: closed, it would end
    drop(input);
    // taken by `stop` when it was stopped
    let child = CHILD.lock().unwrap().take();
    match child {
        Some(mut c) => _ = c.wait(),
        None => return Err("busy".into()),
    }
    sent.and(read).map_err(|e| e.to_string())?;
    let said = String::from_utf8_lossy(&said);
    let answer = said.rsplit_once(ANSWER).and_then(|(_, a)| a.lines().next()).ok_or("Path of Building stopped")?;
    let mut answer: Json = serde_json::from_str(answer).map_err(|e| e.to_string())?;
    match answer["error"].as_str() {
        Some(e) => Err(e.to_string()),
        None => Ok(answer["ok"].take()),
    }
}

/// Stops the calculation, if one runs: POB's files are about to change (`install::apply_ops`).
pub fn stop() {
    if let Some(mut c) = CHILD.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

/// Calculates what the input asks and ends the process, when it was started for that; returns otherwise.
pub fn serve() {
    if std::env::var_os(ASKED).is_none() {
        return;
    }
    let mut line = String::new();
    let work = std::io::stdin().lock().read_line(&mut line).map_err(|e| e.to_string()).and_then(|_| serde_json::from_str::<Work>(&line).map_err(|e| e.to_string()));
    std::thread::spawn(|| {
        // POBT ended, or wants no answer any more
        let _ = std::io::stdin().lock().read_to_end(&mut Vec::new());
        std::process::exit(1);
    });
    let out = match work.and_then(work_on) {
        Ok(v) => serde_json::json!({ "ok": v }),
        Err(e) => serde_json::json!({ "error": e }),
    };
    let mut stdout = std::io::stdout().lock();
    let _ = write!(stdout, "\n{ANSWER}{out}\n").and_then(|()| stdout.flush());
    std::process::exit(0);
}

fn work_on(work: Work) -> Result<Json, String> {
    let dir = &work.pob_dir;
    set_dll_directory(dir);
    std::env::set_current_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    lua::init(dir)?;
    // POB's Lua needs a deep stack
    std::thread::Builder::new()
        .name("pobt-watch".into())
        .stack_size(64 << 20)
        .spawn(move || {
            let shared = Shared::new();
            shared.translate.store(false, Ordering::SeqCst);
            let l = Lua::new().ok_or("cannot create a Lua state")?;
            enter(l, &work.pob_dir, &shared)?;
            let out = calculate_in(l, &work.pob_dir, &shared, work.source, &work.place, &work.guide);
            HOST.with(|h| *h.borrow_mut() = None);
            l.close();
            out
        })
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|_| "Path of Building stopped".to_string())?
}

fn calculate_in(l: Lua, pob_dir: &std::path::Path, shared: &Arc<Shared>, source: Source, place: &Json, guide: &Json) -> Result<Json, String> {
    service::boot(l, pob_dir, shared, true)?;
    let ask = |op: &str, args: &Json| -> Result<Json, String> {
        let mut v: Json = serde_json::from_str(&service::run(l, shared, op, &args.to_string())?).map_err(|e| format!("{op}: {e}"))?;
        match v.get("err") {
            Some(e) => Err(e.as_str().unwrap_or("Path of Building failed").to_string()),
            None => Ok(v["ok"].take()),
        }
    };
    let frames = |what: &str| -> Result<(), String> {
        for _ in 0..2 {
            frame(l, shared);
        }
        match shared.error.lock().unwrap().take() {
            Some(e) => Err(format!("{what}: {e}")),
            None => Ok(()),
        }
    };
    let stage = |stage: &str, args: &[&str]| -> Result<Vec<Value>, String> {
        let base = l.top();
        l.load(EXPORT.as_bytes(), "pobt/export.lua")?;
        l.push_str(stage);
        for a in args {
            l.push_str(a);
        }
        l.pcall(args.len() as i32 + 1, lua::LUA_MULTRET)?;
        let out = l.values_from(base + 1);
        l.set_top(base);
        Ok(out)
    };
    // a new build first in either case: this POB keeps the user's settings as they are
    let mut missing = Vec::new();
    match &source {
        Source::Character { name, character, items, passives } => {
            stage("new", &[name])?;
            frames("opening a build")?;
            for v in stage("import", &[character, items, passives])? {
                if let Value::Str(s) = v {
                    missing.push(String::from_utf8_lossy(&s).into_owned());
                }
            }
            frames("importing")?;
        }
        Source::Code(code) => {
            stage("new", &["POBT"])?;
            frames("opening a build")?;
            ask("open", &serde_json::json!({ "code": code, "name": "POBT" }))?;
        }
    }
    ask("watch.prepare", place)?;
    frames("calculating")?;
    let mut out = ask("watch.read", &Json::Null)?;
    out["review"] = ask("review.read", &Json::Null)?["findings"].take();
    out["missing"] = missing.into();
    if guide.is_object() {
        // each step changes this POB's build, then it is calculated: for each main skill of the stage, the character's own
        // use of it, the guide's gems on its tree, and on the guide's tree
        let mains = guide["mains"].as_array().cloned().unwrap_or_default();
        let step = |op: &str, args: &Json| -> Result<Json, String> {
            let done = ask(op, args)?;
            frames("calculating the guide")?;
            Ok(done)
        };
        let of_guide = || -> Result<Vec<Json>, String> {
            mains
                .iter()
                .map(|m| {
                    step("watch.skills", m)?;
                    // each time a gem fewer, or lower
                    while step("watch.fit", m)? == true {}
                    let has = step("watch.main", m)?;
                    ask("watch.damage", &serde_json::json!({ "gem": m["gem"], "guide": true, "has": has }))
                })
                .collect()
        };
        let mut mine = Vec::new();
        for m in &mains {
            let done = step("watch.mine", m)?;
            let mut d = ask("watch.damage", m)?;
            d["done"] = done;
            mine.push(d);
        }
        let skills = of_guide()?;
        step("watch.tree", guide)?;
        let tree = of_guide()?;
        let of = |i: usize| serde_json::json!({ "use": mains[i]["use"], "gem": mains[i]["gem"], "mine": mine[i], "skills": skills[i], "tree": tree[i] });
        out["guide"] = serde_json::json!({ "stage": guide["stage"], "mains": (0..mains.len()).map(of).collect::<Vec<_>>() });
    }
    Ok(out)
}
