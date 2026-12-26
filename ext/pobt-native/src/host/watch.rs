//! The character being played, calculated for the campaign page's checks: a Path of Building of its own, with no window,
//! on a thread of its own, takes the character (as `export` does, or a build code), is set to where the character is in
//! the campaign (`service/watch.lua`) and read. The build open in the editor is another one, in the service's; nothing is
//! saved, neither builds nor POB's settings.

use std::{
    path::PathBuf,
    sync::{Arc, atomic::Ordering},
};

use serde_json::Value as Json;

use super::{EXPORT, HOST, Shared, enter, frame, service};
use crate::lua::{self, Lua, Value};

/// The character to calculate.
pub enum Source {
    /// As an account's site gives it (`export`'s): the character, its items, its passives (both empty for Path of Exile 2's).
    Character { name: String, character: String, items: String, passives: String },
    /// A Path of Building build code.
    Code(String),
}

/// `source` calculated where it is in the campaign (`place`: `watch.prepare`'s arguments): `watch.read`'s answer, with what
/// the review found (`review`) and the items this POB does not know (`missing`). Beside the editor's POB, of either game;
/// the other game's waits meanwhile (`service::with_folder`).
pub fn calculate(pob_dir: PathBuf, source: Source, place: Json) -> Result<Json, String> {
    let dir = pob_dir.clone();
    service::with_folder(&dir, move |_| {
        lua::init(&pob_dir)?;
        std::thread::Builder::new()
            .name("pobt-watch".into())
            .stack_size(64 << 20)
            .spawn(move || {
                yield_to_the_game();
                let shared = Shared::new();
                shared.translate.store(false, Ordering::SeqCst);
                let l = Lua::new().ok_or("cannot create a Lua state")?;
                enter(l, &pob_dir, &shared);
                let out = calculate_in(l, &pob_dir, &shared, source, &place);
                HOST.with(|h| *h.borrow_mut() = None);
                l.close();
                out
            })
            .map_err(|e| e.to_string())?
            .join()
            .map_err(|_| "Path of Building stopped".to_string())?
    })
}

/// This thread runs when the game leaves the processor to it.
fn yield_to_the_game() {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_LOWEST};
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_LOWEST);
    }
}

fn calculate_in(l: Lua, pob_dir: &std::path::Path, shared: &Arc<Shared>, source: Source, place: &Json) -> Result<Json, String> {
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
    Ok(out)
}
