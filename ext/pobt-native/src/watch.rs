//! The character being played, for the campaign page's checks (src/leveling/watch.ts): asked of its account in the
//! background, by the name the game's log gives it, and calculated beside the build open in the editor (`host::watch`, a
//! process of its own).
//! Never signs in, never opens a browser; asks no sooner than the site's limits allow (`pace`).

use std::{
    collections::HashMap,
    hash::{DefaultHasher, Hash, Hasher},
    path::PathBuf,
    sync::{LazyLock, Mutex},
};

use serde::Deserialize;
use serde_json::Value;

use crate::{
    account::{self, Account},
    host::watch::{Source, Work, calculate, program},
    pace,
};

#[derive(Deserialize)]
struct Request {
    /// `poe1` or `poe2`.
    game: String,
    /// Tencent's client.
    tencent: bool,
    /// The character, as the log names it.
    name: String,
    /// `watch.prepare`'s: where it is in the campaign.
    place: Value,
    /// The guide's stage: `watch.lua`'s `{ stage, links, nodes }`.
    #[serde(default)]
    guide: Value,
    /// A build code in place of the account's character.
    #[serde(default)]
    code: Option<String>,
}

/// What was calculated last, by a hash of what it was calculated from: the same character is not calculated again.
static LAST: Mutex<Option<(u64, Value)>> = Mutex::new(None);

/// The account (its key) that has a character, once found.
static OWNER: LazyLock<Mutex<HashMap<(String, String), String>>> = LazyLock::new(Default::default);

fn realm(game: &str, tencent: bool) -> &'static str {
    match (game, tencent) {
        ("poe2", false) => "poe2",
        ("poe2", true) => "wegame",
        (_, true) => "tencent",
        _ => "pc",
    }
}

/// The calls a character takes, and the site they go to (WeGame's says nothing of limits).
fn cost(account: &Account) -> Option<(&'static str, usize)> {
    match account.realm.as_str() {
        "wegame" => None,
        "poe2" => Some((crate::oauth::API, 1)),
        _ => Some((account.host(), 3)),
    }
}

/// The character `name` of the account that has it: the one found before, else each of the realm's in turn.
fn ask(realm: &str, name: &str) -> Result<account::Now, String> {
    let accounts = account::accounts_with(realm, name);
    if accounts.is_empty() {
        return Err("needAccount".into());
    }
    let key = (realm.to_string(), name.to_string());
    let owner = OWNER.lock().unwrap().get(&key).cloned();
    let mut why = String::from("notFound");
    for a in accounts.iter().filter(|a| owner.as_ref().is_none_or(|o| *o == a.key())) {
        if let Some((host, calls)) = cost(a) {
            pace::turn(host, calls)?;
        }
        match account::character_now(a, name) {
            Ok(now) => {
                OWNER.lock().unwrap().insert(key, a.key());
                return Ok(now);
            }
            // another account may have it; what kept this one from saying is what is told
            Err(e) if e == "notFound" => {}
            Err(e) if e.starts_with("rateLimited") => return Err(e),
            Err(e) => why = e,
        }
    }
    Err(why)
}

/// The accounts that are asked for a character, for the player to see before the first time: `[{ name, id }]`, `id` one
/// that says nothing of the account. Asks no site.
pub fn asked(game: &str, tencent: bool, name: &str) -> Value {
    let one = |a: &Account| {
        let mut hash = DefaultHasher::new();
        a.key().hash(&mut hash);
        serde_json::json!({ "name": a.name, "id": format!("{:x}", hash.finish()) })
    };
    account::accounts_with(realm(game, tencent), name).iter().map(one).collect()
}

/// The gems whose experience is full for their next level, by name: an item's `socketedItems`, as the site has them.
fn ready_gems(items: &Value) -> Vec<String> {
    let mut out = Vec::new();
    for gem in items["items"].as_array().into_iter().flatten().flat_map(|i| i["socketedItems"].as_array().into_iter().flatten()) {
        let full = gem["additionalProperties"].as_array().into_iter().flatten().any(|p| p["displayMode"] == 2 && p["progress"].as_f64().is_some_and(|p| p >= 1.0));
        if let (true, true, Some(name)) = (full, gem["nextLevelRequirements"].is_array(), gem["typeLine"].as_str()) {
            out.push(name.to_string());
        }
    }
    out
}

/// The snapshot: `watch.read`'s answer (service/watch.lua), with `ready` (gems to level up).
pub fn snapshot(request: &str) -> Result<Value, String> {
    let mut r: Request = serde_json::from_str(request).map_err(|e| format!("network: {e}"))?;
    let s = crate::settings::Settings::load();
    let dir: PathBuf = if r.game == "poe2" { s.poe2_dir } else { s.poe1_dir }.filter(|d| d.join("Launch.lua").is_file()).ok_or("noPob")?;
    let mut ready = Vec::new();
    let source = match r.code {
        Some(code) => Source::Code(code),
        None => {
            let now = ask(realm(&r.game, r.tencent), &r.name)?;
            ready = ready_gems(&now.items);
            r.place["quests"] = now.character["passives"]["quest_stats"].clone();
            now.source()
        }
    };
    let mut hash = DefaultHasher::new();
    (&dir, r.place.to_string(), r.guide.to_string()).hash(&mut hash);
    match &source {
        Source::Code(code) => code.hash(&mut hash),
        Source::Character { name, character, items, passives } => (name, character, items, passives).hash(&mut hash),
    }
    let hash = hash.finish();
    let kept = LAST.lock().unwrap().as_ref().filter(|(h, _)| *h == hash).map(|(_, v)| v.clone());
    let mut out = match kept {
        Some(v) => v,
        None => {
            let v = calculate(program().map_err(|e| e.to_string())?, &Work { pob_dir: dir, source, place: r.place, guide: r.guide })?;
            *LAST.lock().unwrap() = Some((hash, v.clone()));
            v
        }
    };
    out["ready"] = ready.into();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_realm_of_a_client() {
        assert_eq!(realm("poe1", false), "pc");
        assert_eq!(realm("poe1", true), "tencent");
        assert_eq!(realm("poe2", false), "poe2");
        assert_eq!(realm("poe2", true), "wegame");
    }

    #[test]
    fn gems_ready_to_level() {
        let gem = |name: &str, progress: f64, next: bool| {
            let mut g = json!({ "typeLine": name, "additionalProperties": [{ "name": "Experience", "displayMode": 2, "progress": progress }] });
            if next {
                g["nextLevelRequirements"] = json!([{ "name": "Level" }]);
            }
            g
        };
        let items = json!({ "items": [{ "socketedItems": [gem("Fireball", 1.0, true), gem("Arc", 0.4, true), gem("Spark", 1.0, false)] }, {}] });
        assert_eq!(ready_gems(&items), ["Fireball"]);
    }
}
