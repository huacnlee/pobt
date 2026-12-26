//! The tree's node power on more than one core: a pool of Paths of Building beside the service (service.rs), each on
//! a thread of its own with a Lua state booted as the service's is, holding the build the service sent last (its XML).
//! `service/pool.lua` on the service cuts the calculation into chunks of nodes; the workers and the service itself
//! take them from one queue (`pool.work` in each), and the service puts the answers together as POB's own
//! PowerBuilder would have left them. Workers start when a calculation first asks for them and stop after
//! `IDLE` with nothing to do, each a whole POB in memory (300 to 400 MB once collected).
//!
//! `POBT_POOL` sets how many workers there are (0: none, the service calculates alone as POB does); by default half
//! the cores, at most 4. The idea of workers loaded from the main build's saved XML and fed chunks from one queue
//! comes from pob-redux's pool (MIT, crates/pob-engine/src/pool.rs); the code is POBT's own.

use std::{
    collections::VecDeque,
    path::PathBuf,
    sync::{
        Arc, Condvar, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};

use super::{Shared, enter, service};
use crate::lua::Lua;

/// A worker with nothing to do for this long stops, its POB's memory given back.
const IDLE: Duration = Duration::from_secs(120);

/// The work of one calculation: its chunks still to take, the answers not yet read, and how many are not answered.
#[derive(Default)]
struct Queue {
    /// Each calculation's own number: what a worker answers for an older one is dropped.
    generation: u64,
    xml: Arc<String>,
    /// The base of the service's calculator (`pool.check`), as Lua source.
    base: Arc<String>,
    chunks: VecDeque<String>,
    answers: Vec<String>,
    /// Chunks not answered yet (queued or being calculated).
    open: usize,
    total: usize,
    /// Why a worker failed, if one did (its chunk went back on the queue).
    failed: Option<String>,
}

struct Pool {
    pob_dir: PathBuf,
    queue: Mutex<Queue>,
    /// Workers wait on it for chunks.
    work: Condvar,
    /// The service waits on it for answers.
    answered: Condvar,
    alive: AtomicUsize,
    stopping: std::sync::atomic::AtomicBool,
    threads: Mutex<Vec<std::thread::JoinHandle<()>>>,
}

static POOL: Mutex<Option<Arc<Pool>>> = Mutex::new(None);
/// The workers wanted (`set_size`); `usize::MAX`: `POBT_POOL`, else the default.
static SIZE: AtomicUsize = AtomicUsize::new(usize::MAX);

/// How many workers a calculation uses: `set_size`'s, else `POBT_POOL`'s, else half the cores, at most 4.
pub fn size() -> usize {
    let set = SIZE.load(Ordering::Relaxed);
    if set != usize::MAX {
        return set;
    }
    if let Some(n) = std::env::var("POBT_POOL").ok().and_then(|v| v.trim().parse::<usize>().ok()) {
        return n.min(16);
    }
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(2);
    (cores / 2).clamp(1, 4)
}

/// Sets how many workers a calculation uses (0: none), for the rest of the run; workers beyond it stop when idle.
pub fn set_size(n: usize) {
    SIZE.store(n.min(16), Ordering::Relaxed);
}

/// The pool of the service running on `pob_dir`, made if there is none (another game's is stopped first).
fn pool(pob_dir: &std::path::Path) -> Arc<Pool> {
    let mut slot = POOL.lock().unwrap();
    if let Some(p) = slot.as_ref().filter(|p| p.pob_dir == pob_dir) {
        return p.clone();
    }
    if let Some(old) = slot.take() {
        stop(&old);
    }
    let p = Arc::new(Pool {
        pob_dir: pob_dir.to_path_buf(),
        queue: Mutex::new(Queue::default()),
        work: Condvar::new(),
        answered: Condvar::new(),
        alive: AtomicUsize::new(0),
        stopping: false.into(),
        threads: Mutex::new(Vec::new()),
    });
    *slot = Some(p.clone());
    p
}

fn stop(p: &Arc<Pool>) {
    p.stopping.store(true, Ordering::SeqCst);
    {
        let mut q = p.queue.lock().unwrap();
        q.chunks.clear();
        q.generation += 1;
    }
    p.work.notify_all();
    p.answered.notify_all();
    let threads = std::mem::take(&mut *p.threads.lock().unwrap());
    for t in threads {
        let _ = t.join();
    }
}

/// Stops every worker (the service stops, or goes to another POB), waiting for each.
pub fn shutdown() {
    if let Some(p) = POOL.lock().unwrap().take() {
        stop(&p);
    }
}

/// Starts workers until there are `want`.
fn spawn(p: &Arc<Pool>, want: usize) {
    let mut threads = p.threads.lock().unwrap();
    threads.retain(|t| !t.is_finished());
    while p.alive.load(Ordering::SeqCst) < want {
        p.alive.fetch_add(1, Ordering::SeqCst);
        let pool = p.clone();
        let index = threads.len();
        match std::thread::Builder::new().name(format!("pobt-pool-{index}")).stack_size(64 << 20).spawn(move || worker(pool)) {
            Ok(t) => threads.push(t),
            Err(e) => {
                p.alive.fetch_sub(1, Ordering::SeqCst);
                log::warn!("starting a node power worker: {e}");
                break;
            }
        }
    }
}

fn worker(p: Arc<Pool>) {
    let started = Instant::now();
    let shared = Shared::new();
    shared.translate.store(false, Ordering::SeqCst);
    let Some(l) = Lua::new() else {
        p.alive.fetch_sub(1, Ordering::SeqCst);
        return;
    };
    if let Err(e) = enter(l, &p.pob_dir, &shared).and_then(|()| service::boot(l, &p.pob_dir, &shared, true)) {
        log::warn!("a node power worker could not start: {e}");
        p.queue.lock().unwrap().failed = Some(e);
        p.answered.notify_all();
        quit(&p, l);
        return;
    }
    log::info!("node power worker ready in {:?}", started.elapsed());
    // The build this worker holds: the XML it opened.
    let mut held: Option<Arc<String>> = None;
    // The calculation this worker checked its build against (its generation), and whether they matched.
    let mut checked: Option<(u64, bool)> = None;
    let trace = std::env::var_os("POBT_POOL_TRACE").is_some();
    loop {
        // a calculation with chunks left, unless this worker's build did not match it
        let (generation, xml, base) = {
            let mut q = p.queue.lock().unwrap();
            let idle = Instant::now();
            loop {
                if p.stopping.load(Ordering::SeqCst) {
                    drop(q);
                    quit(&p, l);
                    return;
                }
                if !q.chunks.is_empty() && checked != Some((q.generation, false)) {
                    break (q.generation, q.xml.clone(), q.base.clone());
                }
                // nothing to do for a while: this one stops
                let waited = idle.elapsed();
                if waited >= IDLE {
                    drop(q);
                    quit(&p, l);
                    return;
                }
                q = p.work.wait_timeout(q, IDLE - waited).unwrap().0;
            }
        };
        // once a calculation: its build opened (unless held already), and its base checked
        if checked.map(|c| c.0) != Some(generation) {
            let t0 = Instant::now();
            let same = (|| -> Result<bool, String> {
                if !held.as_ref().is_some_and(|h| Arc::ptr_eq(h, &xml)) {
                    held = None;
                    let opened = service::run(l, &shared, "open", &serde_json::json!({ "xml": &*xml }).to_string())?;
                    answer_of(&opened)?;
                    // what `open` keeps of the build it closed: never asked for here
                    let _ = service::run(l, &shared, "closed", "{}");
                    held = Some(xml.clone());
                }
                let out = service::run(l, &shared, "pool.check", &serde_json::json!({ "base": &*base }).to_string())?;
                let v = answer_of(&out)?;
                if trace && v["same"] != true {
                    eprintln!("[pool] the build differs from the service's at {}", v["at"]);
                }
                Ok(v["same"] == true)
            })();
            if trace {
                eprintln!("[pool {:?}] ready for the calculation in {:?}: {same:?}", std::thread::current().name(), t0.elapsed());
            }
            // a build this POB could not open: the service calculates it
            let same = same.unwrap_or_else(|e| {
                log::warn!("a node power worker could not take the build: {e}");
                held = None;
                false
            });
            checked = Some((generation, same));
            continue;
        }
        let chunk = {
            let mut q = p.queue.lock().unwrap();
            if q.generation != generation {
                continue;
            }
            match q.chunks.pop_front() {
                Some(c) => c,
                None => continue,
            }
        };
        let t0 = Instant::now();
        let answer = service::run(l, &shared, "pool.work", &chunk).and_then(|out| match answer_of(&out)? {
            serde_json::Value::String(s) => Ok(s),
            v => Err(format!("pool.work answered {v}")),
        });
        if trace {
            eprintln!("[pool {:?}] chunk {} in {:?}", std::thread::current().name(), chunk.len(), t0.elapsed());
        }
        let mut q = p.queue.lock().unwrap();
        match answer {
            Ok(text) => {
                if q.generation == generation {
                    q.answers.push(text);
                    q.open = q.open.saturating_sub(1);
                }
                let empty = q.chunks.is_empty();
                drop(q);
                p.answered.notify_all();
                if empty {
                    // between calculations, what the last one left is collected
                    let base = l.top();
                    if l.load(b"collectgarbage('collect')", "pobt/pool").is_ok() {
                        let _ = l.pcall(0, 0);
                    }
                    l.set_top(base);
                }
            }
            Err(e) => {
                // the chunk goes back for another (the service takes chunks too), and this worker stops
                log::warn!("a node power worker failed: {e}");
                if q.generation == generation {
                    q.chunks.push_front(chunk);
                    q.failed = Some(e);
                }
                drop(q);
                p.answered.notify_all();
                p.work.notify_one();
                quit(&p, l);
                return;
            }
        }
    }
}

/// A build's XML less what POB writes of its results (`<PlayerStat>`, `<MinionStat>`: its sidebar's stats) and the
/// view it was saved in (each chunk gives the view it is calculated in): two builds the same in this calculate the same.
fn essence(xml: &str) -> String {
    let mut out = String::with_capacity(xml.len());
    for line in xml.lines() {
        let t = line.trim_start();
        if t.starts_with("<PlayerStat ") || t.starts_with("<MinionStat ") {
            continue;
        }
        match line.find(" viewMode=\"") {
            Some(at) => {
                let rest = &line[at + 11..];
                out.push_str(&line[..at]);
                out.push_str(rest.find('"').map_or("", |end| &rest[end + 1..]));
            }
            None => out.push_str(line),
        }
        out.push('\n');
    }
    out
}

/// `{ ok }` of an answer, or its `err`.
fn answer_of(json: &str) -> Result<serde_json::Value, String> {
    let mut v: serde_json::Value = serde_json::from_str(json).map_err(|e| format!("{e}: {json}"))?;
    if let Some(e) = v.get("err") {
        return Err(e.as_str().map(str::to_owned).unwrap_or_else(|| e.to_string()));
    }
    Ok(v["ok"].take())
}

fn quit(p: &Pool, l: Lua) {
    super::HOST.with(|h| *h.borrow_mut() = None);
    l.close();
    p.alive.fetch_sub(1, Ordering::SeqCst);
}

/// Gives the service's Lua state `__pobt_pool(command, ...)`, which `service/pool.lua` runs the pool with:
/// - `"size"`: how many workers a calculation uses (0: the pool is off); `"setSize", n` sets it.
/// - `"submit", xml, chunks, base`: a new calculation of the build `xml` in `chunks` (a list of `pool.work`'s
///   arguments), dropping the one before; workers are started as wanted. A worker whose build's calculator has
///   another `base` than the service's (`pool.check`) takes none of its chunks.
/// - `"take"`: a chunk for the service to calculate itself (nil: none left), answered by `"done"`.
/// - `"poll", ms`: the answers come since the last poll (a list), the chunks not answered yet, and why a worker
///   failed (nil: none); waits up to `ms` for one when none came.
/// - `"cancel"`: drops the calculation.
pub(super) fn install(l: Lua) {
    l.push_fn(n_pool);
    l.set_global("__pobt_pool");
}

crate::native!(n_pool, |l| {
    let command = l.string(1).unwrap_or_default();
    let Some(dir) = service::pob_dir() else {
        l.push_nil();
        return 1;
    };
    match command.as_str() {
        "size" => {
            l.push_int(size() as i64);
            1
        }
        "setSize" => {
            set_size(l.num_or(2, 0.0).max(0.0) as usize);
            0
        }
        "submit" => {
            let xml = l.string(2).unwrap_or_default();
            let base = l.string(4).unwrap_or_default();
            let mut chunks = VecDeque::new();
            for i in 1..=l.len(3) as i32 {
                l.raw_geti(3, i);
                chunks.push_back(l.string(-1).unwrap_or_default());
                l.pop(1);
            }
            let p = pool(&dir);
            p.stopping.store(false, Ordering::SeqCst);
            let generation = {
                let mut q = p.queue.lock().unwrap();
                q.generation += 1;
                // the same build as the workers hold, but for what is no input of the calculation: no reload
                if essence(&q.xml) != essence(&xml) {
                    q.xml = Arc::new(xml);
                }
                q.base = Arc::new(base);
                q.open = chunks.len();
                q.total = chunks.len();
                q.chunks = chunks;
                q.answers.clear();
                q.failed = None;
                q.generation
            };
            spawn(&p, size());
            p.work.notify_all();
            l.push_int(generation as i64);
            1
        }
        "take" => {
            let p = pool(&dir);
            let chunk = p.queue.lock().unwrap().chunks.pop_front();
            match chunk {
                Some(c) => l.push_str(&c),
                None => l.push_nil(),
            }
            1
        }
        "done" => {
            let p = pool(&dir);
            let mut q = p.queue.lock().unwrap();
            q.open = q.open.saturating_sub(1);
            0
        }
        "poll" => {
            let ms = l.num_or(2, 0.0).max(0.0) as u64;
            let p = pool(&dir);
            let mut q = p.queue.lock().unwrap();
            if q.answers.is_empty() && q.open > 0 && ms > 0 {
                q = p.answered.wait_timeout(q, Duration::from_millis(ms)).unwrap().0;
            }
            let answers = std::mem::take(&mut q.answers);
            let (open, failed) = (q.open, q.failed.take());
            drop(q);
            l.new_table();
            for (i, a) in answers.iter().enumerate() {
                l.push_str(a);
                l.raw_seti(-2, i as i32 + 1);
            }
            l.push_int(open as i64);
            match failed {
                Some(f) => l.push_str(&f),
                None => l.push_nil(),
            }
            3
        }
        "cancel" => {
            if let Some(p) = POOL.lock().unwrap().as_ref() {
                let mut q = p.queue.lock().unwrap();
                q.generation += 1;
                q.chunks.clear();
                q.answers.clear();
                q.open = 0;
            }
            0
        }
        _ => {
            l.push_nil();
            1
        }
    }
});

#[cfg(test)]
mod tests {
    #[test]
    fn essence_leaves_out_results_and_view() {
        let a = "<Build level=\"90\" viewMode=\"TREE\" className=\"Witch\">\n\t<PlayerStat stat=\"Life\" value=\"1\"/>\n</Build>";
        let b = "<Build level=\"90\" viewMode=\"CALCS\" className=\"Witch\">\n\t<PlayerStat stat=\"Life\" value=\"2\"/>\n</Build>";
        assert_eq!(super::essence(a), super::essence(b));
        assert_eq!(super::essence(a), "<Build level=\"90\" className=\"Witch\">\n</Build>\n");
        assert_ne!(super::essence(a), super::essence(&a.replace("90", "91")));
    }
}
