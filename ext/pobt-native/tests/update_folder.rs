// The update check of one Path of Building never writes into the folder of another. The check is a sub script on a
// thread of its own, which outlives the service that started it: left without an answer to where POB is, it once took
// the process's working directory, which was the other game's by then, downloaded its update there, and the next start
// put it in. On two copies of `POB2_DIR`, in the temporary folder, that differ in their address and in one file
// (`Data/Whose.lua`), and an update server of the test's own: skipped without it (or `POB_DIR`).
use pobt_native::{host::{self, Shared, export, service::{request, start, status}}, settings::{Game, update_copy}};
use serde_json::json;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    sync::{Arc, Condvar, Mutex, atomic::{AtomicUsize, Ordering}},
    time::{Duration, Instant},
};

/// The service is one for the process: its tests go one after another.
static ONE: Mutex<()> = Mutex::new(());

/// An update server: files by address; those under a held folder (`/a/`) wait until it is let go.
#[derive(Default)]
struct Server {
    files: Mutex<HashMap<String, Vec<u8>>>,
    asked: Mutex<Vec<String>>,
    held: Mutex<Option<String>>,
    let_go: Condvar,
}

impl Server {
    fn start() -> (Arc<Self>, String) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let root = format!("http://{}", listener.local_addr().unwrap());
        let server = Arc::new(Self::default());
        let s = server.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let s = s.clone();
                std::thread::spawn(move || {
                    let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                    let first = lines.next().and_then(Result::ok).unwrap_or_default();
                    while lines.next().and_then(Result::ok).is_some_and(|l| !l.is_empty()) {}
                    let path = first.split(' ').nth(1).unwrap_or("").replace("%2F", "/");
                    s.asked.lock().unwrap().push(path.clone());
                    let held = s.held.lock().unwrap();
                    drop(s.let_go.wait_while(held, |h| h.as_ref().is_some_and(|h| path.starts_with(h.as_str()))).unwrap());
                    let file = s.files.lock().unwrap().get(&path).cloned();
                    let (code, body) = file.map_or(("404 Not Found", Vec::new()), |b| ("200 OK", b));
                    let mut stream = stream;
                    let _ = write!(stream, "HTTP/1.1 {code}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                    let _ = stream.write_all(&body);
                });
            }
        });
        (server, root)
    }

    fn hold(&self, folder: Option<&str>) {
        *self.held.lock().unwrap() = folder.map(String::from);
        self.let_go.notify_all();
    }

    fn asked(&self, path: &str) -> bool {
        self.asked.lock().unwrap().iter().any(|p| p == path)
    }
}

fn sha1(data: &str) -> String {
    use sha1::Digest;
    sha1::Sha1::digest(data.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

fn whose(name: &str, version: u32) -> String {
    format!("return \"{name} {version}\"\n")
}

fn manifest(root: &str, name: &str, version: u32) -> String {
    let mut xml = format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<PoBVersion>\n\t<Version number=\"{version}\" platform=\"win32\" branch=\"master\"/>\n");
    for part in ["default", "program"] {
        xml += &format!("\t<Source part=\"{part}\" url=\"{root}/{name}/\"/>\n");
    }
    xml + &format!("\t<File name=\"Data/Whose.lua\" part=\"program\" sha1=\"{}\"/>\n</PoBVersion>\n", sha1(&whose(name, version)))
}

/// A copy of the Path of Building in `from` without its art, of version 1 of `name`; version `online` is on the server.
fn copy(from: &Path, name: &str, server: &Server, root: &str, online: u32) -> PathBuf {
    fn files(from: &Path, to: &Path) {
        std::fs::create_dir_all(to).unwrap();
        for entry in std::fs::read_dir(from).unwrap().flatten() {
            let (path, file) = (entry.path(), entry.file_name());
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
            if entry.file_type().unwrap().is_dir() {
                if file != "Update" && file != "Builds" {
                    files(&path, &to.join(file));
                }
            } else if !matches!(ext.as_str(), "png" | "zst" | "jpg" | "jpeg" | "webp" | "bin" | "zip") && file != "Settings.xml" {
                std::fs::copy(&path, to.join(file)).unwrap();
            }
        }
    }
    // a folder of its own for each test: a process keeps the DLLs it loaded from one; named as many are, which no code
    // page of Windows holds all of
    static COPIES: AtomicUsize = AtomicUsize::new(0);
    let to = std::env::temp_dir().join(format!("pobt-update-{}-{}{name}-流放之路 패스 é", std::process::id(), COPIES.fetch_add(1, Ordering::Relaxed)));
    files(from, &to);
    std::fs::write(to.join("manifest.xml"), manifest(root, name, 1)).unwrap();
    std::fs::write(to.join("Data/Whose.lua"), whose(name, 1)).unwrap();
    std::fs::write(to.join("changelog.txt"), name).unwrap();
    // there since its first update, as in any that has been used
    std::fs::create_dir(to.join("Update")).unwrap();
    let mut on = server.files.lock().unwrap();
    on.insert(format!("/{name}/manifest.xml"), manifest(root, name, online).into_bytes());
    on.insert(format!("/{name}/changelog.txt"), name.into());
    on.insert(format!("/{name}/Data/Whose.lua"), whose(name, online).into_bytes());
    to
}

fn until(what: &str, mut done: impl FnMut() -> bool) {
    let begin = Instant::now();
    while !done() {
        assert!(begin.elapsed() < Duration::from_secs(60), "waited too long for {what}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn ready(dir: &Path) {
    assert_eq!(start(dir.to_path_buf()), "");
    until("Path of Building", || !status().contains("\"loading\""));
    assert!(status().contains("\"ready\""), "{}", status());
}

fn ask(op: &str) -> serde_json::Value {
    let answer = tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(request(op.into(), "{}".into()));
    serde_json::from_str::<serde_json::Value>(&answer).unwrap()["ok"].clone()
}

struct Two {
    server: Arc<Server>,
    a: PathBuf,
    b: PathBuf,
    _one: std::sync::MutexGuard<'static, ()>,
}

/// `a` with an update online, held until `let_go`, and `b` with none.
fn two() -> Option<Two> {
    let Some(from) = std::env::var_os("POB2_DIR").or_else(|| std::env::var_os("POB_DIR")).map(PathBuf::from) else {
        eprintln!("skipped: no POB2_DIR or POB_DIR");
        return None;
    };
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    // the test's own server, whatever proxy the system has
    unsafe { std::env::set_var("NO_PROXY", "127.0.0.1") };
    let (server, root) = Server::start();
    let a = copy(&from, "a", &server, &root, 2);
    let b = copy(&from, "b", &server, &root, 1);
    update_copy(&a);
    update_copy(&b);
    server.hold(Some("/a/"));
    Some(Two { server, a, b, _one })
}

impl Two {
    /// `b` is as it was, and stays so once it starts again.
    fn b_is_its_own(&self) {
        self.server.hold(None);
        // what `a`'s check does from here, it does by now
        std::thread::sleep(Duration::from_secs(3));
        let asked = self.server.asked.lock().unwrap().clone();
        let left: Vec<_> = std::fs::read_dir(self.b.join("Update")).into_iter().flatten().flatten().map(|e| e.file_name()).collect();
        assert_eq!(start(self.a.clone()), "");
        ready(&self.b);
        let read = |file: &str| std::fs::read_to_string(self.b.join(file)).unwrap();
        let now = (read("Data/Whose.lua"), read("changelog.txt"), read("manifest.xml").contains("/b/"));
        assert_eq!(now, (whose("b", 1), "b".into(), true), "left in b's folder: {left:?}; asked for: {asked:?}");
        assert!(left.is_empty(), "left in b's folder: {left:?}; asked for: {asked:?}");
    }
}

impl Drop for Two {
    fn drop(&mut self) {
        self.server.hold(None);
        let _ = std::fs::remove_dir_all(&self.a);
        let _ = std::fs::remove_dir_all(&self.b);
    }
}

/// The game is switched while the first one's Path of Building is still loading.
#[test]
fn switching_while_it_loads() {
    let Some(two) = two() else { return };
    assert_eq!(start(two.a.clone()), "");
    ready(&two.b);
    two.b_is_its_own();
}

/// The game is switched while the first one's update is being checked.
#[test]
fn switching_while_it_checks() {
    let Some(two) = two() else { return };
    ready(&two.a);
    until("the check", || two.server.asked("/a/manifest.xml"));
    ready(&two.b);
    two.b_is_its_own();
}

/// A character of one game is made a build beside the build editor of the other.
#[test]
fn exporting_beside_the_other_game() {
    let Some(two) = two() else { return };
    ready(&two.b);
    // as each game's site gives one
    let (char, items, passives) = if two.a.join(Game::Poe2.exe()).is_file() {
        let passives = json!({ "hashes": [], "specialisations": {}, "skill_overrides": {}, "jewel_data": {}, "quest_stats": [] });
        let char = json!({ "name": "Other", "class": "Witch", "level": 10, "league": "Standard", "equipment": [], "skills": [], "jewels": [], "passives": passives });
        (char, String::new(), String::new())
    } else {
        let char = json!({ "name": "Other", "class": "Witch", "classId": 3, "ascendancyClass": 0, "level": 10, "league": "Standard" });
        let passives = json!({ "hashes": [], "items": [], "mastery_effects": {}, "jewel_data": {} });
        (char, json!({ "items": [] }).to_string(), passives.to_string())
    };
    export(two.a.clone(), "Other".into(), char.to_string(), items, passives, |_| {}).unwrap();
    two.b_is_its_own();
}

/// A check left to run still finds, brings and puts in the update of its own folder.
#[test]
fn its_own_update_goes_in() {
    let Some(two) = two() else { return };
    ready(&two.a);
    two.server.hold(None);
    until("the update", || ask("pobUpdate")["available"].as_str().is_some_and(|a| !a.is_empty()));
    let u = ask("pobUpdate");
    assert_eq!((&u["version"], &u["next"], &u["available"]), (&json!("1"), &json!("2"), &json!("normal")), "{u}");
    assert_eq!(pobt_native::host::service::apply_update(), "");
    assert_eq!(std::fs::read_to_string(two.a.join("Data/Whose.lua")).unwrap(), whose("a", 2));
    ready(&two.a);
    assert_eq!(ask("pobUpdate")["version"], "2");
}

/// The other game's update, whole, as an older POBT left it in the folder `dir`.
fn leave_the_others(dir: &Path, two: &Two) {
    let d = dir.display().to_string().replace('\\', "/");
    let other = [Game::Poe1, Game::Poe2].into_iter().find(|g| !dir.join(g.exe()).is_file()).unwrap();
    let text = two.server.files.lock().unwrap()["/a/manifest.xml"].clone();
    let exe = format!("<File name=\"{}\" part=\"runtime\" sha1=\"1\"/></PoBVersion>", other.exe().replace(' ', "{space}"));
    let update = dir.join("Update");
    std::fs::write(update.join("manifest.xml"), String::from_utf8(text).unwrap().replace("</PoBVersion>", &exe)).unwrap();
    std::fs::write(update.join("Data{slash}Whose.lua"), whose("a", 2)).unwrap();
    let ops = format!("move \"{d}/Update/Data{{slash}}Whose.lua\" \"{d}/Data/Whose.lua\"\nmove \"{d}/Update/manifest.xml\" \"{d}/manifest.xml\"");
    std::fs::write(update.join("opFile.txt"), ops).unwrap();
}

/// What an older POBT left of the other game's update is thrown away at the first start after POBT's own update: that
/// Path of Building runs as it was, and the builds kept in its folder stay.
#[test]
fn what_an_older_pobt_left_is_thrown_away() {
    let Some(two) = two() else { return };
    let build = two.b.join("Builds/Mine.xml");
    std::fs::create_dir_all(build.parent().unwrap()).unwrap();
    std::fs::write(&build, "<PathOfBuilding/>").unwrap();
    leave_the_others(&two.b, &two);
    ready(&two.b);
    let read = |file: &str| std::fs::read_to_string(two.b.join(file)).unwrap();
    assert_eq!(read("Data/Whose.lua"), whose("b", 1));
    assert!(read("manifest.xml").contains("/b/"));
    assert!(!two.b.join("Update/opFile.txt").exists() && !two.b.join("Update/manifest.xml").exists());
    assert_eq!(std::fs::read_to_string(&build).unwrap(), "<PathOfBuilding/>");
}

/// The classic window's Update button puts in the update of its own folder, and none of the other game's.
#[test]
fn the_classic_ones_button() {
    let Some(two) = two() else { return };
    two.server.hold(None);
    let classic = Shared::new();
    let thread = host::start(two.a.clone(), classic.clone()).unwrap();
    let ask = |code: &str| {
        let before = classic.reports.lock().unwrap().len();
        classic.run_lua.lock().unwrap().push(format!("__sg.Report(tostring({code}))"));
        until(code, || classic.reports.lock().unwrap().len() > before);
        classic.reports.lock().unwrap().last().unwrap().clone()
    };
    until("the classic one", || classic.loaded.load(Ordering::SeqCst));
    until("the update", || ask("launch.updateAvailable") == "normal");
    let session = classic.session.load(Ordering::SeqCst);
    classic.run_lua.lock().unwrap().push("launch:ApplyUpdate(launch.updateAvailable)".into());
    until("the classic one again", || classic.session.load(Ordering::SeqCst) > session);
    until("its new version", || ask("launch.versionNumber") == "2");
    let read = |file: &str| std::fs::read_to_string(two.a.join(file)).unwrap();
    assert_eq!(read("Data/Whose.lua"), whose("a", 2));

    // the other game's, waiting there: the button says why not, and nothing of it goes in
    let own = read("manifest.xml");
    leave_the_others(&two.a, &two);
    std::fs::write(two.a.join("Data/Whose.lua"), whose("a", 3)).unwrap();
    let session = classic.session.load(Ordering::SeqCst);
    classic.run_lua.lock().unwrap().push("launch.updateAvailable = 'normal' launch:ApplyUpdate('normal')".into());
    let said = ask("launch.promptMsg");
    assert!(said.contains("it is for"), "{said}");
    assert_eq!(ask("launch.updateAvailable"), "nil");
    assert_eq!((read("Data/Whose.lua"), read("manifest.xml")), (whose("a", 3), own));
    assert_eq!(classic.session.load(Ordering::SeqCst), session);
    classic.quit.store(true, Ordering::SeqCst);
    until("the classic one to quit", || thread.is_finished());
}

/// The Path of Building a test runs on, the user's own maybe, is never looked up or updated, though the test asks:
/// only a copy it gave to `update_copy` is.
#[test]
fn the_one_the_tests_run_on_is_left_alone() {
    let Some(two) = two() else { return };
    let (server, root) = Server::start();
    let from = std::env::var_os("POB2_DIR").or_else(|| std::env::var_os("POB_DIR")).map(PathBuf::from).unwrap();
    let own = copy(&from, "own", &server, &root, 2);
    let update = own.join("Update");
    std::fs::write(update.join("Data{slash}Whose.lua"), whose("own", 2)).unwrap();
    std::fs::write(update.join("opFile.txt"), "move \"Update/Data{slash}Whose.lua\" \"Data/Whose.lua\"").unwrap();
    ready(&own);
    ask("pobUpdateCheck");
    std::thread::sleep(Duration::from_secs(2));
    assert_eq!(pobt_native::host::service::apply_update(), "");
    assert!(server.asked.lock().unwrap().is_empty());
    assert_eq!(std::fs::read_to_string(own.join("Data/Whose.lua")).unwrap(), whose("own", 1));
    assert!(update.join("opFile.txt").is_file());
    assert_eq!(start(two.b.clone()), "");
    let _ = std::fs::remove_dir_all(&own);
}
