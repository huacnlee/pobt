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

/// Whether this is `nsh test`'s runner (`nsh-app-…-test`), the app headless: it reads the user's settings and their Path
/// of Building, and must change neither.
pub fn screen_test() -> bool {
    static TEST: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *TEST.get_or_init(|| {
        let exe = std::env::current_exe().ok();
        exe.as_deref().and_then(Path::file_stem).and_then(|s| s.to_str()).is_some_and(|s| s.starts_with("nsh-app-") && s.ends_with("-test"))
    })
}

/// Whether the Path of Building in `dir` is left as it is, its update neither looked for nor put in: a test's, which
/// runs on the one `POB_DIR` or `POB2_DIR` names, the user's own mostly. A test of updates makes a copy.
pub fn never_updated(dir: &Path) -> bool {
    screen_test() || ["POB_DIR", "POB2_DIR"].iter().filter_map(std::env::var_os).any(|own| same_folder(dir, Path::new(&own)))
}

fn same_folder(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// What a screen test saved, in place of the user's file.
static TEST_SAVED: std::sync::Mutex<Option<Vec<u8>>> = std::sync::Mutex::new(None);

fn file() -> Option<PathBuf> {
    let dir = dirs::config_dir()?.join("pobt");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("settings.json"))
}

impl Settings {
    pub fn load() -> Self {
        let mut s: Settings = TEST_SAVED
            .lock()
            .unwrap()
            .clone()
            .or_else(|| file().and_then(|f| std::fs::read(f).ok()))
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        USE_GITHUB_PROXY.store(s.github_proxy, Ordering::Relaxed);
        if s.poe1_dir.as_deref().is_none_or(|d| !is_pob_dir(d, Game::Poe1)) {
            s.poe1_dir = detect(Game::Poe1);
        }
        if s.poe2_dir.as_deref().is_none_or(|d| !is_pob_dir(d, Game::Poe2)) {
            s.poe2_dir = detect(Game::Poe2);
        }
        s
    }

    pub fn save(&self) {
        USE_GITHUB_PROXY.store(self.github_proxy, Ordering::Relaxed);
        let Ok(json) = serde_json::to_vec_pretty(self) else { return };
        if screen_test() {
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
    use super::proxied;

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
