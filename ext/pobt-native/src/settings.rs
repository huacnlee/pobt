//! The launcher's choices, kept in `%APPDATA%\pobt\settings.json`.

use std::{
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum Game {
    #[default]
    Poe1,
    Poe2,
}

impl Game {
    pub fn label(self) -> &'static str {
        match self {
            Game::Poe1 => "流放之路",
            Game::Poe2 => "流放之路 2",
        }
    }

    pub fn exe(self) -> &'static str {
        match self {
            Game::Poe1 => "Path of Building.exe",
            Game::Poe2 => "Path of Building-PoE2.exe",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Settings {
    pub poe1_dir: Option<PathBuf>,
    pub poe2_dir: Option<PathBuf>,
    pub game: Game,
    /// The translation directory's name (`zh-rCN`, ...), or none for English.
    pub language: Option<String>,
    /// Start the classic Path of Building (its own Lua window) instead of POBT's build editor.
    #[serde(default)]
    pub legacy: bool,
    /// Download from GitHub through a mirror (gh-proxy.org), for where GitHub cannot be reached.
    #[serde(default)]
    pub github_proxy: bool,
    /// The proxy POBT's requests go through (`proxy.rs`), applied at the start.
    #[serde(default)]
    pub proxy: ProxyMode,
    /// The proxy of `ProxyMode::Manual`: `http://host:port` or `socks5://host:port`.
    #[serde(default)]
    pub proxy_address: String,
    /// Serve AI agents over MCP (`mcp.rs`) from the start: on unless turned off (`Some(false)`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum ProxyMode {
    /// The system's proxy, unless the environment names one.
    #[default]
    Auto,
    /// None: straight to every site, whatever the system or the environment say.
    Off,
    /// `Settings::proxy_address`.
    Manual,
}

/// The mirror that serves a GitHub address put after it.
const GITHUB_PROXY: &str = "https://gh-proxy.org/";

static USE_GITHUB_PROXY: AtomicBool = AtomicBool::new(false);

/// `url` through the GitHub mirror when the launcher's option is on and `url` is GitHub's; else `url`.
pub fn github_url(url: &str) -> String {
    proxied(url, USE_GITHUB_PROXY.load(Ordering::Relaxed))
}

fn proxied(url: &str, on: bool) -> String {
    let host = url.strip_prefix("https://").and_then(|r| r.split('/').next()).unwrap_or("");
    let github = matches!(
        host,
        "github.com" | "raw.githubusercontent.com" | "objects.githubusercontent.com" | "codeload.github.com" | "api.github.com"
    );
    if on && github { format!("{GITHUB_PROXY}{url}") } else { url.to_string() }
}

/// Whether this is `nsh test`'s runner (`nsh-app-…-test`), the app headless.
pub fn screen_test() -> bool {
    static TEST: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *TEST.get_or_init(|| {
        let exe = std::env::current_exe().ok();
        exe.as_deref().and_then(Path::file_stem).and_then(|s| s.to_str()).is_some_and(|s| s.starts_with("nsh-app-") && s.ends_with("-test"))
    })
}

/// Whether this process is POBT itself, started by its user: not a test (`cargo test`, `nsh test`) nor a script that runs
/// one's program. Anything else is taken for a test: it saves nothing over the user's settings, finds no Path of
/// Building but the one it is given, and updates none.
static APP: AtomicBool = AtomicBool::new(false);

/// The app starts (`lib.rs` `native`, which `nsh test`'s runner calls too).
pub fn app_starts() {
    APP.store(!screen_test(), Ordering::SeqCst);
}

pub fn is_app() -> bool {
    APP.load(Ordering::SeqCst)
}

/// The folder POBT keeps its own files in (accounts, reports, translations, ...): `pobt` beside the user's other apps'
/// settings; for a test, an empty one of its process in the temporary folder.
pub fn own_dir() -> Option<PathBuf> {
    if is_app() {
        return Some(dirs::config_dir()?.join("pobt"));
    }
    static TEST: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    let dir = TEST.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("pobt-test-own-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    });
    Some(dir.clone())
}

/// The copies a test of updates made (`update_copy`).
static COPIES: std::sync::Mutex<Vec<PathBuf>> = std::sync::Mutex::new(Vec::new());

/// Has the Path of Building in `dir` (or in a folder of it), a copy a test made in the temporary folder, take updates.
pub fn update_copy(dir: &Path) {
    let temp = std::env::temp_dir().canonicalize().expect("the temporary folder");
    let dir = dir.canonicalize().expect("the copy");
    assert!(dir.starts_with(&temp) && dir != temp, "{} is not a copy in the temporary folder", dir.display());
    COPIES.lock().unwrap().push(dir);
}

/// Whether the Path of Building in `dir` is left as it is, its update neither looked for nor put in: by any process but
/// the app, save on a test's own copy, and by a development run (`nsh run`), unless `POBT_POB_UPDATES` is set.
pub fn never_updated(dir: &Path) -> bool {
    if is_app() {
        return cfg!(debug_assertions) && std::env::var_os("POBT_POB_UPDATES").is_none();
    }
    let Ok(dir) = dir.canonicalize() else { return true };
    !COPIES.lock().unwrap().iter().any(|c| dir.starts_with(c))
}

/// What a test saved, in place of the user's file.
static TEST_SAVED: std::sync::Mutex<Option<Vec<u8>>> = std::sync::Mutex::new(None);

fn file() -> Option<PathBuf> {
    let dir = dirs::config_dir()?.join("pobt");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("settings.json"))
}

impl Settings {
    pub fn load() -> Self {
        let saved = TEST_SAVED.lock().unwrap().clone();
        let users = saved.is_none();
        let mut s: Settings = saved
            .or_else(|| file().and_then(|f| std::fs::read(f).ok()))
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        if users && !is_app() {
            (s.poe1_dir, s.poe2_dir) = (None, None);
        }
        USE_GITHUB_PROXY.store(s.github_proxy, Ordering::Relaxed);
        if s.poe1_dir.as_deref().is_none_or(|d| !is_pob_dir(d, Game::Poe1)) {
            s.poe1_dir = find(Game::Poe1);
        }
        if s.poe2_dir.as_deref().is_none_or(|d| !is_pob_dir(d, Game::Poe2)) {
            s.poe2_dir = find(Game::Poe2);
        }
        s
    }

    pub fn save(&self) {
        USE_GITHUB_PROXY.store(self.github_proxy, Ordering::Relaxed);
        let Ok(json) = serde_json::to_vec_pretty(self) else { return };
        if !is_app() {
            *TEST_SAVED.lock().unwrap() = Some(json);
        } else if let Some(f) = file() {
            let _ = std::fs::write(f, json);
        }
    }

    pub fn dir(&self, game: Game) -> Option<&Path> {
        match game {
            Game::Poe1 => self.poe1_dir.as_deref(),
            Game::Poe2 => self.poe2_dir.as_deref(),
        }
    }

    pub fn set_dir(&mut self, game: Game, dir: Option<PathBuf>) {
        match game {
            Game::Poe1 => self.poe1_dir = dir,
            Game::Poe2 => self.poe2_dir = dir,
        }
    }
}

/// A Path of Building install we can run: its Launch.lua and its LuaJIT.
pub fn is_pob_dir(dir: &Path, game: Game) -> bool {
    dir.join("Launch.lua").is_file() && dir.join("lua51.dll").is_file() && dir.join(game.exe()).is_file()
}

/// The Path of Building of `game` to run when none is chosen: the one installed; for a test, only the one it is given
/// (`POB_DIR`, `POB2_DIR`).
fn find(game: Game) -> Option<PathBuf> {
    if is_app() {
        return detect(game);
    }
    let name = match game {
        Game::Poe1 => "POB_DIR",
        Game::Poe2 => "POB2_DIR",
    };
    let dir = std::env::var_os(name).map(PathBuf::from).filter(|d| is_pob_dir(d, game));
    if dir.is_none() {
        eprintln!("a test: no Path of Building for {}, {name} names none", game.label());
    }
    dir
}

fn detect(game: Game) -> Option<PathBuf> {
    let names: &[&str] = match game {
        Game::Poe1 => &["Path of Building Community", "PathOfBuildingCommunity", "Path of Building"],
        Game::Poe2 => &["Path of Building Community (PoE2)", "PathOfBuildingCommunity-PoE2", "Path of Building-PoE2"],
    };
    let mut roots: Vec<PathBuf> = Vec::new();
    if let Some(d) = dirs::data_dir() {
        roots.push(d);
    }
    if let Some(d) = dirs::data_local_dir() {
        roots.push(d.join("Programs"));
        roots.push(d);
    }
    if let Ok(exe) = std::env::current_exe() {
        roots.extend(exe.ancestors().skip(1).take(4).map(Path::to_path_buf));
    }
    for var in ["ProgramFiles", "ProgramFiles(x86)", "ProgramData"] {
        if let Some(p) = std::env::var_os(var) {
            roots.push(PathBuf::from(p));
        }
    }
    roots.push(PathBuf::from("C:\\Games\\PoeCharm2"));
    roots.push(PathBuf::from("C:\\PoeCharm2"));
    roots
        .iter()
        .flat_map(|r| names.iter().map(move |n| r.join(n)))
        .find(|d| is_pob_dir(d, game))
}


#[cfg(test)]
mod tests {
    use super::*;

    /// A test is not led to the user's Path of Building by their settings, and saves none over them.
    #[test]
    fn a_test_leaves_the_users_own_alone() {
        let kept = || file().and_then(|f| std::fs::metadata(f).ok()?.modified().ok());
        let before = kept();
        let mut s = Settings::load();
        for (game, name) in [(Game::Poe1, "POB_DIR"), (Game::Poe2, "POB2_DIR")] {
            assert!(s.dir(game).is_none_or(|d| std::env::var_os(name).is_some_and(|own| d == Path::new(&own))));
        }
        s.github_proxy = false;
        s.save();
        assert_eq!(kept(), before);
        assert!(never_updated(&std::env::temp_dir()));
        assert!(std::panic::catch_unwind(|| update_copy(Path::new(env!("CARGO_MANIFEST_DIR")))).is_err());
    }

    #[test]
    fn github_through_the_mirror() {
        let zip = "https://github.com/PathOfBuildingCommunity/PathOfBuilding/releases/latest/download/x.zip";
        assert_eq!(proxied(zip, false), zip);
        assert_eq!(proxied(zip, true), format!("https://gh-proxy.org/{zip}"));
        let raw = "https://raw.githubusercontent.com/a/b/master/manifest.xml";
        assert_eq!(proxied(raw, true), format!("https://gh-proxy.org/{raw}"));
        // Not GitHub's: as it is.
        let other = "https://www.pathofexile.com/character-window/get-characters";
        assert_eq!(proxied(other, true), other);
        assert_eq!(proxied("https://github.com.evil.example/x", true), "https://github.com.evil.example/x");
    }
}
