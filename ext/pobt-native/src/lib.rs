//! pobt: Path of Building with its interface translated, hosted in a
//! Native Shell window. POB's Lua runs on its own thread (`host`); the
//! `PobCanvas` component draws its frames and sends it the mouse and keys.
//! The rest of the UI is `App.tsx`, over the `Pob` module.

pub mod art;
pub mod elevate;
mod filters;
pub mod account;
pub mod ai;
pub mod bridge;
mod browser;
mod campaign_art;
pub mod dds;
pub mod frame;
#[cfg(test)]
mod guide_words;
pub mod host;
pub mod images;
pub mod install;
pub mod leveling;
pub mod loading;
pub mod lua;
pub mod mcp;
#[cfg(not(windows))]
pub mod modules;
pub mod mod_texts;
pub mod names;
pub mod patch;
mod planner_files;
mod oauth;
mod pace;
pub mod pob_update;
pub mod preset;
pub mod price_window;
pub mod prices;
pub mod proxy;
pub mod reverse;
pub mod settings;
pub mod signin;
pub mod tencent_query;
pub mod text;
pub mod trade_stats;
pub mod translate;
pub mod tree_icons;
pub mod tree_layer;
pub mod trfill;
pub mod trs;
pub mod trs_update;
pub mod watch;
mod wegame;

use std::{
    cell::{Cell, RefCell},
    path::PathBuf,
    rc::Rc,
    sync::{Arc, Mutex, atomic::{AtomicU64, Ordering}},
    time::Duration,
};

use nsh_core::{
    canvas::CanvasTextBaseline,
    desktop::WindowAttributes,
    element::desktop::current_window,
    geometry::ScaledPixels,
    element::input,
    keymap::{Modifiers, When},
    prelude::*,
};

use crate::{
    frame::{Cmd, Frame, TreeItems},
    host::{Input, Pointer, Shared},
    settings::{Game, Settings},
    tree_layer::{Move as TreeMove, TreeInput},
};

#[native_module("pobt/native")]
fn native(registry: &mut Registry) {
    // A process started to calculate the character being played: it does that alone, and ends. Before
    // the app is said to start: it finds, updates and saves nothing of the user's.
    host::watch::serve();
    settings::app_starts();
    // First, before the runner's window and single instance: as administrator, as Tencent's client runs.
    elevate::ensure();
    // Before the launcher checks for an update, which removes what an earlier update moved aside.
    install::rescue_beside_program();
    // Sets whether GitHub downloads go through the mirror, and the proxy every request goes through, before anything
    // downloads or NSH makes its HTTP agents (on the first `fetch`, which reads the proxy then).
    proxy::apply(&settings::Settings::load());
    registry.register::<PobCanvas>().module::<Pob>();
}

/// The dictionary of POBT's own build screens (`tr_load`), apart from the one the Lua Path of Building draws with.
static TR_DICT: std::sync::RwLock<Option<Arc<translate::Dictionary>>> = std::sync::RwLock::new(None);

/// How many times `TR_DICT` was read again as its files changed (`translate::watch`), for `tr_reloaded`.
static TR_RELOADS: std::sync::LazyLock<tokio::sync::watch::Sender<u64>> =
    std::sync::LazyLock::new(|| tokio::sync::watch::Sender::new(0));

/// Watches the files of both dictionaries, once: an edited CSV shows without starting POBT again.
fn watch_dictionaries() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        translate::watch(&translate::DICT, || {
            // POB's frames drawn again: their `translate::Cache` follows the new dictionary
            if let Some(s) = session() {
                s.poke.store(true, Ordering::SeqCst);
            }
        });
        translate::watch(&TR_DICT, || TR_RELOADS.send_modify(|n| *n += 1));
        // The languages in use, kept up to date with the published translations; `watch` then reads them again.
        trs_update::start(|| {
            let mut in_use: Vec<String> = [&translate::DICT, &TR_DICT]
                .iter()
                .filter_map(|slot| slot.read().unwrap().as_ref().map(|d| d.language.clone()))
                .collect();
            in_use.dedup();
            in_use
        });
    });
}

/// The running POB, and its thread.
static SESSION: Mutex<Option<(Arc<Shared>, std::thread::JoinHandle<()>)>> = Mutex::new(None);

/// The steps the running POB took to load last time, if it has loaded before.
static EXPECTED_STEPS: Mutex<Option<u32>> = Mutex::new(None);

fn session() -> Option<Arc<Shared>> {
    SESSION.lock().unwrap().as_ref().map(|(s, _)| s.clone())
}

/// Starts POBT again, as a new process, and ends this one.
fn relaunch() {
    if let Ok(exe) = std::env::current_exe() {
        match std::process::Command::new(exe).spawn() {
            Ok(_) => std::process::exit(0),
            Err(e) => log::error!("relaunching: {e}"),
        }
    }
}

/// Writes `text` in `dir` as `name`, or as "name (2)" and so on when that is taken; its path.
fn save_text(dir: &std::path::Path, name: &str, text: &str) -> std::io::Result<PathBuf> {
    // a file's name only, never a path out of `dir`
    let name = std::path::Path::new(name).file_name().ok_or(std::io::ErrorKind::InvalidInput)?;
    let (stem, ext) = {
        let p = std::path::Path::new(name);
        (p.file_stem().unwrap_or_default().to_string_lossy().into_owned(), p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default())
    };
    let mut n = 1;
    loop {
        let path = dir.join(if n == 1 { format!("{stem}{ext}") } else { format!("{stem} ({n}){ext}") });
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => return std::io::Write::write_all(&mut f, text.as_bytes()).map(|_| path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 1000 => n += 1,
            Err(e) => return Err(e),
        }
    }
}

/// The `number` of a POB manifest's `<Version …/>`, whichever of its
/// attributes comes first (an install's has `branch` before it).
fn manifest_version(xml: &str) -> Option<&str> {
    let (_, tag) = xml.split_once("<Version ")?;
    let tag = &tag[..tag.find('>')?];
    let (_, rest) = tag.split_once("number=\"")?;
    Some(&rest[..rest.find('"')?])
}

fn game_of(name: &str) -> Game {
    if name == "poe2" { Game::Poe2 } else { Game::Poe1 }
}

/// Path of Building: its installs, the translations, and starting it.
#[module]
pub struct Pob;

#[module]
impl Pob {
    /// The saved settings as JSON: `{ poe1_dir, poe2_dir, game, language }`
    /// (`game` is `"Poe1"` or `"Poe2"`; dirs and language may be null).
    pub fn settings() -> String {
        serde_json::to_string(&Settings::load()).unwrap_or_default()
    }

    /// Saves settings given as the JSON `settings()` returns.
    pub fn save_settings(json: String) {
        if let Ok(s) = serde_json::from_str::<Settings>(&json) {
            s.save();
        }
    }

    /// The proxy POBT's requests go through, as JSON (`proxy::status`): what the start applied for which choice,
    /// and what the automatic choice finds now.
    pub fn proxy_status() -> String {
        proxy::status()
    }

    /// Starts POBT again, as a new process, and ends this one: a new proxy choice is applied as it starts.
    pub fn relaunch() {
        relaunch();
    }

    /// Loads the names of items and gems that lead to their pictures, for `game` (`"poe1"`, `"poe2"`), off the UI
    /// thread (downloaded once a week); whether any are known.
    pub async fn art_load(game: String) -> bool {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(art::load(game == "poe2"));
        });
        rx.await.unwrap_or(false)
    }

    /// Downloads the official site's item and gem pictures from Tencent's CDN (`true`, a simplified Chinese interface)
    /// or the official one's.
    pub fn art_cdn(tencent: bool) {
        art::set_tencent(tencent);
    }

    /// The pictures of items and gems, for a JSON array of `[name, base, unique, id]` (base "" for a gem; id a gem's
    /// base item's id in the game's data, "" for none): a JSON array
    /// of their URLs on the official site, "" for one with none (or before `art_load`).
    pub fn art_urls(game: String, json: String) -> String {
        let poe2 = game == "poe2";
        let list: Vec<(String, String, bool, String)> = serde_json::from_str(&json).unwrap_or_default();
        let out: Vec<String> = list.iter().map(|(n, b, u, id)| art::url(poe2, n, b, *u, id)).collect();
        serde_json::to_string(&out).unwrap_or_else(|_| "[]".into())
    }

    /// The picture at `url` (from `art_urls`), downloaded once and kept: its URI for an `Image`, "" when it cannot be
    /// had. An active gem's shows the gem, as a support gem's does.
    pub async fn art_picture(url: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(art::picture(&url).map(|p| crate::images::uri_of(&p).to_string()).unwrap_or_default());
        });
        rx.await.unwrap_or_default()
    }

    /// The size in pixels of a picture from `art_picture`, as JSON `[width, height]` (`[0, 0]` when unreadable). The
    /// official pictures are 78 pixels to an inventory cell.
    pub fn art_size(uri: String) -> String {
        let (w, h) = image::image_dimensions(&uri).unwrap_or((0, 0));
        format!("[{w},{h}]")
    }

    /// The pictures of passives, cut out of the tree art of `game`'s Path of Building (its tree `version`, "3_30"), for
    /// a JSON array of their icons as the tree's data names them: a JSON array of URIs for an `Image`, "" for one with
    /// none (or with no Path of Building).
    pub async fn passive_pictures(game: String, version: String, json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let icons: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
            let game = if game == "poe2" { settings::Game::Poe2 } else { settings::Game::Poe1 };
            let files = settings::Settings::load().dir(game).map(|d| tree_icons::pictures(d, &version, &icons)).unwrap_or_default();
            let uris: Vec<String> = files.iter().map(|f| f.as_deref().map(|p| images::uri_of(p).to_string()).unwrap_or_default()).collect();
            let _ = tx.send(serde_json::to_string(&uris).unwrap_or_default());
        });
        rx.await.unwrap_or_default()
    }

    /// Parts of POB's tree art multiplied by a colour each (the node power heat map, the trees compared), as
    /// SimpleGraphic's draw colour multiplies them, packed into pages in the cache off the UI thread: for a JSON
    /// array of `[file, x, y, w, h, 0xRRGGBB]`, `images::tinted`'s JSON (`""` when the pages cannot be made).
    pub async fn tree_tint(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let cells: Vec<(String, u32, u32, u32, u32, u32)> = serde_json::from_str(&json).unwrap_or_default();
            let _ = tx.send(crate::images::tinted(&cells).unwrap_or_default());
        });
        rx.await.unwrap_or_default()
    }

    /// Loads the dictionary of `language` ("" for none) for POBT's own build screens, off the UI thread; whether one
    /// is in use once it returns.
    pub async fn tr_load(language: String) -> bool {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let dict = (!language.is_empty()).then(|| Arc::new(translate::Dictionary::load(&language)));
            let _ = tx.send(dict);
        });
        let dict = rx.await.ok().flatten();
        let on = dict.is_some();
        *TR_DICT.write().unwrap() = dict;
        watch_dictionaries();
        on
    }

    /// How many times the dictionary `tr_load` loaded was read again because its files changed, once that is more
    /// than `after` (both numbers as text): for the screens to translate their text again.
    pub async fn tr_reloaded(after: String) -> String {
        let after: u64 = after.parse().unwrap_or(0);
        let mut rx = TR_RELOADS.subscribe();
        match rx.wait_for(|n| *n > after).await {
            Ok(n) => n.to_string(),
            Err(_) => after.to_string(),
        }
    }

    /// The English texts of a JSON array translated by the dictionary `tr_load` loaded (each as it was when there is
    /// none, or nothing matches it), as a JSON array in the same order.
    pub fn tr(json: String) -> String {
        let texts: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
        let dict = TR_DICT.read().unwrap().clone();
        let out: Vec<String> = match dict {
            Some(d) => texts.into_iter().map(|t| d.translate(&t).unwrap_or(t)).collect(),
            None => texts,
        };
        serde_json::to_string(&out).unwrap_or_default()
    }

    /// The texts of the Atlas passive tree (its nodes' names and stats) in a JSON array, translated as `tr` does but by
    /// the Atlas tree's own words first (`trs/<language>/atlas`), as a JSON array in the same order.
    pub fn tr_atlas(json: String) -> String {
        let texts: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
        let dict = TR_DICT.read().unwrap().clone();
        let out: Vec<String> = match dict {
            Some(d) => texts.into_iter().map(|t| d.translate_atlas(&t).unwrap_or(t)).collect(),
            None => texts,
        };
        serde_json::to_string(&out).unwrap_or_default()
    }

    /// The names of a JSON array of items' and gems' English names as `game` (`"poe1"`, `"poe2"`) shows them in
    /// `language` (a `trs` folder, "" for English), to find them on its market: Tencent's in Simplified Chinese, else
    /// the dictionary `tr_load` loaded; a JSON array in the same order. A name may come as `{ name, kind }`, its kind
    /// `unique`, `base`, `gem` or `type` (a base or a gem), for a name that is two things ("Briarpatch").
    pub fn game_names(game: String, language: String, json: String) -> String {
        let names: Vec<serde_json::Value> = serde_json::from_str(&json).unwrap_or_default();
        let dict = TR_DICT.read().unwrap().clone();
        let out: Vec<String> = names
            .iter()
            .map(|n| {
                let name = n.as_str().or(n["name"].as_str()).unwrap_or("");
                names::game_name(&game, &language, name, n["kind"].as_str(), |s| dict.as_ref().and_then(|d| d.translate(s)))
            })
            .collect();
        serde_json::to_string(&out).unwrap_or_default()
    }

    /// The trade site's mod texts of a JSON array ("+# to maximum Life", "#" for the value) as Tencent's trade site
    /// words them for `game` (`"poe1"`, `"poe2"`): a JSON array in the same order, "" where it has none.
    pub fn tencent_stat_texts(game: String, json: String) -> String {
        let texts: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
        let out: Vec<String> = texts.iter().map(|t| trade_stats::tencent_text(&game, t).unwrap_or_default()).collect();
        serde_json::to_string(&out).unwrap_or_default()
    }

    /// A trade search for the official site (its JSON `{ query, sort }`, English names and its stat ids) as Tencent's
    /// site of `game` (`"poe1"`, `"poe2"`) takes it: its names in Tencent's words, without the stats Tencent has not
    /// (`tencent_query.rs`).
    pub fn tencent_query(game: String, query: String) -> String {
        let dict = TR_DICT.read().unwrap().clone().filter(|d| d.language == "zh-rCN");
        tencent_query::tencent_query(&game, &query, |s| dict.as_ref().and_then(|d| d.translate(s)))
    }

    /// An item's cheapest listings on the trade site of a realm whose market is its own (Tencent's, which needs the
    /// POESESSID the Characters page keeps, and Garena's; `prices.rs`), off the UI thread. `json`: `{ realm, league,
    /// kind ("unique" | "gem" | "base"), name (English), siteName?, variant?: { level, quality, corrupted, links },
    /// limit? }`; JSON `{ listings: [{ amount, currency, indexed, seller }], total, status, siteName }`, or `{ error }`
    /// (`needs-login`, `unknown-name`, `unsupported`, `rate-limited:<seconds>`, `network: …`).
    pub async fn trade_price(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::price(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// The bulk exchange's offers of a realm's trade site, as `trade_price` asks it: `json` `{ realm, league, have,
    /// want }` (trade ids: "chaos", "divine"); JSON `{ offers: [{ pay, get, stock, seller, indexed }], total, status }`
    /// (`pay` of `have` for `get` of `want`), or `{ error }`.
    pub async fn trade_exchange(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::exchange(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// The price check's search of a realm's live listings (`prices.rs`), off the UI thread: `json` `{ realm, league,
    /// search: { query, sort }, limit? }`; JSON `{ id, total, listings: [{ amount, currency, indexed, seller }], url,
    /// host }`, or `{ error }` (`needs-login`, `unsupported`, `rate-limited:<seconds>`, `network: …`).
    pub async fn trade_search(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::search(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// The price check's bulk exchange of a realm (`prices.rs`), off the UI thread: `json` `{ realm, league, have:
    /// [trade ids], want, status? }`; JSON `{ total, offers: [{ have, pay, get, stock, seller, indexed }], url, host }`,
    /// or `{ error }`.
    pub async fn trade_bulk(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::bulk(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// What the account kept sold lately, as a realm's trade site tells the account itself (`prices::history`; its
    /// POESESSID, Tencent's or the official site's), off the UI thread: `json` `{ realm, league }`; JSON `{ sales: [{ id,
    /// time, name, count, icon, rarity, amount, currency }] }` in the site's words, or `{ error }` (`needs-login`,
    /// `unsupported`, `rate-limited:<seconds>`, `network: …`).
    pub async fn trade_history(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::history(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// The name a realm's trade site knows the account kept by (`prices::profile`), off the UI thread: JSON `{ name }`, or
    /// `{ error }`.
    pub async fn trade_profile(realm: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::profile(&realm));
        });
        rx.await.unwrap_or_default()
    }

    /// A tab of the account's Path of Exile stash with the list of its tabs (`prices::stash`), off the UI thread: `json`
    /// `{ realm, league, index }`; JSON `{ tabs: [{ index, id, name, type }], items: [{ name, art, count }] }`, or `{ error }`.
    pub async fn account_stash(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::stash(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// What an account's public tabs hold of an item category, as a realm's trade site lists it (`prices::listed`), off
    /// the UI thread, waiting out the site's limits: `json` `{ realm, league, account, category }`; JSON `{ items: [{ id,
    /// name, count, tab }], total }`, or `{ error }`.
    pub async fn trade_listed(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::listed(&json));
        });
        rx.await.unwrap_or_default()
    }

    /// The items the bulk exchange of `realm`'s site trades, off the UI thread: JSON `[{ id, text }]` in the site's
    /// words, or `{ error }`.
    pub async fn trade_statics(realm: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(prices::statics(&realm));
        });
        rx.await.unwrap_or_default()
    }

    /// The trade site's stats of `game` (`"poe1"`, `"poe2"`), as the Path of Building install keeps them
    /// (`Data/TradeSiteStats.lua`), off the UI thread: JSON `[{ id, text, type, zh? }]` (`zh`: Tencent's wording).
    pub async fn trade_site_stats(game: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(trade_stats::site_stats_json(&game).as_str().to_string());
        });
        rx.await.unwrap_or_else(|_| "[]".into())
    }

    /// The English of a JSON array of an item's names in the words of `language` (a `trs` folder: `zh-rTW`), for a
    /// search on the official site (`reverse::english_names`), off the UI thread: a JSON array in the same order, null
    /// where the dictionary has none.
    pub async fn trade_english_names(language: String, json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let names: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
            let _ = tx.send(serde_json::to_string(&reverse::english_names(&language, &names)).unwrap_or_default());
        });
        rx.await.unwrap_or_else(|_| "[]".into())
    }

    /// The English of a JSON array of a copied item's names and mods in the words of the client of `language` (a `trs`
    /// folder) for `game`, for Path of Building (`reverse::item_english`), off the UI thread: a JSON array in the same
    /// order, null where the dictionary has none; empty for a client no dictionary is sure of.
    pub async fn item_english(game: String, language: String, json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let words: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
            let _ = tx.send(serde_json::to_string(&reverse::item_english(&game, &language, &words)).unwrap_or_default());
        });
        rx.await.unwrap_or_else(|_| "[]".into())
    }

    /// A JSON array of Path of Building's English item text (mod lines with their ranges, base names) as the game
    /// client of `language` (a `trs` folder, "" for English) words it for `game` (`"poe1"`, `"poe2"`), for the stash
    /// search's regex (`mod_texts::client_texts`), off the UI thread: a JSON array in the same order, null where no
    /// dictionary has one.
    pub async fn client_texts(game: String, language: String, json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let lines: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
            let _ = tx.send(serde_json::to_string(&mod_texts::client_texts(&game, &language, &lines)).unwrap_or_default());
        });
        rx.await.unwrap_or_else(|_| "[]".into())
    }

    /// Keeps a realm's currency rates (src/prices), as JSON `{ league, divine, chaos: { <trade id>: chaos per unit },
    /// source, at }` ("" drops them), for the bridge to value a listing at its own realm's rates; whether they are kept.
    pub fn set_price_rates(realm: String, json: String) -> bool {
        prices::set_rates(&realm, &json)
    }

    /// Whether the trade site of `realm` can be asked for prices: Tencent's once a POESESSID is kept; false for a
    /// realm priced from poe.ninja.
    pub fn price_session(realm: String) -> bool {
        prices::has_session(&realm)
    }

    /// Keeps `sessid` as the POESESSID of Tencent's site once the site takes it (`account.rs`), off the UI thread: ""
    /// when kept, else why not (`login`: refused, `rateLimited:<seconds>`, `network: …`).
    pub async fn keep_tencent_session(sessid: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(account::keep_tencent_session(&sessid).err().unwrap_or_default());
        });
        rx.await.unwrap_or_else(|_| "network: stopped".into())
    }

    /// Whether Tencent's site can be signed in to in a window of POBT's (`signin.rs`): on Windows with WebView2.
    pub fn tencent_sign_in_available() -> bool {
        signin::available()
    }

    /// Opens Tencent's sign-in in a window titled `title`, and keeps the POESESSID it ends with once the site takes it:
    /// "" when kept, `cancelled` when the user closed it, `busy` when it is open already (now in front), `unavailable`,
    /// or as `keep_tencent_session`. The POESESSID itself is not told.
    pub async fn tencent_sign_in(title: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(signin::sign_in(&title).err().unwrap_or_default());
        });
        rx.await.unwrap_or_else(|_| "unavailable".into())
    }

    /// Closes the sign-in window, if it is open.
    pub fn tencent_sign_in_cancel() {
        signin::cancel();
    }

    /// Starts the official Path of Building of `game` (`"poe1"` or `"poe2"`) with no window, for POBT's own build
    /// screens; "" once it starts loading (`service_status`), or why not.
    pub fn service_start(game: String) -> String {
        let s = settings::Settings::load();
        let dir = if game == "poe2" { s.poe2_dir } else { s.poe1_dir };
        match dir {
            Some(d) => host::service::start(d),
            None => "Path of Building is not installed".into(),
        }
    }

    /// The classic Path of Building's running totals, for the FPS overlay, as JSON: POB's frames (`host::Perf`), and
    /// the canvas drawings made of them (`paints`, `paint_us`). Null while it does not run.
    pub fn pob_perf() -> String {
        let Some(shared) = session() else { return "null".into() };
        let perf = *shared.perf.lock().unwrap();
        let mut json = serde_json::to_value(perf).unwrap_or_default();
        json["paints"] = PAINTS.load(Ordering::Relaxed).into();
        json["paint_us"] = PAINT_US.load(Ordering::Relaxed).into();
        json.to_string()
    }

    /// A development switch from the environment (`POBT_EDITOR`, `POBT_BUILD`), or ""; only names starting `POBT_`.
    pub fn dev_env(name: String) -> String {
        if !name.starts_with("POBT_") {
            return String::new();
        }
        std::env::var(name).unwrap_or_default()
    }

    /// The text of the build file at `path` (POBT_BUILD, for development and tests), or "" when it cannot be read.
    /// A relative path is taken from the folder POBT started in, even once `service_start` has moved the process into
    /// POB's folder.
    pub fn read_build_file(path: String) -> String {
        let p = std::path::PathBuf::from(&path);
        let p = match host::service::FIRST_DIR.get() {
            Some(dir) if p.is_relative() => dir.join(p),
            _ => p,
        };
        std::fs::read_to_string(p).unwrap_or_default()
    }

    /// Where the build screens' Path of Building stands, as JSON `{ state: "idle" | "loading" | "ready" | "failed",
    /// error, version }`.
    /// Applies the update the build screens' Path of Building downloaded (`pobUpdate`): "" once done (start it
    /// again), "restart" when POBT must start again to finish it (it does, after `restart` is answered), or why not.
    pub fn service_apply_update() -> String {
        let answer = host::service::apply_update();
        if answer == "restart" {
            // The rest of it (the runtime POB's DLLs are) goes in as the new POBT starts the service.
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(300));
                relaunch();
            });
        }
        answer
    }

    /// Updates the Path of Building of `game` ("poe1", "poe2") that the build screens' service does not run, in the
    /// background (the running one updates by its `pobUpdate`): checked, downloaded and put in; `pob_update_progress`
    /// follows it. "" once started, "none" when the game has no Path of Building, "busy" when one already runs.
    pub fn pob_update_start(game: String) -> String {
        let game = game_of(&game);
        let settings = Settings::load();
        let Some(dir) = settings.dir(game).map(PathBuf::from) else { return "none".into() };
        if settings::never_updated(&dir) || host::service::running_in(&dir) == Some(true) {
            return "busy".into();
        }
        let apply = |dir: &std::path::Path| {
            // The classic Path of Building runs on it, or this process on its DLLs and those change: at the next start.
            let loaded = lua::loaded_from().is_some_and(|d| d == dir);
            if loaded && (session().is_some() || install::pending_runtime_update(dir).is_some()) {
                return Ok(false);
            }
            host::service::unless_running(dir, || install::apply_update(dir, loaded))
        };
        if pob_update::start(game, dir, apply) { String::new() } else { "busy".into() }
    }

    /// Where `pob_update_start` of `game` stands, as JSON `{ state, version, next, done, total, error }` (`state`
    /// "checking", "downloading", "latest", "updated", "ready" at POBT's next start, "failed"); "" for none.
    pub fn pob_update_progress(game: String) -> String {
        pob_update::progress(game_of(&game)).map(|p| serde_json::to_string(&p).unwrap_or_default()).unwrap_or_default()
    }

    /// The build screens' Path of Building service, as JSON: `{ state, error, version }`, `state` "idle", "loading",
    /// "ready" or "failed" (`host::service::status`).
    pub fn service_status() -> String {
        host::service::status()
    }

    /// Adds a module of operations (`<name>.<op>`) to the build screens' Path of Building: `source`, a Lua chunk
    /// returning `function(s)` as the built-in `service/*.lua` do. Kept for the rest of the run: registered now if the
    /// service runs (after the requests already asked), and again each time it starts. "" once kept, or why not.
    pub fn service_register(name: String, source: String) -> String {
        host::service::register(name, source)
    }

    /// Starts answering the browser extension (`bridge.rs`, an HTTP server on 127.0.0.1): once, for the rest of the
    /// run; asked by the code that serves it, so a POBT without it opens no port.
    pub fn bridge_start() {
        bridge::start();
    }

    /// Listens again after the bridge could not (its port taken), as "true" or "false": whether it listens now.
    pub async fn bridge_retry() -> String {
        bridge::retry().await.to_string()
    }

    /// Takes the bridge's port over from another POBT holding it (it gives it up when asked: `/v1/release`), as "true"
    /// or "false": whether it listens now. An older POBT that cannot give it up, or a program that is not POBT, is never
    /// stopped: `bridge_info`'s `holder` then says what it is.
    pub async fn bridge_take_over() -> String {
        bridge::take_port().await.to_string()
    }

    /// Starts POBT's MCP server (`mcp.rs`, `http://127.0.0.1:49271/mcp`) for AI agents, if it does not run: "" once it
    /// listens, or why it cannot.
    pub fn mcp_start() -> String {
        mcp::start()
    }

    /// Stops POBT's MCP server.
    pub fn mcp_stop() {
        mcp::stop();
    }

    /// POBT's MCP server, as JSON `{ listening, url, error, client, lastSeen }`: whether it listens at `url` (else
    /// `error`), the agent that last connected and when (unix ms).
    pub fn mcp_info() -> String {
        mcp::info()
    }

    /// The agents on the machine POBT can add itself to as an MCP server, as JSON `{ claude, codex }`.
    pub fn mcp_clients() -> String {
        mcp::clients()
    }

    /// Adds POBT's MCP server to agent `client` ("claude", "codex") with its own CLI, off the UI thread: "" once
    /// added, or what went wrong.
    pub async fn mcp_install(client: String) -> String {
        bridge::off_thread(move || mcp::install(&client)).await.unwrap_or_default()
    }

    /// How many times an AI agent changed the build over MCP, once that is more than `after` (both numbers as text):
    /// for the build editor to show its changes.
    pub async fn mcp_changed(after: String) -> String {
        mcp::changed(after).await
    }

    /// The manifest of the POBT Pro package the release ships beside the program (`preset.rs`), served on this machine
    /// for this run, for `checkForPackage`'s `url`: "" when the release ships none (a development run included).
    pub fn pro_preset() -> String {
        preset::feed().unwrap_or_default()
    }

    /// Runs operation `op` of the build screens' Path of Building (`service.lua`, `service/*.lua`) with `args` (JSON);
    /// its answer as JSON `{ ok }` or `{ err }`.
    pub async fn service_request(op: String, args: String) -> String {
        host::service::request(op, args).await
    }

    /// The browser extension's bridge (`bridge.rs`, POBT Pro's browser/PROTOCOL.md), as JSON `{ listening, port, released,
    /// error, holder, lastSeen, client, extensionDir, busy, log }`: whether it listens on `port` (else `error`; `released`
    /// when another POBT took the port over; `holder`, when the port is taken, `{ kind ("unknown" | "pobt" | "old" |
    /// "other"), version, process }`: what holds it, as far as POBT found out), when the extension last asked
    /// (unix ms) and its name, the extension's folder to load in the browser ("" when none), the evaluation under way
    /// (`{ site, realm, total, done, search }`, null when none), and the items it sent or POBT equipped, newest first
    /// (the last 200), each `{ seq, at, kind ("evaluate" | "equip"), state ("pending" | "done" | "error"), search, site,
    /// realm, id, name, rarity, price, priceChaos, priceDivine, priceSource, ratesAt, ok, error, best, slots, raw, brief }`
    /// (as PROTOCOL.md's results; `search`: `{ id, page? }` of the search it came from, or null; `raw`: the item as POB
    /// made it, in its own text, for `bridge.tooltip`, null when POB read none; `brief`: the lines of POB's tooltip of
    /// it that tell it apart, in POB's text).
    pub fn bridge_info() -> String {
        bridge::info()
    }

    /// Tells the bridge the market chosen for each game, as JSON `{ poe1, poe2 }` of realm ids (`pc`, `tencent`,
    /// `poe2`, ...): its `/v1/status` gives the extension the one of the game POB plays.
    pub fn bridge_market(realms: String) {
        bridge::set_market(&realms);
    }

    /// How many times what `bridge_info` answers changed (but `lastSeen`), once that is more than `after` (both
    /// numbers as text).
    pub async fn bridge_changed(after: String) -> String {
        bridge::changed(after).await
    }

    /// How many items the bridge equipped in the build, once that is more than `after` (both numbers as text): for the
    /// build editor to show the build again.
    pub async fn bridge_build_changed(after: String) -> String {
        bridge::build_changed(after).await
    }

    /// Equips the item `seq` of `bridge_info`'s log in the open build, in `slot` ("" where its `best` says), as JSON
    /// `{ ok, slot, label, error }` (`label` in POBT's language).
    pub async fn bridge_equip(seq: String, slot: String) -> String {
        bridge::equip_from_page(seq, slot).await
    }

    /// The translations available, as JSON `[{ name, value }]`.
    pub fn languages() -> String {
        let list: Vec<_> = trs::languages()
            .into_iter()
            .map(|l| serde_json::json!({ "name": l.name, "value": l.value }))
            .collect();
        serde_json::to_string(&list).unwrap_or_default()
    }

    /// Whether `dir` is a Path of Building install of `game` (`"poe1"` or
    /// `"poe2"`).
    pub fn is_pob_dir(dir: String, game: String) -> bool {
        settings::is_pob_dir(std::path::Path::new(&dir), game_of(&game))
    }

    /// Asks for a folder; its path, or "" when cancelled.
    pub async fn pick_dir() -> String {
        match nsh_core::file_dialog::FileDialog::new().open_folder().await {
            Ok(Some(path)) => path.display().to_string(),
            _ => String::new(),
        }
    }

    /// The Filters page (`filters.rs`): `action` on `source`'s item filters of `game`. Returns JSON status or an error.
    pub async fn loot_filter(game: String, source: String, action: String, language: String) -> String {
        bridge::off_thread(move || filters::api(&game, &source, &action, &language)).await.unwrap_or_default()
    }

    /// The Filters page: asks for the player's own `.filter` file and adds it to `game`'s filters, with POBT's drop
    /// sounds when `custom`. JSON status with `added`, or an error; "" when cancelled.
    pub async fn loot_filter_pick(game: String, custom: bool) -> String {
        let dialog = nsh_core::file_dialog::FileDialog::new().filter(nsh_core::file_dialog::FileFilter::new("Item filter", ["filter"]));
        match dialog.open_file().await {
            Ok(Some(path)) => bridge::off_thread(move || filters::add(&game, &path, custom)).await.unwrap_or_default(),
            _ => String::new(),
        }
    }

    /// The price patch (`patch/`): the folders where a game of Path of Exile is installed, of the usual ones, as JSON
    /// `[folder]`.
    pub async fn price_patch_find() -> String {
        bridge::off_thread(patch::api::find).await.unwrap_or_default()
    }

    /// The price patch: what is installed in `root`, JSON `{ root, game, tencent, ggpk, languages, language, patch:
    /// { at, items, uniques, language, ... } | null }`, or `{ error }`.
    pub async fn price_patch_inspect(root: String) -> String {
        bridge::off_thread(move || patch::api::inspect(&root)).await.unwrap_or_default()
    }

    /// The price patch: writes prices into the game's names. `json` `{ root, language, items: [{ en?, local?, label
    /// }], uniques: [...], dry?, mods?: { affix, tier, mods: { "<group>/<stats>": { color?, mark? } } } }` (`mods`: the
    /// mod patch written with the prices); JSON `{ items, uniques, mods, unmatched, at }`, or `{ error }`
    /// (`game-running` while the game is open).
    pub async fn price_patch_apply(json: String) -> String {
        bridge::off_thread(move || patch::api::apply(&json)).await.unwrap_or_default()
    }

    /// The price patch running: JSON `{ step, done, total }` (`step`: "index", "tables", "match", "bundle", "write",
    /// "verify"), or "" when none runs.
    pub fn price_patch_progress() -> String {
        patch::api::progress()
    }

    /// The price patch: puts the game's names back. JSON `{ restored }` (false: there was no patch of POBT's to undo),
    /// or `{ error }`.
    pub async fn price_patch_restore(root: String) -> String {
        bridge::off_thread(move || patch::api::restore(&root)).await.unwrap_or_default()
    }

    /// The mod patch (`patch/mods.rs`): the mods' descriptions of the game in `root` the player may style, in the
    /// client's `language`, JSON `{ game, units: [{ group, key, text, en, affix, tiers }] }`, or `{ error }`.
    pub async fn price_patch_mods(root: String, language: String) -> String {
        bridge::off_thread(move || patch::api::mods(&root, &language)).await.unwrap_or_default()
    }

    /// The Leveling tab (`leveling.rs`): the game logs of the games found where they are often installed, JSON
    /// `[{ root, log, tencent }]`.
    pub async fn leveling_find() -> String {
        bridge::off_thread(leveling::find_json).await.unwrap_or_default()
    }

    /// The Leveling tab: asks for a game's log (`Client.txt`, in the `logs` folder beside the game); its path, or ""
    /// when cancelled.
    pub async fn leveling_pick() -> String {
        let dialog = nsh_core::file_dialog::FileDialog::new().filter(nsh_core::file_dialog::FileFilter::new("Client.txt", ["txt"]));
        match dialog.open_file().await {
            Ok(Some(path)) => path.display().to_string(),
            _ => String::new(),
        }
    }

    /// The Leveling tab: a game log the player chose (`<game>/logs/Client.txt`), JSON `{ root, log, tencent }` as
    /// `leveling_find` gives each.
    pub fn leveling_inspect(log: String) -> String {
        leveling::inspect_json(&log)
    }

    /// The price check: presses Ctrl+Alt+C (the advanced copy) for the window in front (the game, over an item), as
    /// the player's hotkey asks; "" once sent, "elevated" when the game runs as administrator and POBT does not, else
    /// why not (Windows only).
    pub fn price_copy() -> String {
        leveling::copy_item()
    }

    /// A new copy can have identical text. Zero means no sequence is available.
    pub fn price_clipboard_sequence() -> u32 {
        #[cfg(windows)]
        // SAFETY: reads a system counter without opening the clipboard.
        unsafe {
            windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber()
        }
        #[cfg(not(windows))]
        { 0 }
    }

    /// Where the price check's window goes: the game's client area on the screen, JSON `{ x, y,
    /// width, height }` in pixels, or `null` when no game runs.
    pub fn price_game_area() -> String {
        price_window::game_area().to_string()
    }

    /// The price check's hotkey: whose window is in front, "game", "pobt" or "" (another program's).
    pub fn price_front() -> String {
        price_window::front().into()
    }

    /// The price check's hotkey pressed in POBT's own window: the game's put in front; whether it is.
    pub fn price_to_game() -> bool {
        price_window::to_game()
    }

    /// The price check's window, closed by a click outside it: the pointer on the screen and a mouse button down or
    /// not, JSON `{ x, y, pressed }` in pixels, or `null`.
    pub fn price_pointer() -> String {
        price_window::pointer().to_string()
    }

    /// The Leveling tab: speaks `text` with the system's voice of `language` (`zh-CN`, `en`, …), stopping what it was
    /// saying ("" stops it); "" once started, or why not.
    pub fn leveling_speak(text: String, language: String) -> String {
        leveling::speak(&text, &language)
    }

    /// The Leveling tab: Exile UI's map picture `src` made clear where it is black, written to `dst` as a PNG, for
    /// the overlay to show the game through; "" once written, or why not.
    pub async fn leveling_clear_map(src: String, dst: String) -> String {
        bridge::off_thread(move || leveling::clear_map(&src, &dst)).await.unwrap_or_default()
    }

    /// The Leveling tab: Exile UI's map picture `src` without its frame, cut to what is drawn and its way in signed,
    /// kept at `dst` as a PNG: JSON `{ width, height, rough }`, or `{ error }`.
    pub async fn leveling_fit_map(src: String, dst: String) -> String {
        bridge::off_thread(move || leveling::fit_map(&src, &dst)).await.unwrap_or_default()
    }

    /// The Leveling tab: the game's pictures of `wanted` (JSON `["painting/OldForest", "map/Boss", "reward/Book"]`),
    /// from the player's Path of Exile 2 client (read only), kept in the cache: JSON `{ name: file }`, "" for a picture
    /// it has not, a name left out when it could not be read now (no client found, or one being updated:
    /// `campaign_art.rs`).
    pub async fn leveling_art(wanted: String) -> String {
        bridge::off_thread(move || campaign_art::art(&wanted)).await.unwrap_or_default()
    }

    /// The Leveling tab: the whole lines of the game's log `path` from byte `from` (a number) with one of `marks` (JSON
    /// `[string]`) in them, JSON `{ next, lines }` (`next`: where the next read starts), or `{ error }`.
    pub async fn leveling_read(path: String, from: String, marks: String) -> String {
        bridge::off_thread(move || leveling::read_json(&path, &from, &marks)).await.unwrap_or_default()
    }

    /// Starts POB from `dir` translated to `language` ("" for none); an
    /// error message, or "" once it runs. A process loads one POB's Lua (and
    /// its native modules) for good: another one starts in a new POBT.
    pub fn start(dir: String, language: String) -> String {
        if session().is_some() {
            return String::new();
        }
        // An update POB downloaded goes in before it loads; its runtime's, in a POBT that loaded the DLLs already, in a
        // new one.
        if install::pending_runtime_update(std::path::Path::new(&dir)).is_some() && lua::loaded_from().is_some() {
            relaunch();
        }
        if lua::loaded_from().is_some_and(|d| d != std::path::Path::new(&dir)) {
            relaunch();
        }
        if let Err(e) = install::apply_waiting(std::path::Path::new(&dir), lua::loaded_from()) {
            return format!("updating Path of Building: {e}");
        }
        load_dictionary((!language.is_empty()).then_some(language));
        *EXPECTED_STEPS.lock().unwrap() = loading::expected(std::path::Path::new(&dir));
        let shared = Shared::new();
        match host::start(PathBuf::from(dir), shared.clone()) {
            Ok(thread) => {
                *SESSION.lock().unwrap() = Some((shared, thread));
                String::new()
            }
            Err(e) => e,
        }
    }

    /// The classic tree's benchmark (`POBT_BENCH=tree-classic`): starts the chosen game's classic Path of Building
    /// and has a thread drag and zoom its tree (`host::bench_tree`); "" once it runs, or why not.
    pub fn bench_tree() -> String {
        let s = Settings::load();
        let Some(dir) = (if s.game == Game::Poe2 { s.poe2_dir } else { s.poe1_dir }) else {
            return "Path of Building is not installed".into();
        };
        let err = Self::start(dir.display().to_string(), s.language.unwrap_or_default());
        if !err.is_empty() {
            return err;
        }
        let Some(shared) = session() else { return "Path of Building did not start".into() };
        let seconds = std::env::var("POBT_BENCH_SECONDS").ok().and_then(|v| v.parse().ok()).unwrap_or(10.0);
        std::thread::spawn(move || host::bench_tree(shared, seconds));
        String::new()
    }

    /// The `Assets` folder of an installed Path of Building, with forward
    /// slashes: Path of Exile's own interface art, which the launcher
    /// draws with. "" when there is none.
    pub fn assets_dir() -> String {
        let s = Settings::load();
        [s.poe1_dir, s.poe2_dir]
            .into_iter()
            .flatten()
            .map(|d| d.join("Assets"))
            .find(|d| d.join("keystonepassiveheaderleft.png").is_file())
            .map(|d| d.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default()
    }

    /// Opens `url` in the browser, off the UI thread (NSH's `openUrl` runs the
    /// shell on it, whose message loop can re-enter the window mid-update).
    pub fn open_url(url: String) {
        std::thread::spawn(move || {
            if let Err(e) = host::open_url(&url) {
                log::warn!("opening {url}: {e}");
            }
        });
    }

    /// The version of the Path of Building in `dir`, from its manifest.xml
    /// (`<Version number="2.63.0" />`); empty if it has none.
    pub fn pob_version(dir: String) -> String {
        let xml = std::fs::read_to_string(std::path::Path::new(&dir).join("manifest.xml")).unwrap_or_default();
        manifest_version(&xml).unwrap_or_default().to_string()
    }

    /// Writes `text` as `name` in the user's Downloads folder (its Documents, its home, where there is none), under a
    /// free name when there is one already; the folder it is in, "" when it could not be written.
    pub fn save_download(name: String, text: String) -> String {
        let Some(dir) = dirs::download_dir().or_else(dirs::document_dir).or_else(dirs::home_dir) else { return String::new() };
        match save_text(&dir, &name, &text) {
            Ok(_) => dir.to_string_lossy().into_owned(),
            Err(e) => {
                log::warn!("saving {name} in {}: {e}", dir.display());
                String::new()
            }
        }
    }

    /// Writes a build guide's `files` (`[{ file, text }]`) where Path of Exile 2 reads its build planner's:
    /// `{ folder, files }` or `{ folder, error }` ("noGame": the game has no folder in Documents).
    pub async fn planner_put(files: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(planner_files::write(dirs::document_dir(), &files).to_string());
        });
        rx.await.unwrap_or_else(|e| serde_json::json!({ "folder": "", "error": e.to_string() }).to_string())
    }

    /// Opens `dir` in Explorer, off the UI thread as `open_url`.
    pub fn open_dir(dir: String) {
        std::thread::spawn(move || {
            if let Err(e) = std::process::Command::new("explorer").arg(&dir).spawn() {
                log::warn!("opening {dir}: {e}");
            }
        });
    }

    /// Installs a game's Path of Building ("poe1" or "poe2") from its latest
    /// release beside POBT.exe, in the background; false while one installs.
    pub fn install(game: String) -> bool {
        install::start(game_of(&game))
    }

    /// The install running or last run, as JSON: `{ game, phase, done, total,
    /// message }` (`phase`: "downloading", "unpacking", "done", "failed"); "" for
    /// none. Once done, the game's folder is saved in the settings.
    pub fn install_progress() -> String {
        let Some(p) = install::progress() else { return String::new() };
        if p.phase == "done" {
            let mut s = Settings::load();
            let dir = Some(PathBuf::from(&p.message));
            match p.game.as_str() {
                "Poe2" => s.poe2_dir = dir,
                _ => s.poe1_dir = dir,
            }
            s.save();
        }
        serde_json::to_string(&p).unwrap_or_default()
    }

    /// How far the POB that `start` started has loaded, as JSON: `{ loaded,
    /// steps, expected, message }`; `expected` is null the first time a POB
    /// loads, and `message` what it last said, translated.
    pub fn load_progress() -> String {
        let Some(s) = session() else {
            return r#"{"loaded":true,"steps":0,"expected":null,"message":""}"#.into();
        };
        let l = s.loading.lock().unwrap().clone();
        let message = translate::current()
            .and_then(|d| d.translate(&l.message))
            .unwrap_or(l.message);
        serde_json::json!({
            "loaded": s.loaded.load(Ordering::SeqCst),
            "steps": l.steps,
            "expected": *EXPECTED_STEPS.lock().unwrap(),
            "message": message,
        })
        .to_string()
    }

    /// Asks POB to quit, back to the launcher: it does once its `CanExit`
    /// agrees, or asks about unsaved changes first. `left` says when it did.
    pub fn leave() {
        if let Some(s) = session() {
            s.to_launcher.store(true, Ordering::SeqCst);
            s.quit.store(true, Ordering::SeqCst);
            s.poke.store(true, Ordering::SeqCst);
        }
    }

    /// After `leave`: "waiting" while POB decides, "stayed" while it has not
    /// quit (it asks about unsaved changes, and may quit after), "left" once it
    /// quit.
    pub fn left() -> String {
        let mut session = SESSION.lock().unwrap();
        let Some((shared, _)) = session.as_ref() else {
            return "left".into();
        };
        if shared.exited.load(Ordering::SeqCst) {
            if let Some((_, thread)) = session.take() {
                let _ = thread.join();
            }
            "left".into()
        } else if shared.quit.load(Ordering::SeqCst) {
            "waiting".into()
        } else {
            "stayed".into()
        }
    }

    /// The accounts used before, the last first, as JSON `[{ realm, name,
    /// sessid }]` (`realm`: "pc", "xbox", "sony" or "tencent").
    pub fn accounts() -> String {
        serde_json::to_string(&account::accounts()).unwrap_or_default()
    }

    /// The character played now on an account kept (`realm` and `name` as `accounts` gives them), off the UI thread
    /// and never signing in: JSON `{ name, league }`, or `{ error }` (`unknownCharacter`: the site does not say which).
    pub async fn account_active(realm: String, name: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let answer = account::active_character(&realm, &name).unwrap_or_else(|e| serde_json::json!({ "error": e }));
            let _ = tx.send(answer.to_string());
        });
        rx.await.unwrap_or_default()
    }

    /// The character being played, as its account has it now, calculated by a Path of Building in a process of its
    /// own (`watch::snapshot`), off the UI thread and never signing in: JSON, or `{ error }`.
    pub async fn watch_character(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(watch::snapshot(&json).unwrap_or_else(|e| serde_json::json!({ "error": e })).to_string());
        });
        rx.await.unwrap_or_default()
    }

    /// The accounts kept that `watch_character` would ask for the character `name`, as JSON
    /// `[{ name, id }]` (`watch::asked`): nothing is asked.
    pub fn watch_accounts(game: String, tencent: bool, name: String) -> String {
        watch::asked(&game, tencent, &name).to_string()
    }

    /// Keeps the accounts given as the JSON `accounts()` returns.
    pub fn save_accounts(json: String) {
        if let Ok(list) = serde_json::from_str::<Vec<account::Account>>(&json) {
            account::save_accounts(&list);
        }
    }

    /// Starts a job on an account in the background: `kind` "characters"
    /// lists its characters, "export" makes one a build (`json`: `{ account,
    /// character, pob_dir }`; then `save_build` saves it where the user
    /// chose in `builds`). An account of realm "poe2" (Path of Exile 2's) is
    /// signed in to in the browser first, when it must be. False while one
    /// runs; `account_progress` says how it goes.
    pub fn account_start(kind: String, json: String) -> bool {
        let Ok(request) = serde_json::from_str::<account::Request>(&json) else { return false };
        if kind == "export" {
            // A POB of its own, beside the build screens' (either game's); the classic one of the other game, drawing
            // its frames, needs the process's folder all along.
            let busy = session().is_some() && lua::loaded_from().is_some_and(|d| d != std::path::Path::new(&request.pob_dir));
            if busy {
                return account::fail(&kind, "restart");
            }
        }
        account::start(&kind, request)
    }

    /// POB's builds folder, where the last export's build would go, as JSON
    /// `{ root, tree }`: `tree` its folders and builds, `[{ name, path, dir,
    /// children? }]`, `path` from `root`. "" before an export.
    pub fn builds() -> String {
        match account::builds() {
            Some((root, tree)) => serde_json::json!({ "root": root.display().to_string(), "tree": tree }).to_string(),
            None => String::new(),
        }
    }

    /// Saves the last export's build at `path` in POB's builds folder (as
    /// `builds` gives paths): a build there replaced, or a new one. The path
    /// it was saved at, or "error: …".
    pub fn save_build(path: String) -> String {
        match account::save_build(&path) {
            Ok(file) => file.display().to_string(),
            Err(e) => format!("error: {e}"),
        }
    }

    /// The account job running or last run, as JSON `{ kind, state, step,
    /// error, result }` (`state`: "running", "done", "failed"); "" for none.
    pub fn account_progress() -> String {
        account::progress().map(|p| serde_json::to_string(&p).unwrap_or_default()).unwrap_or_default()
    }

    /// The AI agents installed to analyse builds, as JSON `[{ id, name, path
    /// }]` (`id`: "claude", "codex").
    pub fn ai_agents() -> String {
        serde_json::to_string(&ai::agents()).unwrap_or_default()
    }

    /// POB's builds folders and their builds, as JSON `[{ root, tree }]`
    /// (`tree` as `builds` gives it).
    pub fn ai_builds() -> String {
        let s = Settings::load();
        let dirs: Vec<PathBuf> = [s.poe1_dir, s.poe2_dir].into_iter().flatten().collect();
        serde_json::to_string(&ai::roots(&dirs)).unwrap_or_default()
    }

    /// Asks for a build's file; its path, or "" when cancelled.
    pub async fn pick_build() -> String {
        let dialog = nsh_core::file_dialog::FileDialog::new().filter(nsh_core::file_dialog::FileFilter::new("Path of Building", ["xml"]));
        match dialog.open_file().await {
            Ok(Some(path)) => path.display().to_string(),
            _ => String::new(),
        }
    }

    /// Starts analysing a build in the background (`json`: `{ agent, path |
    /// code, language, question }`). False while one runs; `ai_progress` says
    /// how it goes.
    pub fn ai_start(json: String) -> bool {
        match serde_json::from_str::<ai::Request>(&json) {
            Ok(request) => ai::start(request),
            Err(_) => false,
        }
    }

    /// The analysis running or last run, as JSON `{ state, agent, build,
    /// step, activity, error, report, raw }`; "" for none.
    pub fn ai_progress() -> String {
        ai::progress().map(|p| serde_json::to_string(&p).unwrap_or_default()).unwrap_or_default()
    }

    /// Stops the analysis running.
    pub fn ai_cancel() {
        ai::cancel();
    }

    /// Of a JSON array of English texts, those the dictionary `tr_load` loaded has no translation for (each once,
    /// with letters, none already translated: `Dictionary::missing`), as a JSON array: what the translation check
    /// offers to translate.
    pub fn tr_missing(json: String) -> String {
        let texts: Vec<String> = serde_json::from_str(&json).unwrap_or_default();
        let Some(dict) = TR_DICT.read().unwrap().clone() else { return "[]".into() };
        serde_json::to_string(&dict.missing(&texts)).unwrap_or_default()
    }

    /// Starts translating what the translation check found (JSON `trfill::Request`); false while one runs.
    pub fn tr_fill_start(json: String) -> bool {
        serde_json::from_str::<trfill::Request>(&json).is_ok_and(trfill::start)
    }

    /// The translation running or last run, as `ai_progress` gives an analysis; its report `{rows, file, kept}`.
    pub fn tr_fill_progress() -> String {
        trfill::progress().map(|p| serde_json::to_string(&p).unwrap_or_default()).unwrap_or_default()
    }

    /// Stops the translation running.
    pub fn tr_fill_cancel() {
        trfill::cancel();
    }

    /// Whether GitHub's `gh` is there and signed in, to offer the rows to POBT.
    pub async fn tr_gh_ready() -> bool {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let _ = tx.send(trfill::gh_ready());
        });
        rx.await.unwrap_or(false)
    }

    /// Offers rows (JSON `trfill::Offer`) to POBT as a pull request with `gh`: JSON `{url}`, or `{error}`.
    pub async fn tr_submit(json: String) -> String {
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let out = serde_json::from_str::<trfill::Offer>(&json).map_err(|e| e.to_string()).and_then(|o| trfill::submit(&o));
            let _ = tx.send(out);
        });
        let out = rx.await.unwrap_or_else(|_| Err("gh: stopped".into()));
        match out {
            Ok(url) => serde_json::json!({ "url": url }).to_string(),
            Err(error) => serde_json::json!({ "error": error }).to_string(),
        }
    }

    /// The report kept beside the build file `path` (`<name>.ai.json` for `<name>.xml`), as `ai_progress` gives one;
    /// "" for none.
    pub fn ai_saved(path: String) -> String {
        let path = PathBuf::from(path);
        if path.extension().and_then(|e| e.to_str()) != Some("xml") {
            return String::new();
        }
        ai::saved(&path).map(|p| serde_json::to_string(&p).unwrap_or_default()).unwrap_or_default()
    }

    /// Keeps a report (`json`, as `ai_progress` gives one) beside the build file `path`: for a build analysed before
    /// it had a file. Whether it was written.
    pub fn ai_save(path: String, json: String) -> bool {
        let path = PathBuf::from(path);
        match serde_json::from_str::<ai::Progress>(&json) {
            Ok(p) if path.extension().and_then(|e| e.to_str()) == Some("xml") => ai::save(&path, &p).is_ok(),
            _ => false,
        }
    }

    /// The socket groups of a build (`json`: `{ path | code }`), as POB's sidebar lists them, as JSON
    /// `[{ group, label, main }]`: the skills the AI analysis may analyse.
    pub fn ai_skills(json: String) -> String {
        let v: serde_json::Value = serde_json::from_str(&json).unwrap_or_default();
        let field = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
        serde_json::to_string(&ai::skills_of(&field("path"), &field("code"))).unwrap_or_default()
    }

    /// The AI's reports kept (`json`: `ai::HistoryRequest`, `{ op: "list" | "delete" | "clear", build, id }`), newest
    /// first, as `ai_progress` gives each one; after a delete or clear, those left.
    pub fn ai_history(json: String) -> String {
        let req: ai::HistoryRequest = serde_json::from_str(&json).unwrap_or_default();
        serde_json::to_string(&ai::history(&req)).unwrap_or_default()
    }

    /// Switches the translation on or off while POB runs.
    pub fn set_translate(on: bool) {
        if let Some(s) = session() {
            s.translate.store(on, Ordering::SeqCst);
            s.poke.store(true, Ordering::SeqCst);
        }
    }

    /// Whether the translation is on.
    pub fn translating() -> bool {
        session().is_some_and(|s| s.translate.load(Ordering::SeqCst))
    }
}

/// Loads the dictionary of `language` in the background.
fn load_dictionary(language: Option<String>) {
    let Some(language) = language else {
        *translate::DICT.write().unwrap() = None;
        return;
    };
    std::thread::spawn(move || {
        let dict = translate::Dictionary::load(&language);
        *translate::DICT.write().unwrap() = Some(Arc::new(dict));
    });
    watch_dictionaries();
}

/// The running Path of Building: start it with `Pob.start` first.
#[component]
pub fn PobCanvas() -> impl IntoElement {
    match session() {
        Some(shared) => pob_view(shared).into_element(),
        None => view().into_element(),
    }
}

// ========
// POB view
// ========

fn rgba(c: [f32; 4]) -> Rgba {
    Rgba { r: c[0].clamp(0.0, 1.0), g: c[1].clamp(0.0, 1.0), b: c[2].clamp(0.0, 1.0), a: c[3].clamp(0.0, 1.0) }
}

fn rect(x: f32, y: f32, w: f32, h: f32) -> Bounds<Points> {
    bounds(point(px(x), px(y)), size(px(w), px(h)))
}

fn src_rect(s: [f32; 4]) -> Bounds<ScaledPixels> {
    Bounds {
        origin: Point { x: ScaledPixels(s[0]), y: ScaledPixels(s[1]) },
        size: Size { width: ScaledPixels(s[2]), height: ScaledPixels(s[3]) },
    }
}

/// The canvas drawings `paint` made, and the microseconds it took (`Pob.pobPerf`).
static PAINTS: AtomicU64 = AtomicU64::new(0);
static PAINT_US: AtomicU64 = AtomicU64::new(0);

/// Records POB's frame as a canvas drawing, counted for the FPS overlay.
fn paint(frame: &Frame, hide_tips: bool) -> Painter {
    let begin = std::time::Instant::now();
    let p = record(frame, pixel_ratio(), hide_tips);
    PAINTS.fetch_add(1, Ordering::Relaxed);
    PAINT_US.fetch_add(begin.elapsed().as_micros() as u64, Ordering::Relaxed);
    p
}

/// POB's frame as a canvas drawing. With the tree on its own canvas, under this one, its viewport is left empty: what
/// POB drew under the tree is drawn around it.
pub(crate) fn record(frame: &Frame, ratio: f32, hide_tips: bool) -> Painter {
    let mut p = Painter::new().text_baseline(CanvasTextBaseline::Alphabetic);
    // Every image drawn so far, first and out of sight: the canvas keeps
    // only the images a drawing names, and finds them early in the list.
    for uri in frame.images.iter() {
        p = p.draw_image(uri, rect(-8.0, -8.0, 1.0, 1.0));
    }
    let hole = frame.tree.as_ref().map(|t| t.viewport);
    if let Some([x, y, w, h]) = hole {
        // The screen but the tree's viewport, as four rectangles.
        let (sw, sh) = (frame.width.max(x + w), frame.height.max(y + h));
        p = p
            .save()
            .begin_path()
            .rect(rect(0.0, 0.0, sw, y))
            .rect(rect(0.0, y + h, sw, sh - y - h))
            .rect(rect(0.0, y, x, h))
            .rect(rect(x + w, y, sw - x - w, h))
            .clip();
    }
    p = p.fill_color(rgba(frame.clear)).fill_rect(0.0, 0.0, frame.width, frame.height);
    let (under, over) = ui_items(frame, hide_tips);
    p = draw_items(p, &under, ratio);
    if hole.is_some() {
        p = p.restore();
    }
    draw_items(p, &over, ratio)
}

/// The items of the canvas over the tree: those POB drew under the tree, and the rest; the tree's tooltips left out
/// when `hide_tips` (the tree moves natively, and they are where it was).
fn ui_items(frame: &Frame, hide_tips: bool) -> (Vec<&frame::Item>, Vec<&frame::Item>) {
    let under = if frame.tree.is_some() { frame.under_tree.min(frame.items.len()) } else { 0 };
    let tips: std::collections::HashSet<usize> =
        if hide_tips { frame.tree_tips.iter().copied().collect() } else { Default::default() };
    let (mut below, mut above) = (Vec::new(), Vec::new());
    for (i, item) in frame.items.iter().enumerate() {
        if tips.contains(&i) {
            continue;
        }
        if i < under { below.push(item) } else { above.push(item) }
    }
    (below, above)
}

/// The classic tree's items (in its coordinates) as a canvas drawing, panned by `pan_x`, `pan_y` and zoomed by
/// `zoom`: NSH composites it from its tiles while those change, and draws it anew only when the items do.
pub(crate) fn record_tree(tree: &TreeItems, pan_x: &AnimatedValue, pan_y: &AnimatedValue, zoom: &AnimatedValue) -> Painter {
    let mut p = Painter::new().save().translate(pan_x, pan_y).scale(zoom, zoom).text_baseline(CanvasTextBaseline::Alphabetic);
    let mut state = DrawState::default();
    let inv = 1.0 / tree.scale.max(1e-6);
    for item in &tree.items {
        p = match &item.cmd {
            // Text keeps the size POB gave it on the screen at the tree's scale then.
            Cmd::Text { x, y, baseline, font, text, color } => state
                .alpha(p, 1.0)
                .save()
                .translate(*x, *y)
                .scale(inv, inv)
                .font(font)
                .fill_color(rgba(*color))
                .fill_text(text, 0.0, *baseline)
                .restore(),
            cmd => draw_cmd(p, cmd, &mut state, 1.0),
        };
    }
    p.restore()
}

/// What the drawing has set so far, to set it only when it changes.
struct DrawState {
    alpha: f32,
    font: Option<Arc<str>>,
}

impl Default for DrawState {
    fn default() -> Self {
        Self { alpha: 1.0, font: None }
    }
}

impl DrawState {
    fn alpha(&mut self, p: Painter, a: f32) -> Painter {
        if (a - self.alpha).abs() > f32::EPSILON {
            self.alpha = a;
            p.global_alpha(a)
        } else {
            p
        }
    }
}

/// `items`, each in its viewport (offset to its corner and clipped to it).
fn draw_items(mut p: Painter, items: &[&frame::Item], ratio: f32) -> Painter {
    let mut viewport: Option<[f32; 4]> = None;
    let mut state = DrawState::default();
    for item in items {
        if viewport != Some(item.viewport) {
            if viewport.is_some() {
                p = p.restore();
                state = DrawState::default();
            }
            let [x, y, w, h] = item.viewport;
            p = p.save().begin_path().rect(rect(x, y, w, h)).clip().translate(x, y);
            viewport = Some(item.viewport);
        }
        p = draw_cmd(p, &item.cmd, &mut state, ratio);
    }
    if viewport.is_some() {
        p = p.restore();
    }
    p
}

/// One draw command. Text starts on whole device pixels (`ratio` of them a point): its stems then land on pixels, not
/// across two.
fn draw_cmd(p: Painter, cmd: &Cmd, state: &mut DrawState, ratio: f32) -> Painter {
    let ratio = ratio.max(1.0);
    let snap = |v: f32| (v * ratio).round() / ratio;
    match cmd {
        Cmd::Rect { rect: r, color } => {
            let p = state.alpha(p, 1.0);
            p.fill_color(rgba(*color)).fill_rect(r[0], r[1], r[2], r[3])
        }
        Cmd::Poly { pts, color } => {
            let p = state.alpha(p, 1.0);
            p.fill_color(rgba(*color))
                .begin_path()
                .move_to(pts[0], pts[1])
                .line_to(pts[2], pts[3])
                .line_to(pts[4], pts[5])
                .line_to(pts[6], pts[7])
                .close_path()
                .fill()
        }
        Cmd::Image { uri, src, dst, alpha: a } => {
            let p = state.alpha(p, *a);
            p.draw_image_part(uri, Some(src_rect(*src)), rect(dst[0], dst[1], dst[2], dst[3]))
        }
        Cmd::ImageAffine { uri, src, dst, m, clip, alpha: a } => {
            let mut p = state.alpha(p, *a).save();
            if let Some(clip) = clip {
                p = p
                    .begin_path()
                    .move_to(clip[0], clip[1])
                    .line_to(clip[2], clip[3])
                    .line_to(clip[4], clip[5])
                    .line_to(clip[6], clip[7])
                    .close_path()
                    .clip();
            }
            p.transform(*m)
                .draw_image_part(uri, Some(src_rect(*src)), rect(dst[0], dst[1], dst[2], dst[3]))
                .restore()
        }
        Cmd::Text { x, y, baseline, font: f, text, color } => {
            let mut p = state.alpha(p, 1.0);
            if state.font.as_deref() != Some(f.as_ref()) {
                p = p.font(f);
                state.font = Some(f.clone());
            }
            p.fill_color(rgba(*color)).fill_text(text, snap(*x), snap(*y + *baseline))
        }
    }
}

/// POB's name for a key the platform reports, if POB has one.
fn key_name(key: &str) -> Option<String> {
    let named = match key {
        "Backspace" => "BACK",
        "Tab" => "TAB",
        "Enter" => "RETURN",
        "Escape" => "ESCAPE",
        "Shift" => "SHIFT",
        "Control" => "CTRL",
        "Alt" => "ALT",
        "Pause" => "PAUSE",
        "PageUp" => "PAGEUP",
        "PageDown" => "PAGEDOWN",
        "End" => "END",
        "Home" => "HOME",
        "PrintScreen" => "PRINTSCREEN",
        "Insert" => "INSERT",
        "Delete" => "DELETE",
        "ArrowUp" => "UP",
        "ArrowDown" => "DOWN",
        "ArrowLeft" => "LEFT",
        "ArrowRight" => "RIGHT",
        "NumLock" => "NUMLOCK",
        "ScrollLock" => "SCROLLLOCK",
        k if k.len() >= 2 && k.len() <= 3 && k.starts_with('F') && k[1..].parse::<u8>().is_ok_and(|n| (1..=15).contains(&n)) => {
            return Some(k.to_string());
        }
        k => {
            let mut chars = k.chars();
            let c = chars.next()?;
            if chars.next().is_some() || !c.is_ascii() {
                return None;
            }
            return Some(c.to_ascii_lowercase().to_string());
        }
    };
    Some(named.to_string())
}

fn sync_modifiers(shared: &Shared, m: &Modifiers) {
    shared.set_key("SHIFT", m.shift);
    shared.set_key("CTRL", m.ctrl);
    shared.set_key("ALT", m.alt);
}

/// The classic tree's canvas on the UI thread: the pointer's input it takes ([`TreeInput`]), and the animated values
/// that pan and zoom the canvas.
#[derive(Clone)]
struct TreeUi {
    input: Rc<RefCell<TreeInput>>,
    pan_x: AnimatedValue,
    pan_y: AnimatedValue,
    zoom: AnimatedValue,
    /// The wheel's turns so far: it settles once no other came for [`WHEEL_SETTLE`].
    wheel_turns: Rc<Cell<u64>>,
    /// Whether the tree's tooltips are hidden (the tree moves natively): the canvas over it reads it.
    hide_tips: Signal<bool>,
}

/// A wheel's vertical turn, down positive: a mouse's notches, or a trackpad's points.
#[derive(Clone, Copy)]
enum Wheel {
    Lines(f32),
    Points(f32),
}

/// How long the wheel's zoom animates to where a notch takes it.
const WHEEL_MS: f32 = 120.0;
/// How long after the wheel's last turn its zoom goes to POB.
const WHEEL_SETTLE: Duration = Duration::from_millis(160);

impl TreeUi {
    fn new(shared: Arc<Shared>) -> Self {
        Self {
            input: Rc::new(RefCell::new(TreeInput::new(shared))),
            pan_x: animated_value(0.0),
            pan_y: animated_value(0.0),
            zoom: animated_value(1.0),
            wheel_turns: Rc::new(Cell::new(0)),
            hide_tips: signal(false),
        }
    }

    /// Moves the canvas's values as the input says.
    fn apply(&self) {
        let hide = self.input.borrow().hides_tips();
        if hide != self.hide_tips.get_untracked() {
            self.hide_tips.set(hide);
        }
        let Some(m) = self.input.borrow_mut().take_move() else { return };
        match m {
            TreeMove::Set(v) => {
                self.pan_x.set(v.pan_x);
                self.pan_y.set(v.pan_y);
                self.zoom.set(v.zoom);
            }
            TreeMove::Animate(v) => {
                // The same timing for all three: the pan is affine in the zoom, so the point under the pointer stays.
                drop(self.pan_x.timing(v.pan_x, WHEEL_MS, Easing::EaseOut));
                drop(self.pan_y.timing(v.pan_y, WHEEL_MS, Easing::EaseOut));
                drop(self.zoom.timing(v.zoom, WHEEL_MS, Easing::EaseOut));
            }
        }
    }

    fn frame(&self, frame: &Frame) {
        self.input.borrow_mut().frame(frame.tree.as_deref());
        self.apply();
    }

    fn pointer(&self, x: f32, y: f32) {
        self.input.borrow_mut().pointer(x, y);
        self.apply();
    }

    /// The left button down: POB's, unless the tree takes it.
    fn down(&self, s: &Shared, x: f32, y: f32, double: bool) {
        let taken = self.input.borrow_mut().press(x, y, double);
        if !taken {
            s.set_key("LEFTBUTTON", true);
            s.send(Input::KeyDown("LEFTBUTTON".into(), double));
        }
        *s.last_input.lock().unwrap() = std::time::Instant::now();
        s.poke.store(true, Ordering::SeqCst);
    }

    /// The pointer taken away from the canvas (the responder terminated): the gesture ends, and POB's left button
    /// goes up if POB had it down.
    fn cancel(&self, s: &Shared) {
        self.input.borrow_mut().cancel();
        self.apply();
        if s.keys.lock().unwrap().contains("LEFTBUTTON") {
            s.set_key("LEFTBUTTON", false);
            s.send(Input::KeyUp("LEFTBUTTON".into()));
            s.poke.store(true, Ordering::SeqCst);
        }
    }

    /// The right button down: the wheel's zoom to POB first, then the button, where it went down.
    fn context(&self, s: &Shared, x: f32, y: f32) {
        self.input.borrow_mut().context(x, y);
        self.apply();
        s.set_key("RIGHTBUTTON", true);
        s.send(Input::KeyDown("RIGHTBUTTON".into(), false));
        s.poke.store(true, Ordering::SeqCst);
    }

    fn up(&self, s: &Shared, x: f32, y: f32) {
        let taken = self.input.borrow_mut().release(x, y);
        self.apply();
        if !taken && s.keys.lock().unwrap().contains("LEFTBUTTON") {
            s.set_key("LEFTBUTTON", false);
            s.send(Input::KeyUp("LEFTBUTTON".into()));
            s.poke.store(true, Ordering::SeqCst);
        }
    }

    /// The wheel by `dy` notches (a mouse's) or points (a trackpad's), down positive: the tree's zoom, or POB's
    /// wheel. On the tree a notch is a level, and a trackpad a level per [`tree_layer::PIXELS_PER_LEVEL`].
    fn wheel(&self, s: &Shared, x: f32, y: f32, dy: Wheel, shift: bool) {
        let notches = match dy {
            Wheel::Lines(n) => n,
            Wheel::Points(p) => p / 40.0,
        };
        if notches == 0.0 {
            return;
        }
        let count = (notches.abs().round().max(1.0) as usize).min(5);
        self.pointer(x, y);
        let mut input = self.input.borrow_mut();
        let taken = match dy {
            Wheel::Lines(n) => input.wheel(x, y, if n > 0.0 { -(count as i32) } else { count as i32 }, shift),
            Wheel::Points(p) => input.wheel_pixels(x, y, p, shift),
        };
        drop(input);
        if taken {
            self.apply();
            let turn = self.wheel_turns.get() + 1;
            self.wheel_turns.set(turn);
            let ui = self.clone();
            set_timeout(WHEEL_SETTLE, move || {
                if ui.wheel_turns.get() == turn {
                    ui.input.borrow_mut().settle();
                    ui.apply();
                }
            });
            return;
        }
        // nsh-core follows the DOM: positive y scrolls down.
        let name = if notches > 0.0 { "WHEELDOWN" } else { "WHEELUP" };
        for _ in 0..count {
            s.send(Input::KeyDown(name.into(), false));
            s.send(Input::KeyUp(name.into()));
        }
        s.poke.store(true, Ordering::SeqCst);
    }

    /// The benchmark's pointer, as the user's.
    fn synthetic(&self, s: &Shared, p: Pointer) {
        match p {
            Pointer::Down(x, y) => {
                self.pointer(x, y);
                self.down(s, x, y, false);
            }
            Pointer::Move(x, y) => self.pointer(x, y),
            Pointer::Up(x, y) => self.up(s, x, y),
            Pointer::Wheel(x, y, dy) => self.wheel(s, x, y, Wheel::Lines(dy), false),
        }
        *s.last_input.lock().unwrap() = std::time::Instant::now();
        s.poke.store(true, Ordering::SeqCst);
    }
}

fn pob_view(shared: Arc<Shared>) -> impl IntoElement {
    let frame = signal(Arc::new(Frame::default()));
    let error = signal(None::<String>);
    let title = signal(String::new());
    let tree = TreeUi::new(shared.clone());
    // The tree's items, changed only when they are; and where it is.
    let tree_items = signal(None::<Arc<TreeItems>>);
    let tree_viewport = signal(None::<[f32; 4]>);
    let tree_shown = signal(false);
    {
        let shared = shared.clone();
        let tree = tree.clone();
        let seen = std::cell::Cell::new(0u64);
        set_interval(Duration::from_millis(8), move || {
            for p in std::mem::take(&mut *shared.pointer.lock().unwrap()) {
                tree.synthetic(&shared, p);
            }
            let generation = shared.generation.load(Ordering::SeqCst);
            if generation != seen.get() {
                seen.set(generation);
                let next = shared.frame.lock().unwrap().clone();
                // The tree's new items and its view in the same turn: the canvas never shows one without the other.
                tree.frame(&next);
                let items = next.tree.as_ref().map(|t| t.items.clone());
                if items.as_ref().map(|i| i.version) != tree_items.with_untracked(|i| i.as_ref().map(|i| i.version)) {
                    tree_items.set(items);
                }
                let viewport = next.tree.as_ref().map(|t| t.viewport);
                if viewport != tree_viewport.get_untracked() {
                    tree_viewport.set(viewport);
                }
                if viewport.is_some() != tree_shown.get_untracked() {
                    tree_shown.set(viewport.is_some());
                }
                if !frame.with_untracked(|f| f.same_ui(&next)) {
                    frame.set(next);
                }
                let e = shared.error.lock().unwrap().clone();
                if e != error.get_untracked() {
                    error.set(e);
                }
            }
            let t = shared.title.lock().unwrap().clone();
            if t != title.get_untracked() {
                let mut a = WindowAttributes::default();
                a.title = Some(format!("{t} - pobt"));
                current_window().set(a);
                title.set(t);
            }
            // POB quitting ends POBT, unless it quits to go back to the launcher; or to update its runtime, which a new
            // POBT applies before it loads it.
            if shared.exited.load(Ordering::SeqCst) && !shared.to_launcher.load(Ordering::SeqCst) {
                if shared.runtime_update.load(Ordering::SeqCst) {
                    relaunch();
                }
                std::process::exit(0);
            }
        });
    }

    let s = shared.clone();
    let on_layout = move |b: &Bounds<Points>| {
        *s.screen.lock().unwrap() = (b.size.width.0, b.size.height.0);
        s.poke.store(true, Ordering::SeqCst);
    };
    let s = shared.clone();
    let t = tree.clone();
    let on_move = move |e: &MouseEvent| {
        t.pointer(e.position.x.0, e.position.y.0);
        sync_modifiers(&s, &e.modifiers);
        *s.last_input.lock().unwrap() = std::time::Instant::now();
        s.poke.store(true, Ordering::SeqCst);
    };
    let s = shared.clone();
    let t = tree.clone();
    // The left button through the responder system, so a drag keeps
    // reporting where the pointer is (the tree pans from it).
    let last_click = std::cell::Cell::new((f64::MIN, 0.0f32, 0.0f32));
    let on_down = move |e: &ResponderEvent| {
        let (x, y) = (e.location.x.0, e.location.y.0);
        let (time, lx, ly) = last_click.get();
        let double = e.timestamp - time < 450.0 && (x - lx).abs() < 5.0 && (y - ly).abs() < 5.0;
        last_click.set(if double { (f64::MIN, 0.0, 0.0) } else { (e.timestamp, x, y) });
        t.pointer(x, y);
        sync_modifiers(&s, &e.modifiers);
        t.down(&s, x, y, double);
    };
    let s = shared.clone();
    let t = tree.clone();
    let on_drag = move |e: &ResponderEvent| {
        t.pointer(e.location.x.0, e.location.y.0);
        *s.last_input.lock().unwrap() = std::time::Instant::now();
        s.poke.store(true, Ordering::SeqCst);
    };
    let s = shared.clone();
    let t = tree.clone();
    let on_up = move |e: &ResponderEvent| t.up(&s, e.location.x.0, e.location.y.0);
    let s = shared.clone();
    let t = tree.clone();
    let on_context = move |e: &ContextMenuEvent| t.context(&s, e.position.x.0, e.position.y.0);
    let s = shared.clone();
    let t = tree.clone();
    let on_terminate = move |_: &ResponderEvent| t.cancel(&s);
    let s = shared.clone();
    let on_mouse_up = move |e: &MouseEvent| {
        let name = match e.button {
            Some(MouseButton::Right) => "RIGHTBUTTON",
            Some(MouseButton::Middle) => "MIDDLEBUTTON",
            _ => return,
        };
        s.set_key(name, false);
        s.send(Input::KeyUp(name.into()));
        s.poke.store(true, Ordering::SeqCst);
    };
    let s = shared.clone();
    let t = tree.clone();
    let on_wheel = move |e: &WheelEvent| {
        let dy = match e.delta {
            WheelDelta::Lines(p) => Wheel::Lines(p.y),
            WheelDelta::Points(p) => Wheel::Points(p.y.0),
        };
        sync_modifiers(&s, &e.modifiers);
        t.wheel(&s, e.position.x.0, e.position.y.0, dy, e.modifiers.shift);
    };
    let s = shared.clone();
    let on_key_down = move |e: &KeyEvent| key_down(&s, e, frame.with_untracked(|f| f.text_input.is_none()));
    let s = shared.clone();
    let on_key_up = move |e: &KeyEvent| key_up(&s, e);

    // POB's focused edit box takes text from an input method through a native input over it (a sink, as NSH's
    // editor has): the canvas has no input method. The sink is there while a box has the focus, and takes it.
    let canvas_ref = element_ref();
    let sink_ref = element_ref();
    let composing = signal(String::new());
    let s = shared.clone();
    // Where the sink goes: POB's focused box, from its caret on.
    let at = move |i: usize| frame.with(|f| f.text_input.map_or(0.0, |r| r[i]));
    let sink = move || {
        // A focused native input gets no key events: its keys reach POB through bindings, which fire before the
        // input, and not while an input method composes (it keeps its keys).
        for &(keystroke, key, ctrl, shift) in SINK_KEYS {
            let s = s.clone();
            let options = KeyOptions { when: When::Always, repeat: true, for_focus: true, ..Default::default() };
            on_key_with(keystroke, options, move |_| {
                s.set_key("CTRL", ctrl);
                s.set_key("SHIFT", shift);
                s.send(Input::KeyDown(key.to_string(), false));
                s.send(Input::KeyUp(key.to_string()));
                s.poke.store(true, Ordering::SeqCst);
            });
        }
        let typed = s.clone();
        // What the sink holds, and its text held back while an input method composes: it reports the committed
        // text just before the composition ends. What changes in it is what was typed (deletions are the keys').
        let held = std::rc::Rc::new(std::cell::RefCell::new(String::new()));
        let pending = std::rc::Rc::new(std::cell::RefCell::new(None::<String>));
        let is_composing = std::rc::Rc::new(std::cell::Cell::new(false));
        // The sink's value, emptied after each change so its caret, which the input method's candidates follow,
        // stays at the start of POB's box. It follows what the platform reports, so emptying it is a change.
        let value = signal(String::new());
        let take = {
            let held = held.clone();
            move |text: &str| {
                let mut held = held.borrow_mut();
                for c in inserted(&held, text).chars().filter(|c| !c.is_control()) {
                    typed.send(Input::Char(c.to_string()));
                }
                *held = text.to_owned();
                typed.poke.store(true, Ordering::SeqCst);
                value.set(text.to_owned());
                if !text.is_empty() {
                    set_timeout(Duration::ZERO, move || value.set(String::new()));
                }
            }
        };
        let (take_now, pending_now, composing_now) = (take.clone(), pending.clone(), is_composing.clone());
        input()
            .element_ref(&sink_ref)
            .absolute()
            .z_index(2)
            .left(move || Length::from(px(at(0))))
            .top(move || Length::from(px(at(1))))
            .w(move || Length::from(px(at(2))))
            .h(move || Length::from(px(at(3))))
            .p_0()
            .border(px(0.0))
            .opacity(0.02)
            .pointer_events(PointerEvents::None)
            .caret(false)
            .value(move || value.get())
            .auto_focus(true)
            .auto_correct(false)
            .auto_capitalize(AutoCapitalize::None)
            // POB pastes with Ctrl+V itself.
            .paste_behavior(PasteBehavior::Report)
            .on_composition_change(move |c: &Composition| {
                is_composing.set(c.composing);
                composing.set(c.text.clone());
                if !c.composing {
                    if let Some(text) = pending.borrow_mut().take() {
                        take(&text);
                    }
                }
            })
            .on_change(move |text: &str| {
                if composing_now.get() {
                    *pending_now.borrow_mut() = Some(text.to_owned());
                } else {
                    take_now(text);
                }
            })
    };
    // Back to the canvas once no box has the focus; back to the sink after a click while one has.
    // Whether a box has the focus, changed only when it does: the sink lives while it has.
    let editing = signal(false);
    effect(move || {
        let now = frame.with(|f| f.text_input.is_some());
        if editing.get_untracked() != now {
            editing.set(now);
            if !now {
                composing.set(String::new());
                canvas_ref.focus();
            }
        }
    });
    let on_mouse_up = {
        let up = on_mouse_up;
        move |e: &MouseEvent| {
            up(e);
            if frame.with_untracked(|f| f.text_input.is_some()) {
                sink_ref.focus();
            }
        }
    };

    // The tree on a canvas of its own, under POB's: panned and zoomed by the animated values, drawn anew only when its
    // items change.
    let tree_canvas = {
        let tree = tree.clone();
        let at = move |i: usize| tree_viewport.with(|v| v.map_or(0.0, |v| v[i]));
        move || {
            let tree = tree.clone();
            tree_shown.get().then(move || {
                view()
                    .absolute()
                    .left(move || Length::from(px(at(0))))
                    .top(move || Length::from(px(at(1))))
                    .w(move || Length::from(px(at(2))))
                    .h(move || Length::from(px(at(3))))
                    .overflow_hidden()
                    // POB's clear colour, until the tree's first drawing is there.
                    .bg(rgb(0x000000))
                    .pointer_events(PointerEvents::None)
                    .z_index(0)
                    .child(
                        canvas(move || {
                            tree_items.with(|t| match t {
                                Some(t) => record_tree(t, &tree.pan_x, &tree.pan_y, &tree.zoom),
                                None => Painter::new(),
                            })
                        })
                        .size_full(),
                    )
            })
        }
    };

    view()
        .flex_1()
        .child(dynamic(tree_canvas))
        .child(
            canvas(move || {
                let hide = tree.hide_tips.get();
                frame.with(|f| paint(f, hide))
            })
                .element_ref(&canvas_ref)
                .absolute()
                .left(px(0.0))
                .top(px(0.0))
                .size_full()
                .z_index(1)
                .focusable(true)
                .capture_keys(KeyCapture::All)
                .on_layout(on_layout)
                .on_mouse_move(on_move)
                .claim_touches(TouchClaim::on_start())
                .keep_touches(true)
                .on_responder_grant(on_down)
                .on_responder_move(on_drag)
                .on_responder_release(on_up)
                .on_responder_terminate(on_terminate)
                .on_context_menu(on_context)
                .on_mouse_up(on_mouse_up)
                .on_wheel(on_wheel)
                .on_key_down(on_key_down)
                .on_key_up(on_key_up),
        )
        .child(dynamic(move || editing.get().then(|| sink())))
        // What the input method composes, at the end of the box, as POB cannot show it.
        .child(dynamic(move || {
            let text_ = composing.get();
            let rect = frame.with_untracked(|f| f.text_input)?;
            (!text_.is_empty()).then(|| {
                view()
                    .absolute()
                    .left(px(rect[0]))
                    .z_index(2)
                    .top(px(rect[1]))
                    .w(px(rect[2]))
                    .h(px(rect[3]))
                    .flex_row()
                    .justify_end()
                    .pointer_events(PointerEvents::None)
                    .child(
                        view()
                            .h_full()
                            .px_2()
                            .justify_center()
                            .bg(rgb(0x000000))
                            .border(px(1.0))
                            .border_color(rgb(0xb18d4e))
                            .child(text(text_).text_size(px(14.0)).text_color(rgb(0xffffff))),
                    )
            })
        }))
        .child(dynamic(move || {
            error.get().map(|e| {
                view()
                    .absolute()
                    .left(px(8.0))
                    .z_index(2)
                    .bottom(px(8.0))
                    .max_w(px(900.0))
                    .p_3()
                    .rounded(px(6.0))
                    .bg(rgb(0x450a0a))
                    .child(text(e).text_size(px(12.0)).text_color(rgb(0xfecaca)))
            })
        }))
}

/// The keys POB's edit boxes use, bound while the input method's sink has
/// the focus: the keystroke, POB's key, and whether Ctrl and Shift are down.
const SINK_KEYS: &[(&str, &str, bool, bool)] = &[
    ("backspace", "BACK", false, false),
    ("delete", "DELETE", false, false),
    ("enter", "RETURN", false, false),
    ("escape", "ESCAPE", false, false),
    ("tab", "TAB", false, false),
    ("shift+tab", "TAB", false, true),
    ("left", "LEFT", false, false),
    ("right", "RIGHT", false, false),
    ("up", "UP", false, false),
    ("down", "DOWN", false, false),
    ("home", "HOME", false, false),
    ("end", "END", false, false),
    ("pageup", "PAGEUP", false, false),
    ("pagedown", "PAGEDOWN", false, false),
    ("shift+left", "LEFT", false, true),
    ("shift+right", "RIGHT", false, true),
    ("shift+home", "HOME", false, true),
    ("shift+end", "END", false, true),
    ("mod+left", "LEFT", true, false),
    ("mod+right", "RIGHT", true, false),
    ("mod+backspace", "BACK", true, false),
    ("mod+a", "a", true, false),
    ("mod+c", "c", true, false),
    ("mod+v", "v", true, false),
    ("mod+x", "x", true, false),
    ("mod+z", "z", true, false),
    ("mod+y", "y", true, false),
];

/// A key pressed on the canvas; `chars` sends the character it types too
/// (not while an edit box has the focus: the sink types them).
fn key_down(s: &Shared, e: &KeyEvent, chars: bool) {
    sync_modifiers(s, &e.modifiers);
    // Ctrl+Shift+T switches the translation on and off.
    if e.modifiers.ctrl && e.modifiers.shift && e.key.eq_ignore_ascii_case("t") {
        let on = !s.translate.load(Ordering::SeqCst);
        s.translate.store(on, Ordering::SeqCst);
        s.poke.store(true, Ordering::SeqCst);
        return;
    }
    if let Some(name) = key_name(&e.key) {
        s.set_key(&name, true);
        s.send(Input::KeyDown(name, false));
    }
    let mut cs = e.key.chars();
    if let (true, Some(c), None) = (chars, cs.next(), cs.next()) {
        if !e.modifiers.ctrl && !e.modifiers.alt && !c.is_control() {
            s.send(Input::Char(c.to_string()));
        }
    }
    s.poke.store(true, Ordering::SeqCst);
}

fn key_up(s: &Shared, e: &KeyEvent) {
    sync_modifiers(s, &e.modifiers);
    if let Some(name) = key_name(&e.key) {
        s.set_key(&name, false);
        s.send(Input::KeyUp(name));
    }
    s.poke.store(true, Ordering::SeqCst);
}

/// What `now` has that `before` had not, between their common start and end.
fn inserted<'a>(before: &str, now: &'a str) -> &'a str {
    let start = before.char_indices().zip(now.chars()).take_while(|((_, a), b)| a == b).last().map_or(0, |((i, a), _)| i + a.len_utf8());
    let (b, n) = (&before[start..], &now[start..]);
    let end = b.chars().rev().zip(n.chars().rev()).take_while(|(a, b)| a == b).map(|(c, _)| c.len_utf8()).sum::<usize>();
    &n[..n.len() - end.min(n.len())]
}

#[cfg(test)]
mod tests {
    use super::{Arc, Cmd, Frame, inserted, manifest_version, save_text};

    #[test]
    fn sink_insertions() {
        assert_eq!(inserted("", "a"), "a");
        assert_eq!(inserted("ab", "abc"), "c");
        assert_eq!(inserted("abc", "abxc"), "x");
        assert_eq!(inserted("ab", "ab腾讯"), "腾讯");
        assert_eq!(inserted("abc", "ab"), "");
        assert_eq!(inserted("aa", "aaa"), "a");
    }

    /// The tree's tooltips are left off the canvas over it while the tree moves natively, and only they.
    #[test]
    fn tree_tooltips_hide_while_the_tree_moves() {
        use crate::frame::{Item, TreeItems, TreeLayer};
        let item = |x: f32| Item { viewport: [0.0; 4], cmd: Cmd::Rect { rect: [x, 0.0, 1.0, 1.0], color: [1.0; 4] } };
        let frame = Frame {
            items: (0..5).map(|i| item(i as f32)).collect(),
            under_tree: 1,
            tree_tips: vec![2, 3],
            tree: Some(Arc::new(TreeLayer {
                viewport: [0.0; 4],
                scale: 1.0,
                offset: [0.0; 2],
                items: Arc::new(TreeItems::default()),
                version: 0,
                zoom_level: 0,
                zoom_x: 0.0,
                zoom_y: 0.0,
                seq: 0,
                free: true,
                session: 1,
            })),
            ..Frame::default()
        };
        let xs = |items: Vec<&Item>| -> Vec<f32> {
            items.iter().map(|i| match i.cmd { Cmd::Rect { rect, .. } => rect[0], _ => -1.0 }).collect()
        };
        let (under, over) = super::ui_items(&frame, false);
        assert_eq!((xs(under), xs(over)), (vec![0.0], vec![1.0, 2.0, 3.0, 4.0]));
        let (under, over) = super::ui_items(&frame, true);
        assert_eq!((xs(under), xs(over)), (vec![0.0], vec![1.0, 4.0]));
    }

    #[test]
    fn saves_under_a_free_name() {
        let dir = std::env::temp_dir().join(format!("pobt-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(save_text(&dir, "a.csv", "1").unwrap(), dir.join("a.csv"));
        assert_eq!(save_text(&dir, "a.csv", "2").unwrap(), dir.join("a (2).csv"));
        assert_eq!(std::fs::read_to_string(dir.join("a.csv")).unwrap(), "1");
        // never out of the folder
        assert_eq!(save_text(&dir, "../b.csv", "3").unwrap(), dir.join("b.csv"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn manifest_versions() {
        assert_eq!(manifest_version("<PoBVersion>\n\t<Version number=\"2.63.0\" />"), Some("2.63.0"));
        assert_eq!(manifest_version("<Version branch=\"master\" number=\"2.68.1\" platform=\"win32\"/>"), Some("2.68.1"));
        assert_eq!(manifest_version("<Version branch=\"master\"/><Source number=\"1\"/>"), None);
        assert_eq!(manifest_version(""), None);
    }
}
