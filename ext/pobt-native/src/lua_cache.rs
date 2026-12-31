//! Path of Building's Lua kept as LuaJIT's bytecode between runs: its data files are tens of megabytes of source, parsed
//! again by each POB that starts (the build screens', the classic one, each worker of the pool). What a file compiled to
//! is kept in POBT's cache, never in POB's folder, a file each, its names and lines in it: errors read as they would.
//!
//! Kept code is used only for the source it was made of. A file of the size and time it had, in a POB of the same
//! `manifest.xml` (which every update of POB's rewrites), is taken for the same; any other is read, and its SHA-256
//! compared. LuaJIT checks nothing of bytecode it loads, so an entry has a checksum of its own, and is of the very
//! LuaJIT that made it. Whatever does not fit is compiled from its source, as without a cache.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        Arc, LazyLock, Mutex,
        atomic::{AtomicU64, Ordering},
        mpsc,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use sha2::{Digest, Sha256};

use crate::lua::{self, Lua};

const MAGIC: &[u8; 8] = b"POBTLJ01";
/// The magic, the source's size, time and SHA-256, its POB's manifest, whether its time tells it, and the checksum.
const HEAD: usize = 8 + 8 + 8 + 32 + 8 + 1 + 4;
/// A smaller source is compiled: about what opening one more file takes.
const LEAST: u64 = 16 << 10;
/// A file changed this short a time before it was read may change again within its time's precision: its time does not
/// tell it.
const SETTLED: Duration = Duration::from_secs(2);
/// The folders of kept code (one for each POB, LuaJIT and POBT) not deleted: the last used, and none unused for `OLD`.
const KEPT: usize = 6;
const OLD: Duration = Duration::from_secs(60 * 24 * 3600);
/// Touched by each POB that starts.
const USED: &str = "used";

struct Cache {
    dir: PathBuf,
    /// Of POB's `manifest.xml`; 0 without one.
    manifest: u64,
}

/// The cache of each Path of Building this process runs, by its folder.
static OPEN: LazyLock<Mutex<HashMap<PathBuf, Arc<Cache>>>> = LazyLock::new(Default::default);

/// Files to write, on a thread of their own: a POB that starts does not wait for them.
static WRITER: LazyLock<Option<mpsc::Sender<(PathBuf, Vec<u8>)>>> = LazyLock::new(|| {
    let (tx, rx) = mpsc::channel::<(PathBuf, Vec<u8>)>();
    let run = move || {
        for (file, bytes) in rx {
            if let Err(e) = write(&file, &bytes) {
                log::debug!("keeping compiled Lua in {}: {e}", file.display());
            }
        }
    };
    std::thread::Builder::new().name("pobt-lua-cache".into()).spawn(run).ok().map(|_| tx)
});

/// Written beside and renamed, so another process or thread reads the whole of it or the one before.
fn write(file: &Path, bytes: &[u8]) -> std::io::Result<()> {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let part = file.with_extension(format!("{}-{}.part", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)));
    let done = std::fs::write(&part, bytes).and_then(|()| std::fs::rename(&part, file));
    if done.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    done
}

fn hex(hash: &[u8], bytes: usize) -> String {
    hash.iter().take(bytes).map(|b| format!("{b:02x}")).collect()
}

/// The first 8 bytes of a hash of `bytes`.
fn short(bytes: &[u8]) -> u64 {
    u64::from_le_bytes(Sha256::digest(bytes)[..8].try_into().unwrap())
}

fn nanos(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos() as u64)
}

fn root() -> PathBuf {
    match crate::settings::own_dir() {
        // a test's, gone with its other files
        Some(own) if !crate::settings::is_app() => own.join("lua-cache"),
        _ => crate::images::cache_dir().join("lua"),
    }
}

/// Which LuaJIT runs `l`: its version and system, the head of the bytecode it writes (its format, and whether it is a
/// GC64 one), and the library it is of.
fn runtime(l: Lua) -> Option<Vec<u8>> {
    const ASK: &[u8] = b"return jit.version .. ' ' .. jit.os .. ' ' .. jit.arch .. ' ' .. string.dump(function() end):sub(1, 5)";
    let base = l.top();
    let mut out = match l.load(ASK, "pobt/runtime").and_then(|()| l.pcall(0, 1)) {
        Ok(()) => l.bytes(-1).map(<[u8]>::to_vec),
        Err(_) => None,
    }?;
    l.set_top(base);
    out.push(size_of::<usize>() as u8);
    let dll = lua::loaded_from().and_then(|d| std::fs::metadata(d.join("lua51.dll")).ok());
    if let Some(m) = dll {
        out.extend(m.len().to_le_bytes());
        out.extend(m.modified().map_or(0, nanos).to_le_bytes());
    }
    Some(out)
}

/// Readies the cache for the POB in `pob_dir`, which `l` is to run: each time one starts, as an update may have gone in.
pub fn open(l: Lua, pob_dir: &Path) {
    let mut caches = OPEN.lock().unwrap_or_else(|e| e.into_inner());
    let Some(runtime) = runtime(l) else {
        caches.remove(pob_dir);
        return;
    };
    let mut key = Sha256::new();
    for part in [pob_dir.to_string_lossy().as_bytes(), &runtime, env!("CARGO_PKG_VERSION").as_bytes()] {
        key.update((part.len() as u64).to_le_bytes());
        key.update(part);
    }
    let root = root();
    let dir = root.join(hex(&key.finalize(), 8));
    if std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(dir.join(USED), b"")).is_err() {
        caches.remove(pob_dir);
        return;
    }
    let manifest = std::fs::read(pob_dir.join("manifest.xml")).map_or(0, |b| short(&b));
    if !caches.values().any(|c| c.dir == dir) {
        prune(&root, &dir);
    }
    caches.insert(pob_dir.to_path_buf(), Arc::new(Cache { dir, manifest }));
}

/// Deletes the folders no POB used of late, and what a process that died left half written in `current`.
fn prune(root: &Path, current: &Path) {
    let list = |dir: &Path| std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).collect::<Vec<_>>();
    let time = |file: &Path| std::fs::metadata(file).and_then(|m| m.modified()).unwrap_or(UNIX_EPOCH);
    let age = |t: SystemTime| t.elapsed().unwrap_or_default();
    let mut others: Vec<_> = list(root).into_iter().filter(|d| d != current).map(|d| (time(&d.join(USED)), d)).collect();
    others.sort_by(|a, b| b.cmp(a));
    for (i, (used, dir)) in others.iter().enumerate() {
        if i + 1 >= KEPT || age(*used) > OLD {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
    for file in list(current) {
        if file.extension().is_some_and(|e| e == "part") && age(time(&file)) > Duration::from_secs(3600) {
            let _ = std::fs::remove_file(file);
        }
    }
}

/// What an entry says of the source it was made of.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Source {
    size: u64,
    time: u64,
    hash: [u8; 32],
    manifest: u64,
    /// Its time tells it: it was not changed just before it was read.
    settled: bool,
}

/// Of an entry's head (less the checksum) and its code.
fn checksum(head: &[u8], code: &[u8]) -> u32 {
    let mut crc = flate2::Crc::new();
    crc.update(head);
    crc.update(code);
    crc.sum()
}

fn entry(s: &Source, code: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(HEAD + code.len());
    out.extend(MAGIC);
    out.extend(s.size.to_le_bytes());
    out.extend(s.time.to_le_bytes());
    out.extend(s.hash);
    out.extend(s.manifest.to_le_bytes());
    out.push(s.settled as u8);
    out.extend(checksum(&out, code).to_le_bytes());
    out.extend(code);
    out
}

/// The source an entry was made of and its code; none of one damaged or cut short.
fn parse(bytes: &[u8]) -> Option<(Source, &[u8])> {
    let (head, code) = bytes.split_at_checked(HEAD)?;
    let (head, sum) = head.split_at(HEAD - 4);
    if !head.starts_with(MAGIC) || code.is_empty() || sum != checksum(head, code).to_le_bytes() {
        return None;
    }
    let num = |at: usize| u64::from_le_bytes(head[at..at + 8].try_into().unwrap());
    let source = Source { size: num(8), time: num(16), hash: head[24..56].try_into().unwrap(), manifest: num(56), settled: head[64] != 0 };
    Some((source, code))
}

fn hash_file(path: &Path) -> Option<[u8; 32]> {
    let mut hash = Sha256::new();
    std::io::copy(&mut std::fs::File::open(path).ok()?, &mut hash).ok()?;
    Some(hash.finalize().into())
}

/// `Lua::load_file` for a file of the POB in `pob_dir`, from what it compiled to before when that is kept.
pub fn load_file(l: Lua, pob_dir: &Path, path: &Path, name: &str) -> Result<(), String> {
    let cache = OPEN.lock().unwrap_or_else(|e| e.into_inner()).get(pob_dir).cloned();
    let (Some(cache), Ok(meta)) = (cache, std::fs::metadata(path)) else {
        return l.load_file(path, name);
    };
    let Ok(modified) = meta.modified() else { return l.load_file(path, name) };
    if meta.len() < LEAST || !path.starts_with(pob_dir) {
        return l.load_file(path, name);
    }
    let settled = SystemTime::now().duration_since(modified).is_ok_and(|age| age > SETTLED);
    let now = |hash| Source { size: meta.len(), time: nanos(modified), hash, manifest: cache.manifest, settled };
    let keep = |source: &Source, code: &[u8], file: PathBuf| {
        if let Some(writer) = &*WRITER {
            let _ = writer.send((file, entry(source, code)));
        }
    };
    // the chunk's name is in the code
    let file = cache.dir.join(format!("{}.ljbc", hex(&Sha256::digest(format!("{name}\0{}", path.display())), 16)));
    if let Ok(bytes) = std::fs::read(&file)
        && let Some((was, code)) = parse(&bytes)
    {
        let same = was.settled && was == now(was.hash);
        let moved = !same && was.size == meta.len() && hash_file(path) == Some(was.hash);
        if (same || moved) && l.load(code, name).is_ok() {
            if moved && was != now(was.hash) {
                keep(&now(was.hash), code, file);
            }
            return Ok(());
        }
    }
    let mut hash = Sha256::new();
    let mut read = 0;
    l.load_file_heard(path, name, &mut |piece| {
        hash.update(piece);
        read += piece.len() as u64;
    })?;
    // dumped before it runs, as LuaJIT rewrites what it runs; a file changed meanwhile is not kept
    if read == meta.len()
        && let Some(code) = l.dump()
    {
        keep(&now(hash.finalize().into()), &code, file);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SOURCE: Source = Source { size: 20_000, time: 7, hash: [3; 32], manifest: 9, settled: true };

    #[test]
    fn an_entry_reads_back() {
        let bytes = entry(&SOURCE, b"\x1bLJcode");
        assert_eq!(parse(&bytes), Some((SOURCE, &b"\x1bLJcode"[..])));
    }

    /// Any byte of it changed, or its end missing: not loaded.
    #[test]
    fn a_damaged_entry_is_none() {
        let bytes = entry(&SOURCE, b"\x1bLJcode");
        for i in 0..bytes.len() {
            let mut bad = bytes.clone();
            bad[i] ^= 1;
            assert_eq!(parse(&bad), None, "byte {i}");
            assert_eq!(parse(&bytes[..i]), None, "cut at {i}");
        }
    }

    /// A file loaded again from what is kept is the same function, its name and lines too, and a file changed is read
    /// anew. Needs `POB_DIR` for its LuaJIT; skipped without it.
    #[test]
    fn loads_what_the_source_says() {
        let Some(pob) = std::env::var_os("POB_DIR").map(PathBuf::from) else {
            eprintln!("POB_DIR not set: skipped");
            return;
        };
        lua::init(&pob).unwrap();
        let dir = std::env::temp_dir().join(format!("pobt-lua-cache-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("a.lua");
        // over `LEAST`, its first line POB's
        let source = |v: u32| format!("#@ SimpleGraphic\n--{}\nlocal i = debug.getinfo(1, 'Sl')\nreturn {v}, i.source, i.currentline\n", "x".repeat(20_000));
        let l = Lua::new().unwrap();
        open(l, &dir);
        let cache = OPEN.lock().unwrap()[&dir].dir.clone();
        let kept = || std::fs::read_dir(&cache).unwrap().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "ljbc")).count();
        let run = || {
            load_file(l, &dir, &path, "Data/a.lua").unwrap();
            l.pcall(0, 3).unwrap();
            let out = (l.num(-3), l.string(-2).unwrap(), l.num(-1));
            l.set_top(0);
            out
        };
        std::fs::write(&path, source(1)).unwrap();
        assert_eq!(run(), (1.0, "@Data/a.lua".into(), 3.0));
        for _ in 0..200 {
            if kept() == 1 {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(kept(), 1);
        assert_eq!(run(), (1.0, "@Data/a.lua".into(), 3.0));
        // as long, and just as new: only its content tells it
        std::fs::write(&path, source(2)).unwrap();
        assert_eq!(run(), (2.0, "@Data/a.lua".into(), 3.0));
        l.close();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
