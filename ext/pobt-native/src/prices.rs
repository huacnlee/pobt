//! Prices on the trade sites of the realms poe.ninja does not cover: Tencent's (poe.game.qq.com, Path of Exile and
//! Path of Exile 2, which answers only with the `POESESSID` of an account the Characters page keeps) and Garena's
//! (pathofexile.tw, which answers without one). Kakao's site lists the official realm's leagues and listings: its
//! prices are poe.ninja's, and it is not asked here.
//!
//! An item is searched as the site's own trade page would (`search_body`), cheapest first, and its cheapest listings
//! fetched (`/api/trade/fetch`); a currency's rate comes from the site's bulk exchange (`/api/trade/exchange`). What
//! is given back is the listings as they are: `src/prices/core` drops the outliers, takes the median and converts
//! with the realm's own rates, which it gives back here (`set_rates`) for the browser extension's bridge to value a
//! listing with (`convert`).
//!
//! The sites limit how often an address may ask, and say so on every answer (`X-Rate-Limit-<rule>: max:period:penalty`
//! and `X-Rate-Limit-<rule>-State: hits:period:restricted`, one triple a window): each kind of call (search, fetch,
//! exchange, the item list) of a site is a queue of one, which waits before a call until the site's last answer and
//! the calls made since leave room in every window, one call short of its limit (the user's browser shares the
//! address); a call that would wait longer than a minute is not made.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// What a page of POBT asks for (`Pob.tradePrice`): an item of `realm`'s `league` by its English `name`.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceRequest {
    pub realm: String,
    pub league: String,
    /// "unique", "gem", "base" (a currency's price is `exchange`'s).
    pub kind: String,
    pub name: String,
    /// The name as the site writes it, when the caller knows it: tried first.
    #[serde(default)]
    pub site_name: Option<String>,
    #[serde(default)]
    pub variant: Variant,
    /// How many of the cheapest listings to fetch (at most 10, the site's page).
    #[serde(default)]
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Variant {
    pub level: Option<u32>,
    pub quality: Option<u32>,
    pub corrupted: Option<bool>,
    pub links: Option<u32>,
}

/// `Pob.tradeExchange`: `want` bought with `have` on `realm`'s bulk exchange (trade ids: "divine", "chaos").
#[derive(Debug, Clone, Deserialize)]
pub struct ExchangeRequest {
    pub realm: String,
    pub league: String,
    pub have: String,
    pub want: String,
}

/// A trade site POBT prices from.
#[derive(Debug, Clone, PartialEq)]
pub struct Site {
    pub host: &'static str,
    /// `trade` or `trade2`.
    pub api: &'static str,
    /// Whether it answers only with an account's `POESESSID`.
    pub login: bool,
    /// The language of its names, as `trs` names it.
    pub language: &'static str,
    pub game: &'static str,
}

/// The site of `realm`, for the realms whose prices are their site's own; None for poe.ninja's (pc, kakao, poe2…).
pub fn site(realm: &str) -> Option<Site> {
    let (host, language, login) = match realm.strip_suffix("-poe2").unwrap_or(realm) {
        "tencent" => ("https://poe.game.qq.com/", "zh-rCN", true),
        "garena" => ("https://pathofexile.tw/", "zh-rTW", false),
        _ => return None,
    };
    let poe2 = realm.ends_with("-poe2");
    Some(Site { host, api: if poe2 { "trade2" } else { "trade" }, login, language, game: if poe2 { "poe2" } else { "poe1" } })
}

/// The trade site of any realm, for a search of its live listings (the price check's): `site`'s, else the official
/// site (`pc`, `poe2`) or Kakao's (`kakao`, `kakao-poe2`), which serves the official realm too.
pub fn trade_site(realm: &str) -> Option<Site> {
    if let Some(s) = site(realm) {
        return Some(s);
    }
    let poe2 = realm == "poe2" || realm.ends_with("-poe2");
    let (host, language) = match realm.strip_suffix("-poe2").unwrap_or(realm) {
        "pc" | "poe2" => ("https://www.pathofexile.com/", ""),
        "kakao" => ("https://poe.kakaogames.com/", "ko-KR"),
        _ => return None,
    };
    Some(Site { host, api: if poe2 { "trade2" } else { "trade" }, login: false, language, game: if poe2 { "poe2" } else { "poe1" } })
}

impl Site {
    /// Whether it is Tencent's site.
    fn tencent(&self) -> bool {
        self.host.contains("qq.com")
    }

    /// The listing status a search of this site takes for `wanted`: Tencent's list only instant buyout ("securable"),
    /// and a status a site does not list finds nothing.
    fn status(&self, wanted: &str) -> String {
        if self.tencent() { crate::trade_stats::tencent_status(self.game, wanted) } else { wanted.to_string() }
    }

    fn url(&self, call: &str, league: &str) -> String {
        format!("{}api/{}/{call}/{}", self.host, self.api, encode(league))
    }
}

/// Percent-encodes `s` for a URL's path or query.
fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// The search of an item named `name` (a unique's) of base `base` (its `type`, a gem's or a base's name; a transfigured
/// gem's with its discriminator `disc`), cheapest first, with the variant's filters: a gem's level and quality at
/// least, corrupted or not, a Path of Exile item's links at least.
pub fn search_body(name: Option<&str>, base: &str, disc: Option<&str>, variant: &Variant, status: &str, poe2: bool) -> Value {
    let ty = match disc {
        Some(d) => json!({ "option": base, "discriminator": d }),
        None => base.into(),
    };
    let mut query = json!({ "status": { "option": status }, "type": ty, "stats": [{ "type": "and", "filters": [] }] });
    if let Some(n) = name {
        query["name"] = n.into();
    }
    let mut misc = serde_json::Map::new();
    if let Some(l) = variant.level {
        misc.insert("gem_level".into(), json!({ "min": l }));
    }
    if let Some(q) = variant.quality {
        misc.insert("quality".into(), json!({ "min": q }));
    }
    if let Some(c) = variant.corrupted {
        misc.insert("corrupted".into(), json!({ "option": c.to_string() }));
    }
    if !misc.is_empty() {
        query["filters"]["misc_filters"] = json!({ "filters": misc });
    }
    if let Some(links) = variant.links.filter(|_| !poe2) {
        query["filters"]["socket_filters"] = json!({ "filters": { "links": { "min": links } } });
    }
    json!({ "query": query, "sort": { "price": "asc" } })
}

/// The bulk exchange's offers of `want` for `have`, cheapest first.
pub fn exchange_body(have: &str, want: &str, status: &str) -> Value {
    json!({ "query": { "status": { "option": status }, "have": [have], "want": [want] }, "sort": { "have": "asc" }, "engine": "new" })
}

// ---- rate limits

/// One window of a rule: at most `max` calls in `period` seconds, else `penalty` seconds refused.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rule {
    pub max: u32,
    pub period: u32,
    pub penalty: u32,
}

/// One window's state: `hits` in its last `period` seconds, and the seconds still `restricted` (0 when not).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct State {
    pub hits: u32,
    pub period: u32,
    pub restricted: u32,
}

fn triples(s: &str) -> Vec<[u32; 3]> {
    s.split(',')
        .filter_map(|t| {
            let n: Vec<u32> = t.trim().split(':').map(|x| x.trim().parse().ok()).collect::<Option<_>>()?;
            (n.len() == 3).then(|| [n[0], n[1], n[2]])
        })
        .collect()
}

pub fn parse_rules(s: &str) -> Vec<Rule> {
    triples(s).into_iter().map(|[max, period, penalty]| Rule { max, period, penalty }).collect()
}

pub fn parse_states(s: &str) -> Vec<State> {
    triples(s).into_iter().map(|[hits, period, restricted]| State { hits, period, restricted }).collect()
}

/// A site's limits as one answer says them: every rule it names (`X-Rate-Limit-Rules: Ip,Account`), each window
/// with its state.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Limits {
    pub windows: Vec<(Rule, Option<State>)>,
    /// `Retry-After`, on a 429.
    pub retry_after: Option<u32>,
}

pub fn limits_of(header: impl Fn(&str) -> Option<String>) -> Limits {
    let mut windows = Vec::new();
    for rule in header("X-Rate-Limit-Rules").unwrap_or_default().split(',').map(str::trim).filter(|r| !r.is_empty()) {
        let rules = parse_rules(&header(&format!("X-Rate-Limit-{rule}")).unwrap_or_default());
        let states = parse_states(&header(&format!("X-Rate-Limit-{rule}-State")).unwrap_or_default());
        for r in rules {
            windows.push((r, states.iter().find(|s| s.period == r.period).copied()));
        }
    }
    Limits { windows, retry_after: header("Retry-After").and_then(|s| s.trim().parse().ok()) }
}

/// Before a site has said its limits: four calls in ten seconds, under every limit its trade API has had.
const DEFAULT_RULES: [Rule; 1] = [Rule { max: 4, period: 10, penalty: 60 }];

/// The seconds to wait before the next call, `since` seconds after the answer that said `limits`, the calls made
/// (by this queue) `sent` seconds ago, newest first. Each window keeps one call short of its limit.
pub fn wait_secs(limits: &Limits, since: f64, sent: &[f64]) -> f64 {
    let mut wait: f64 = 0.0;
    if let Some(r) = limits.retry_after {
        wait = wait.max(r as f64 - since);
    }
    let defaults: Vec<(Rule, Option<State>)> = DEFAULT_RULES.iter().map(|r| (*r, None)).collect();
    let windows = if limits.windows.is_empty() { &defaults } else { &limits.windows };
    for (rule, state) in windows {
        let room = rule.max.saturating_sub(1).max(1) as usize;
        let period = rule.period as f64;
        if let Some(s) = state {
            if s.restricted > 0 {
                wait = wait.max(s.restricted as f64 - since);
            } else if s.hits as usize >= room {
                wait = wait.max(period - since);
            }
        }
        let recent: Vec<f64> = sent.iter().copied().filter(|ago| *ago < period).collect();
        if recent.len() >= room {
            wait = wait.max(period - recent[room - 1]);
        }
    }
    wait.max(0.0)
}

#[derive(Default)]
struct Queue {
    limits: Limits,
    answered: Option<Instant>,
    sent: Vec<Instant>,
}

/// One queue per site and kind of call; a call holds its queue's lock from its wait to its answer.
static QUEUES: LazyLock<Mutex<HashMap<String, std::sync::Arc<Mutex<Queue>>>>> = LazyLock::new(Default::default);

/// A call waits at most this long for its turn; longer, it is not made.
const MAX_WAIT: f64 = 60.0;

fn queue(key: &str) -> std::sync::Arc<Mutex<Queue>> {
    QUEUES.lock().unwrap().entry(key.to_string()).or_default().clone()
}

/// What a call failed with, as the TS side words it: `needs-login`, `unknown-name`, `rate-limited:<seconds>`,
/// `network: …`.
type Failure = String;

fn session() -> Option<String> {
    crate::account::accounts().into_iter().find(|a| a.realm == "tencent").map(|a| a.sessid.trim().to_string()).filter(|s| !s.is_empty())
}

/// Whether a `POESESSID` is kept for `realm`'s site, when it needs one (always true for one that does not).
pub fn has_session(realm: &str) -> bool {
    site(realm).is_some_and(|s| !s.login || session().is_some())
}

/// One call to `site`: `body` posted, or a GET; its JSON. Queued and paced by the site's limits.
fn call(site: &Site, kind: &str, url: &str, body: Option<&Value>) -> Result<Value, Failure> {
    let sessid = if site.login { Some(session().ok_or("needs-login")?) } else { None };
    call_as(site, kind, url, body, sessid)
}

/// As `call`, with the account's `sessid` (none: as anyone).
fn call_as(site: &Site, kind: &str, url: &str, body: Option<&Value>, sessid: Option<String>) -> Result<Value, Failure> {
    let q = queue(&format!("{}{}:{kind}", site.host, site.api));
    let mut q = q.lock().unwrap();
    let now = Instant::now();
    q.sent.retain(|t| now.duration_since(*t) < Duration::from_secs(3600));
    let since = q.answered.map_or(f64::MAX, |t| now.duration_since(t).as_secs_f64());
    let sent: Vec<f64> = q.sent.iter().rev().map(|t| now.duration_since(*t).as_secs_f64()).collect();
    let wait = wait_secs(&q.limits, if q.answered.is_some() { since } else { 0.0 }, &sent);
    if wait > MAX_WAIT {
        return Err(format!("rate-limited:{}", wait.ceil() as u64));
    }
    if wait > 0.0 {
        log::info!("prices: waiting {wait:.1} s for {}", site.host);
        std::thread::sleep(Duration::from_secs_f64(wait));
    }
    let request = || {
        let req = if body.is_some() { crate::proxy::post(url) } else { crate::proxy::get(url) };
        let req = crate::browser::dress(req.timeout(Duration::from_secs(30)), &format!("{}{}", site.host, site.api));
        match &sessid {
            Some(s) => req.set("Cookie", &format!("POESESSID={s}")),
            None => req,
        }
    };
    log::info!("prices: {} {}", if body.is_some() { "POST" } else { "GET" }, url.split('?').next().unwrap_or(""));
    q.sent.push(Instant::now());
    let answer = crate::browser::patient(|| match body {
        Some(b) => request().set("Content-Type", "application/json").send_string(&b.to_string()),
        None => request().call(),
    });
    let response = match answer {
        Ok(r) => r,
        Err(ureq::Error::Status(code, r)) => {
            q.limits = limits_of(|h| r.header(h).map(str::to_string));
            q.answered = Some(Instant::now());
            return Err(match code {
                401 | 403 if site.login => "needs-login".into(),
                401 if sessid.is_some() => "needs-login".into(),
                429 => format!("rate-limited:{}", q.limits.retry_after.unwrap_or(60)),
                // the site's error, in its JSON ("Unknown item name" is code 2)
                _ => match r.into_string().ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
                    Some(v) if v["error"]["code"] == 2 => "unknown-name".into(),
                    Some(v) => format!("network: HTTP {code} {}", v["error"]["message"].as_str().unwrap_or("")),
                    None => format!("network: HTTP {code}"),
                },
            });
        }
        Err(e) => return Err(crate::browser::failure(&e)),
    };
    q.limits = limits_of(|h| response.header(h).map(str::to_string));
    q.answered = Some(Instant::now());
    let text = response.into_string().map_err(|e| format!("network: {e}"))?;
    // a login page in place of JSON: the POESESSID expired
    if text.trim_start().starts_with('<') {
        return Err(if site.login { "needs-login".into() } else { "network: not JSON".into() });
    }
    serde_json::from_str(&text).map_err(|e| format!("network: {e}"))
}

// ---- names

/// The site's items (`/api/<trade>/data/items`): uniques' `[name, type]`, and every base and gem name. Asked once a
/// run for each site.
#[derive(Default)]
struct Items {
    uniques: HashMap<String, String>,
    types: std::collections::HashSet<String>,
    /// A transfigured gem (Tencent's `{"type":"电弧","text":"震荡之电弧","disc":"alt_y"}`) by its `text`: its type and
    /// discriminator, which its search names.
    alternates: HashMap<String, (String, String)>,
}

/// The items of a site's `data/items` answer.
fn items_of(list: &Value) -> Items {
    let mut items = Items::default();
    for group in list["result"].as_array().into_iter().flatten() {
        for e in group["entries"].as_array().into_iter().flatten() {
            let Some(ty) = e["type"].as_str() else { continue };
            match (e["name"].as_str(), e["disc"].as_str(), e["text"].as_str()) {
                (Some(n), _, _) if e["flags"]["unique"] == true => {
                    items.uniques.entry(n.to_string()).or_insert_with(|| ty.to_string());
                }
                (None, Some(disc), Some(text)) => {
                    items.alternates.entry(text.to_string()).or_insert_with(|| (ty.to_string(), disc.to_string()));
                }
                _ => {
                    items.types.insert(ty.to_string());
                }
            }
        }
    }
    items
}

static ITEMS: LazyLock<Mutex<HashMap<String, std::sync::Arc<Items>>>> = LazyLock::new(Default::default);

fn items(site: &Site) -> Result<std::sync::Arc<Items>, Failure> {
    let key = format!("{}{}", site.host, site.api);
    if let Some(hit) = ITEMS.lock().unwrap().get(&key) {
        return Ok(hit.clone());
    }
    let list = call(site, "data", &format!("{}api/{}/data/items", site.host, site.api), None)?;
    let items = std::sync::Arc::new(items_of(&list));
    ITEMS.lock().unwrap().insert(key, items.clone());
    Ok(items)
}

static DICTS: LazyLock<Mutex<HashMap<String, std::sync::Arc<crate::translate::Dictionary>>>> = LazyLock::new(Default::default);

fn dictionary(language: &str) -> std::sync::Arc<crate::translate::Dictionary> {
    if let Some(d) = crate::translate::current().filter(|d| d.language == language) {
        return d;
    }
    DICTS.lock().unwrap().entry(language.to_string()).or_insert_with(|| std::sync::Arc::new(crate::translate::Dictionary::load(language))).clone()
}

/// The names `english` (a `kind`: unique, gem, base) may have on `site`, the likeliest first: the caller's, Tencent's
/// own list, then POB's translation in the site's language.
fn candidates(site: &Site, english: &str, kind: &str, given: Option<&str>) -> Vec<String> {
    let mut out: Vec<String> = given.map(str::to_string).into_iter().collect();
    if site.language == "zh-rCN" {
        out.push(crate::names::game_name(site.game, site.language, english, Some(kind), |_| None));
    }
    if let Some(t) = dictionary(site.language).translate(english) {
        out.push(t);
    }
    out.push(english.to_string());
    out.dedup();
    out
}

// ---- calls

#[derive(Debug, Serialize)]
pub struct Listing {
    pub amount: f64,
    pub currency: String,
    /// When it was listed (ISO).
    pub indexed: String,
    /// Its seller's account, so one seller's many listings count once.
    pub seller: String,
    /// The item's level, when it has one.
    #[serde(rename = "itemLevel", skip_serializing_if = "Option::is_none")]
    pub item_level: Option<u32>,
    /// The item's quality, when it has some.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quality: Option<u32>,
    /// The item's mods as the site words them, in the order the game shows them.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mods: Vec<String>,
}

/// A fetched listing's mods, in the order the game shows them, the site's links (`[Critical|Critical Hit]`) as the
/// words they show.
fn mods_of(item: &Value) -> Vec<String> {
    ["enchantMods", "runeMods", "implicitMods", "fracturedMods", "explicitMods", "craftedMods", "desecratedMods"]
        .iter()
        .flat_map(|k| item[*k].as_array().into_iter().flatten())
        .filter_map(Value::as_str)
        .map(shown_words)
        .collect()
}

/// `[Life]` → `Life`, `[Critical|Critical Hit]` → `Critical Hit`.
fn shown_words(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('[') {
        let Some(close) = rest[open..].find(']').map(|i| open + i) else { break };
        out.push_str(&rest[..open]);
        let inner = &rest[open + 1..close];
        out.push_str(inner.rsplit('|').next().unwrap_or(inner));
        rest = &rest[close + 1..];
    }
    out.push_str(rest);
    out
}

/// An item's quality as a fetched listing's properties say it (`{ name: "Quality", values: [["+20%", 1]] }`, Tencent's
/// "品质"): the first property worded as a percentage of quality.
fn quality_of(item: &Value) -> Option<u32> {
    item["properties"].as_array()?.iter().find_map(|p| {
        let name = p["name"].as_str()?;
        if !(name.contains("Quality") || name.contains("品质") || name.contains("品質") || name.contains("퀄리티")) {
            return None;
        }
        let v = p["values"][0][0].as_str()?;
        v.trim_start_matches('+').trim_end_matches('%').parse().ok()
    })
}

/// `request`'s cheapest listings on its realm's site, as JSON `{ listings, total, status, siteName }` or
/// `{ error }`.
pub fn price(json: &str) -> String {
    let result = serde_json::from_str::<PriceRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| listings(&r));
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

fn listings(r: &PriceRequest) -> Result<Value, Failure> {
    let site = site(&r.realm).ok_or("unsupported")?;
    if site.login && session().is_none() {
        return Err("needs-login".into());
    }
    let items = items(&site)?;
    let names = candidates(&site, &r.name, &r.kind, r.site_name.as_deref());
    let (name, base, disc) = if r.kind == "unique" {
        names.iter().find_map(|n| items.uniques.get(n).map(|t| (Some(n.clone()), t.clone(), None))).ok_or("unknown-name")?
    } else {
        names
            .iter()
            .find_map(|n| match items.alternates.get(n) {
                _ if items.types.contains(n) => Some((None, n.clone(), None)),
                Some((t, d)) => Some((None, t.clone(), Some(d.clone()))),
                None => None,
            })
            .ok_or("unknown-name")?
    };
    let poe2 = site.game == "poe2";
    let mut status = site.status("online");
    let mut found = call(&site, "search", &site.url("search", &r.league), Some(&search_body(name.as_deref(), &base, disc.as_deref(), &r.variant, &status, poe2)))?;
    if found["result"].as_array().is_none_or(|a| a.is_empty()) && site.status("any") != status {
        // none online: a thin market's offline sellers still say what it costs
        status = site.status("any");
        found = call(&site, "search", &site.url("search", &r.league), Some(&search_body(name.as_deref(), &base, disc.as_deref(), &r.variant, &status, poe2)))?;
    }
    let ids: Vec<&str> = found["result"].as_array().into_iter().flatten().filter_map(Value::as_str).take(r.limit.unwrap_or(10).min(10)).collect();
    let mut out = Vec::new();
    if !ids.is_empty() {
        let url = format!("{}api/{}/fetch/{}?query={}", site.host, site.api, ids.join(","), encode(found["id"].as_str().unwrap_or("")));
        let fetched = call(&site, "fetch", &url, None)?;
        for hit in fetched["result"].as_array().into_iter().flatten() {
            let l = &hit["listing"];
            let (Some(amount), Some(currency)) = (l["price"]["amount"].as_f64(), l["price"]["currency"].as_str()) else { continue };
            out.push(Listing {
                amount,
                currency: currency.into(),
                indexed: l["indexed"].as_str().unwrap_or("").into(),
                seller: l["account"]["name"].as_str().unwrap_or("").into(),
                item_level: hit["item"]["ilvl"].as_u64().map(|n| n as u32),
                quality: quality_of(&hit["item"]),
                mods: mods_of(&hit["item"]),
            });
        }
    }
    Ok(json!({ "listings": out, "total": found["total"], "status": status, "siteName": name.unwrap_or(base) }))
}

/// One offer of the exchange: `pay` of `have` for `get` of `want`, `stock` of it there.
#[derive(Debug, Serialize, PartialEq)]
pub struct Offer {
    pub pay: f64,
    pub get: f64,
    pub stock: f64,
    pub seller: String,
    pub indexed: String,
}

/// The offers in an exchange's answer (`result`: by id, each `listing.offers[]`, `exchange` what the seller asks and
/// `item` what they give).
pub fn offers_of(answer: &Value, have: &str, want: &str) -> Vec<Offer> {
    let mut out = Vec::new();
    let results: Vec<&Value> = match &answer["result"] {
        Value::Object(m) => m.values().collect(),
        Value::Array(a) => a.iter().collect(),
        _ => vec![],
    };
    for r in results {
        let l = &r["listing"];
        for o in l["offers"].as_array().into_iter().flatten() {
            if o["exchange"]["currency"] != have || o["item"]["currency"] != want {
                continue;
            }
            let (Some(pay), Some(get)) = (o["exchange"]["amount"].as_f64(), o["item"]["amount"].as_f64()) else { continue };
            if pay > 0.0 && get > 0.0 {
                out.push(Offer {
                    pay,
                    get,
                    stock: o["item"]["stock"].as_f64().unwrap_or(get),
                    seller: l["account"]["name"].as_str().unwrap_or("").into(),
                    indexed: l["indexed"].as_str().unwrap_or("").into(),
                });
            }
        }
    }
    out
}

/// The bulk exchange's offers (`request`), as JSON `{ offers, total, status }` or `{ error }`.
pub fn exchange(json: &str) -> String {
    let result = serde_json::from_str::<ExchangeRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = site(&r.realm).ok_or("unsupported")?;
        let mut status = site.status("online");
        let mut answer = call(&site, "exchange", &site.url("exchange", &r.league), Some(&exchange_body(&r.have, &r.want, &status)))?;
        if offers_of(&answer, &r.have, &r.want).is_empty() && site.status("any") != status {
            status = site.status("any");
            answer = call(&site, "exchange", &site.url("exchange", &r.league), Some(&exchange_body(&r.have, &r.want, &status)))?;
        }
        Ok(json!({ "offers": offers_of(&answer, &r.have, &r.want), "total": answer["total"], "status": status }))
    });
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

// ---- the price check's searches

/// What the price check asks (`Pob.tradeSearch`): a search made as the trade site's own page makes it (`{ query,
/// sort }`, the item's names in the realm's words, the site's stat ids) on `realm`'s site in `league`; `limit` of its
/// cheapest listings fetched.
#[derive(Debug, Clone, Deserialize)]
pub struct SearchRequest {
    pub realm: String,
    pub league: String,
    pub search: Value,
    #[serde(default)]
    pub limit: Option<usize>,
}

/// A search as `site` takes it: Tencent's, with its listing status and without the stats it does not list
/// (tencent_query.rs; the copied item's names are Tencent's already).
fn site_search(site: &Site, search: &Value) -> Value {
    if !site.tencent() {
        return search.clone();
    }
    serde_json::from_str(&crate::tencent_query::tencent_query(site.game, &search.to_string(), |_| None)).unwrap_or_else(|_| search.clone())
}

/// Whether a failure is the official site's answer to an app (a Cloudflare check: a page, not JSON), which Kakao's
/// site, serving the same realm, may answer in its place.
fn turned_away(site: &Site, failure: &str) -> bool {
    site.host.contains("pathofexile.com") && (failure == "network: not JSON" || failure.starts_with("network: HTTP 403"))
}

/// The site after `site` for the same realm: Kakao's for the official one.
fn stand_in(site: &Site) -> Option<Site> {
    trade_site(if site.game == "poe2" { "kakao-poe2" } else { "kakao" })
}

/// `search` on `site`: its id, its total, and the listings of its first `limit` results.
fn search_on(site: &Site, league: &str, search: &Value, limit: usize) -> Result<Value, Failure> {
    let body = site_search(site, search);
    let found = call(site, "search", &site.url("search", league), Some(&body))?;
    let id = found["id"].as_str().unwrap_or("").to_string();
    // the site fetches ten at a time
    let ids: Vec<&str> = found["result"].as_array().into_iter().flatten().filter_map(Value::as_str).take(limit.clamp(1, 20)).collect();
    let mut listings = Vec::new();
    for chunk in ids.chunks(10) {
        let url = format!("{}api/{}/fetch/{}?query={}", site.host, site.api, chunk.join(","), encode(&id));
        let fetched = call(site, "fetch", &url, None)?;
        for hit in fetched["result"].as_array().into_iter().flatten() {
            let l = &hit["listing"];
            let (Some(amount), Some(currency)) = (l["price"]["amount"].as_f64(), l["price"]["currency"].as_str()) else { continue };
            listings.push(Listing {
                amount,
                currency: currency.into(),
                indexed: l["indexed"].as_str().unwrap_or("").into(),
                seller: l["account"]["name"].as_str().unwrap_or("").into(),
                item_level: hit["item"]["ilvl"].as_u64().map(|n| n as u32),
                quality: quality_of(&hit["item"]),
                mods: mods_of(&hit["item"]),
            });
        }
    }
    let url = format!("{}{}/search/{}/{}", site.host, site.api, encode(league), encode(&id));
    Ok(json!({ "id": id, "total": found["total"], "listings": listings, "url": url, "host": site.host }))
}

/// The price check's search (`request` as `SearchRequest`) on its realm's site, the official site's turned to
/// Kakao's when it turns an app away: JSON `{ id, total, listings: [{ amount, currency, indexed, seller }], url, host
/// }` (`url`: the search on the site, for the player's browser), or `{ error }`.
pub fn search(json: &str) -> String {
    let result = serde_json::from_str::<SearchRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = trade_site(&r.realm).ok_or("unsupported")?;
        let limit = r.limit.unwrap_or(10);
        match search_on(&site, &r.league, &r.search, limit) {
            Err(e) if turned_away(&site, &e) => match stand_in(&site) {
                Some(other) => search_on(&other, &r.league, &r.search, limit),
                None => Err(e),
            },
            other => other,
        }
    });
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

/// What the price check asks of a bulk exchange (`Pob.tradeBulk`): `want` (a trade id: "divine") bought with each of
/// `have` on `realm`'s site.
#[derive(Debug, Clone, Deserialize)]
pub struct BulkRequest {
    pub realm: String,
    pub league: String,
    pub have: Vec<String>,
    pub want: String,
    #[serde(default)]
    pub status: Option<String>,
}

fn bulk_on(site: &Site, r: &BulkRequest) -> Result<Value, Failure> {
    let status = site.status(r.status.as_deref().unwrap_or("online"));
    let body = json!({ "query": { "status": { "option": status }, "have": r.have, "want": [r.want] }, "sort": { "have": "asc" }, "engine": "new" });
    let answer = call(site, "exchange", &site.url("exchange", &r.league), Some(&body))?;
    let mut offers = Vec::new();
    for have in &r.have {
        offers.extend(offers_of(&answer, have, &r.want).into_iter().map(|o| (have.clone(), o)));
    }
    let offers: Vec<Value> = offers.into_iter().map(|(have, o)| json!({ "have": have, "pay": o.pay, "get": o.get, "stock": o.stock, "seller": o.seller, "indexed": o.indexed })).collect();
    let id = answer["id"].as_str().unwrap_or("");
    let url = format!("{}{}/exchange/{}/{}", site.host, site.api, encode(&r.league), encode(id));
    Ok(json!({ "total": answer["total"], "offers": offers, "url": url, "host": site.host }))
}

/// The price check's bulk exchange (`request` as `BulkRequest`), the official site's turned to Kakao's when it turns
/// an app away: JSON `{ total, offers: [{ have, pay, get, stock, seller, indexed }], url, host }` (`pay` of `have`
/// for `get` of `want`), or `{ error }`.
pub fn bulk(json: &str) -> String {
    let result = serde_json::from_str::<BulkRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = trade_site(&r.realm).ok_or("unsupported")?;
        match bulk_on(&site, &r) {
            Err(e) if turned_away(&site, &e) => match stand_in(&site) {
                Some(other) => bulk_on(&other, &r),
                None => Err(e),
            },
            other => other,
        }
    });
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

static STATICS: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Default::default);

/// The items `site`'s bulk exchange trades (`/api/<trade>/data/static`): `[{ id, text }]`, each group's entries.
fn statics_on(site: &Site) -> Result<String, Failure> {
    let answer = call(site, "data", &format!("{}api/{}/data/static", site.host, site.api), None)?;
    let mut out = Vec::new();
    for group in answer["result"].as_array().into_iter().flatten() {
        for e in group["entries"].as_array().into_iter().flatten() {
            if let (Some(id), Some(text)) = (e["id"].as_str(), e["text"].as_str()) {
                out.push(json!({ "id": id, "text": text }));
            }
        }
    }
    Ok(Value::Array(out).to_string())
}

/// The items the bulk exchange of `realm`'s site trades, as JSON `[{ id, text }]` (its words), or `{ error }`; asked
/// once a run for each site.
pub fn statics(realm: &str) -> String {
    let Some(site) = trade_site(realm) else { return json!({ "error": "unsupported" }).to_string() };
    let key = format!("{}{}", site.host, site.api);
    if let Some(hit) = STATICS.lock().unwrap().get(&key) {
        return hit.clone();
    }
    let result = match statics_on(&site) {
        Err(e) if turned_away(&site, &e) => stand_in(&site).ok_or(e).and_then(|s| statics_on(&s)),
        other => other,
    };
    match result {
        Ok(list) => {
            STATICS.lock().unwrap().insert(key, list.clone());
            list
        }
        Err(e) => json!({ "error": e }).to_string(),
    }
}

// ---- what an account sold, and its stash

/// The account whose `POESESSID` `site` knows it by: Tencent's, or the official site's (one of either game, its site
/// being one). None for the sites POBT keeps no account of (Garena's, Kakao's).
fn account_of(site: &Site) -> Option<crate::account::Account> {
    let official = site.host.contains("pathofexile.com");
    if !official && !site.tencent() {
        return None;
    }
    crate::account::accounts().into_iter().find(|a| !a.sessid.trim().is_empty() && a.host() == site.host)
}

/// A call only the account's own `POESESSID` answers.
fn call_signed(site: &Site, kind: &str, url: &str) -> Result<Value, Failure> {
    if !(site.host.contains("pathofexile.com") || site.tencent()) {
        return Err("unsupported".into());
    }
    let account = account_of(site).ok_or("needs-login")?;
    call_as(site, kind, url, None, Some(account.sessid.trim().to_string()))
}

/// An item's name as its site writes it: a unique's name and its base, else its type.
fn item_name(item: &Value) -> String {
    let name = item["name"].as_str().unwrap_or("").trim();
    let base = item["typeLine"].as_str().or(item["baseType"].as_str()).unwrap_or("").trim();
    [name, base].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join(" ")
}

/// The sales of a trade history's answer (`{ result: [{ time, item_id, item, price: { amount, currency } }] }`, or the
/// list alone): `[{ id, time, name, count, icon, rarity, amount, currency }]`. One without a time, an id or a price is
/// left out; an answer that is no list is not a history.
pub fn sales_of(answer: &Value) -> Option<Vec<Value>> {
    let list = answer["result"].as_array().or(answer.as_array())?;
    let sales = list.iter().filter_map(|s| {
        let item = &s["item"];
        let id = s["item_id"].as_str().or(item["id"].as_str())?;
        Some(json!({
            "id": id,
            "time": s["time"].as_str()?,
            "name": item_name(item),
            "count": item["stackSize"].as_f64().unwrap_or(1.0),
            "icon": item["icon"].as_str().unwrap_or(""),
            "rarity": item["rarity"].as_str().unwrap_or(""),
            "amount": s["price"]["amount"].as_f64()?,
            "currency": s["price"]["currency"].as_str()?,
        }))
    });
    Some(sales.collect())
}

#[derive(Debug, Clone, Deserialize)]
struct LeagueRequest {
    realm: String,
    league: String,
}

/// What an account sold lately through its public tabs and its merchant, as `realm`'s site lists it to the account
/// itself (`/api/<trade>/history/<league>`): JSON `{ sales }` (`sales_of`), or `{ error }`.
pub fn history(json: &str) -> String {
    let result = serde_json::from_str::<LeagueRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = trade_site(&r.realm).ok_or("unsupported")?;
        let answer = call_signed(&site, "history", &site.url("history", &r.league))?;
        sales_of(&answer).ok_or_else(|| "network: not a trade history".to_string())
    });
    match result {
        Ok(sales) => json!({ "sales": sales }).to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

/// The name `realm`'s trade site knows the account kept by, as it lists its items: JSON `{ name }`, or `{ error }`.
pub fn profile(realm: &str) -> String {
    let name = trade_site(realm).ok_or("unsupported".to_string()).and_then(|site| {
        let answer = call_signed(&site, "profile", &format!("{}api/profile", site.host))?;
        answer["name"].as_str().filter(|n| !n.is_empty()).map(str::to_string).ok_or_else(|| "network: no name".to_string())
    });
    match name {
        Ok(name) => json!({ "name": name }).to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

/// The game's own path of an item's picture (`Art/2DItems/Currency/CurrencyRerollRare`), from the site's url of it:
/// what tells an item whose name is in a language not known. Empty: not such a url.
fn art_of(icon: &str) -> String {
    let path = icon.split("/gen/image/").nth(1).and_then(|rest| {
        let coded = rest.split('/').next()?.trim_end_matches('=').replace('+', "-");
        let json = URL_SAFE_NO_PAD.decode(coded).ok()?;
        let parts: Value = serde_json::from_slice(&json).ok()?;
        parts.as_array()?.iter().find_map(|p| p["f"].as_str()).map(|f| format!("Art/{f}"))
    });
    path.or_else(|| {
        let at = icon.find("/image/Art/")? + "/image/".len();
        Some(icon[at..].split('?').next()?.trim_end_matches(".png").to_string())
    })
    .unwrap_or_default()
}

/// The items of a stash tab's answer (`{ tabs: [{ i, id, n, type }], items }`): `{ tabs: [{ index, id, name, type }],
/// items: [{ name, art, count }] }`.
pub fn stash_of(answer: &Value) -> Option<Value> {
    let items = answer["items"].as_array()?;
    let tabs: Vec<Value> = answer["tabs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|t| Some(json!({ "index": t["i"].as_u64()?, "id": t["id"].as_str().unwrap_or(""), "name": t["n"].as_str().unwrap_or(""), "type": t["type"].as_str().unwrap_or("") })))
        .collect();
    let items: Vec<Value> = items.iter().map(|i| json!({ "name": item_name(i), "art": art_of(i["icon"].as_str().unwrap_or("")), "count": i["stackSize"].as_f64().unwrap_or(1.0) })).collect();
    Some(json!({ "tabs": tabs, "items": items }))
}

#[derive(Debug, Clone, Deserialize)]
struct StashRequest {
    realm: String,
    league: String,
    index: u32,
}

/// A tab of a Path of Exile account's stash (`character-window/get-stash-items`; Path of Exile 2 has none), by its
/// index, with the list of its tabs: JSON as `stash_of`, or `{ error }`.
pub fn stash(json: &str) -> String {
    let result = serde_json::from_str::<StashRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = trade_site(&r.realm).filter(|s| s.game == "poe1").ok_or("unsupported")?;
        let account = account_of(&site).ok_or("needs-login")?;
        let mut url = format!("{}character-window/get-stash-items?league={}&tabs=1&tabIndex={}", site.host, encode(&r.league), r.index);
        // Tencent's site knows the account by its POESESSID
        if !site.tencent() {
            url += &format!("&realm=pc&accountName={}", encode(&account.name));
        }
        let answer = call_signed(&site, "stash", &url)?;
        stash_of(&answer).ok_or_else(|| "network: not a stash tab".to_string())
    });
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

/// The search of what `account` has in its public tabs, of one of the site's item categories, priced or not.
pub fn listed_body(account: &str, category: &str, status: &str, dearest: bool) -> Value {
    json!({ "query": {
        "status": { "option": status },
        "stats": [{ "type": "and", "filters": [] }],
        "filters": {
            "type_filters": { "filters": { "category": { "option": category } } },
            "trade_filters": { "filters": { "account": { "input": account }, "sale_type": { "option": "any" } } },
        },
    }, "sort": { "price": if dearest { "desc" } else { "asc" } } })
}

#[derive(Debug, Clone, Deserialize)]
struct ListedRequest {
    realm: String,
    league: String,
    account: String,
    category: String,
}

/// What `account`'s public tabs hold of an item category (`currency.rune`), as `realm`'s trade site lists it to
/// anyone: JSON `{ items: [{ id, name, count, tab }], total }`, or `{ error }`. A search gives a hundred at most: of
/// more, the hundred cheapest and the hundred dearest, `total` saying how many there are.
pub fn listed(json: &str) -> String {
    let result = serde_json::from_str::<ListedRequest>(json).map_err(|e| format!("network: {e}")).and_then(|r| {
        let site = trade_site(&r.realm).ok_or("unsupported")?;
        match listed_on(&site, &r) {
            Err(e) if turned_away(&site, &e) => stand_in(&site).ok_or(e).and_then(|s| listed_on(&s, &r)),
            other => other,
        }
    });
    match result {
        Ok(v) => v.to_string(),
        Err(e) => json!({ "error": e }).to_string(),
    }
}

/// As `call`, waiting out a window the site has no room in (a stash is many calls), rather than giving up at once.
fn call_patient(site: &Site, kind: &str, url: &str, body: Option<&Value>) -> Result<Value, Failure> {
    let mut waited = 0;
    loop {
        match call(site, kind, url, body) {
            Err(e) => match e.strip_prefix("rate-limited:").and_then(|s| s.parse::<u64>().ok()) {
                Some(secs) if waited + secs <= 600 => {
                    waited += secs.max(1);
                    std::thread::sleep(Duration::from_secs(secs.max(1)));
                }
                _ => return Err(e),
            },
            ok => return ok,
        }
    }
}

fn listed_on(site: &Site, r: &ListedRequest) -> Result<Value, Failure> {
    let status = site.status("any");
    let mut seen = std::collections::HashSet::new();
    let mut items = Vec::new();
    let mut total = 0;
    for dearest in [false, true] {
        let found = call_patient(site, "search", &site.url("search", &r.league), Some(&listed_body(&r.account, &r.category, &status, dearest)))?;
        total = found["total"].as_u64().unwrap_or(0);
        let id = found["id"].as_str().unwrap_or("").to_string();
        let new: Vec<String> = found["result"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string).filter(|i| seen.insert(i.clone())).collect();
        for chunk in new.chunks(10) {
            let url = format!("{}api/{}/fetch/{}?query={}", site.host, site.api, chunk.join(","), encode(&id));
            let fetched = call_patient(site, "fetch", &url, None)?;
            items.extend(fetched["result"].as_array().into_iter().flatten().filter_map(listed_item));
        }
        if seen.len() as u64 >= total {
            break;
        }
    }
    Ok(json!({ "items": items, "total": total }))
}

/// An item of a fetched listing, with the public tab it is in.
fn listed_item(hit: &Value) -> Option<Value> {
    let item = &hit["item"];
    let name = item_name(item);
    (!name.is_empty()).then(|| {
        json!({ "id": hit["id"], "name": name, "count": item["stackSize"].as_f64().unwrap_or(1.0), "tab": hit["listing"]["stash"]["name"].as_str().unwrap_or("") })
    })
}

// ---- rates, for the bridge

/// A realm's currency rates as src/prices gives them (`Pob.setPriceRates`): for one league, chaos per divine and
/// chaos per unit of each currency by its trade id, where they came from and when (unix ms).
#[derive(Debug, Clone, Deserialize)]
pub struct Rates {
    pub league: String,
    pub divine: f64,
    pub chaos: HashMap<String, f64>,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub at: u64,
}

static RATES: LazyLock<Mutex<HashMap<String, Rates>>> = LazyLock::new(Default::default);

/// Keeps `realm`'s rates (JSON as `Rates`; "" or anything else drops them); whether they are in use.
pub fn set_rates(realm: &str, json: &str) -> bool {
    let rates = serde_json::from_str::<Rates>(json).ok().filter(|r| r.divine > 0.0);
    let mut all = RATES.lock().unwrap();
    match rates {
        Some(r) => {
            all.insert(realm.to_string(), r);
            true
        }
        None => {
            all.remove(realm);
            false
        }
    }
}

/// The realm whose market `realm`'s is: Kakao's site is the official realm's.
fn market_of(realm: &str) -> &str {
    match realm {
        "kakao" => "pc",
        "kakao-poe2" => "poe2",
        r => r,
    }
}

fn rates_of(realm: &str) -> Option<Rates> {
    let all = RATES.lock().unwrap();
    all.get(realm).or_else(|| all.get(market_of(realm))).cloned()
}

/// A listing's price, `amount` of `currency`, in chaos and in divines at the rates of `realm`'s own market; None when
/// there are none for it, `league` (the item's, when it has one) is not theirs, or the currency has no rate.
pub fn convert(realm: &str, league: Option<&str>, currency: &str, amount: f64) -> Option<(f64, f64)> {
    let rates = rates_of(realm)?;
    if league.is_some_and(|l| l != rates.league) || !(amount > 0.0) {
        return None;
    }
    let rate = match currency {
        "chaos" => 1.0,
        "divine" => rates.divine,
        c => rates.chaos.get(c).copied().filter(|r| *r > 0.0)?,
    };
    let chaos = amount * rate;
    Some((chaos, chaos / rates.divine))
}

/// Where `realm`'s rates came from and when (unix ms): Kakao's are the official realm's, as `convert` takes them.
pub fn rates_source(realm: &str) -> Option<(String, u64)> {
    rates_of(realm).map(|r| (r.source, r.at))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_listing_s_mods_as_the_game_shows_them() {
        let item = serde_json::json!({ "explicitMods": ["+[20|20]% to [Critical|Critical Hit] Chance", "+5 to [Life]"], "implicitMods": ["a [b"] });
        assert_eq!(super::mods_of(&item), ["a [b", "+20% to Critical Hit Chance", "+5 to Life"]);
        assert!(super::mods_of(&serde_json::json!({})).is_empty());
    }

    #[test]
    fn sites_of_realms() {
        let t = site("tencent").unwrap();
        assert_eq!((t.host, t.api, t.login, t.game), ("https://poe.game.qq.com/", "trade", true, "poe1"));
        let t2 = site("tencent-poe2").unwrap();
        assert_eq!((t2.api, t2.game), ("trade2", "poe2"));
        assert!(!site("garena").unwrap().login);
        // poe.ninja's realms
        for r in ["pc", "kakao", "poe2", "kakao-poe2", "xbox"] {
            assert!(site(r).is_none(), "{r}");
        }
        assert_eq!(t.url("search", "S31赛季"), "https://poe.game.qq.com/api/trade/search/S31%E8%B5%9B%E5%AD%A3");
    }

    #[test]
    fn trade_sites_of_every_realm() {
        let pc = trade_site("pc").unwrap();
        assert_eq!((pc.host, pc.api, pc.login), ("https://www.pathofexile.com/", "trade", false));
        assert_eq!(trade_site("poe2").unwrap().api, "trade2");
        assert_eq!(trade_site("kakao-poe2").unwrap().host, "https://poe.kakaogames.com/");
        assert_eq!(trade_site("tencent"), site("tencent"));
        assert!(trade_site("xbox").is_none());
        // the official site turns an app away with a page: Kakao's serves the realm
        assert!(turned_away(&pc, "network: HTTP 403 "));
        assert!(!turned_away(&site("garena").unwrap(), "network: not JSON"));
        assert_eq!(stand_in(&pc).unwrap().host, "https://poe.kakaogames.com/");
    }

    #[test]
    fn reads_a_sites_items() {
        // as poe.game.qq.com's data/items lists them
        let list = json!({ "result": [{ "id": "gem", "entries": [
            { "type": "电弧" },
            { "type": "电弧", "text": "震荡之电弧", "disc": "alt_y" } ] },
            { "id": "accessory", "entries": [
            { "type": "红玉戒指", "text": "阿克莱的草原 红玉戒指", "name": "阿克莱的草原", "flags": { "unique": true } } ] }] });
        let items = items_of(&list);
        assert!(items.types.contains("电弧"));
        assert_eq!(items.alternates.get("震荡之电弧"), Some(&("电弧".to_string(), "alt_y".to_string())));
        assert_eq!(items.uniques.get("阿克莱的草原").map(String::as_str), Some("红玉戒指"));
        let body = search_body(None, "电弧", Some("alt_y"), &Variant::default(), "online", false);
        assert_eq!(body["query"]["type"], json!({ "option": "电弧", "discriminator": "alt_y" }));
    }

    #[test]
    fn builds_searches() {
        let unique = search_body(Some("猎首"), "皮革腰带", None, &Variant::default(), "online", false);
        assert_eq!(
            unique,
            json!({ "query": { "status": { "option": "online" }, "name": "猎首", "type": "皮革腰带",
                "stats": [{ "type": "and", "filters": [] }] }, "sort": { "price": "asc" } })
        );
        let v = Variant { level: Some(21), quality: Some(20), corrupted: Some(true), links: None };
        let gem = search_body(None, "启蒙(辅)", None, &v, "any", false);
        assert!(gem["query"].get("name").is_none());
        assert_eq!(gem["query"]["status"]["option"], "any");
        assert_eq!(
            gem["query"]["filters"]["misc_filters"]["filters"],
            json!({ "gem_level": { "min": 21 }, "quality": { "min": 20 }, "corrupted": { "option": "true" } })
        );
        let linked = Variant { links: Some(6), ..Variant::default() };
        assert_eq!(search_body(Some("a"), "b", None, &linked, "online", false)["query"]["filters"]["socket_filters"]["filters"]["links"]["min"], 6);
        // Path of Exile 2 has no links
        assert!(search_body(Some("a"), "b", None, &linked, "online", true)["query"].get("filters").is_none());
        assert_eq!(
            exchange_body("chaos", "divine", "online"),
            json!({ "query": { "status": { "option": "online" }, "have": ["chaos"], "want": ["divine"] }, "sort": { "have": "asc" }, "engine": "new" })
        );
    }

    #[test]
    fn parses_rate_limits() {
        // as pathofexile.tw answered a search on 2026-12-02
        let headers: HashMap<&str, &str> = [
            ("X-Rate-Limit-Rules", "Ip"),
            ("X-Rate-Limit-Ip", "5:10:60,15:60:300,30:300:1800,600:21600:3600"),
            ("X-Rate-Limit-Ip-State", "1:10:0,1:60:0,1:300:0,1:21600:0"),
        ]
        .into();
        let limits = limits_of(|h| headers.get(h).map(|s| s.to_string()));
        assert_eq!(limits.windows.len(), 4);
        assert_eq!(limits.windows[0], (Rule { max: 5, period: 10, penalty: 60 }, Some(State { hits: 1, period: 10, restricted: 0 })));
        assert_eq!(limits.retry_after, None);
        assert_eq!(wait_secs(&limits, 0.0, &[0.0]), 0.0);
        // two rules: both read
        let two: HashMap<&str, &str> = [
            ("X-Rate-Limit-Rules", "Ip,Account"),
            ("X-Rate-Limit-Ip", "8:10:60"),
            ("X-Rate-Limit-Ip-State", "2:10:0"),
            ("X-Rate-Limit-Account", "3:5:60"),
            ("X-Rate-Limit-Account-State", "3:5:0"),
            ("Retry-After", "7"),
        ]
        .into();
        let limits = limits_of(|h| two.get(h).map(|s| s.to_string()));
        assert_eq!(limits.windows.len(), 2);
        assert_eq!(limits.retry_after, Some(7));
        assert_eq!(parse_rules("garbage, 1:2"), vec![]);
    }

    #[test]
    fn waits_for_room() {
        let window = |max, period, hits, restricted| Limits {
            windows: vec![(Rule { max, period, penalty: 60 }, Some(State { hits, period, restricted }))],
            retry_after: None,
        };
        // room left: no wait
        assert_eq!(wait_secs(&window(5, 10, 1, 0), 0.0, &[0.0]), 0.0);
        // one short of the limit: the window must pass
        assert_eq!(wait_secs(&window(5, 10, 4, 0), 3.0, &[]), 7.0);
        // restricted: its seconds
        assert_eq!(wait_secs(&window(5, 10, 0, 120), 20.0, &[]), 100.0);
        // the calls made here count too: 4 in the window of 5, the 4th newest sent 6 s ago
        assert_eq!(wait_secs(&window(5, 10, 0, 0), 0.0, &[1.0, 2.0, 3.0, 6.0]), 4.0);
        // a 429's Retry-After
        let mut l = window(5, 10, 0, 0);
        l.retry_after = Some(30);
        assert_eq!(wait_secs(&l, 10.0, &[]), 20.0);
        // nothing said yet: four in ten seconds, one kept back
        assert_eq!(wait_secs(&Limits::default(), 0.0, &[0.5, 1.0, 2.0]), 8.0);
        assert_eq!(wait_secs(&Limits::default(), 0.0, &[0.5, 1.0]), 0.0);
    }

    #[test]
    fn reads_a_trade_history() {
        let sale = json!({ "time": "2026-12-01T10:00:00Z", "item_id": "a1", "item": { "name": "", "typeLine": "Omen of Light", "stackSize": 3,
            "icon": "https://web.poecdn.com/gen/image/x.png", "rarity": "Currency" }, "price": { "amount": 2.5, "currency": "divine" } });
        let unique = json!({ "time": "2026-12-01T11:00:00Z", "item_id": "a2", "item": { "name": "Headhunter", "typeLine": "Leather Belt" }, "price": { "amount": 9, "currency": "divine" } });
        // no price: not a sale that can be counted
        let unpriced = json!({ "time": "2026-12-01T11:00:00Z", "item_id": "a3", "item": { "typeLine": "x" } });
        let sales = sales_of(&json!({ "result": [sale, unique, unpriced] })).unwrap();
        assert_eq!(sales.len(), 2);
        assert_eq!(
            sales[0],
            json!({ "id": "a1", "time": "2026-12-01T10:00:00Z", "name": "Omen of Light", "count": 3.0, "icon": "https://web.poecdn.com/gen/image/x.png",
                "rarity": "Currency", "amount": 2.5, "currency": "divine" })
        );
        assert_eq!((&sales[1]["name"], &sales[1]["count"]), (&json!("Headhunter Leather Belt"), &json!(1.0)));
        assert_eq!(sales_of(&json!([sale])).unwrap().len(), 1);
        assert_eq!(sales_of(&json!({ "result": [] })), Some(vec![]));
        assert!(sales_of(&json!({ "error": { "code": 8 } })).is_none());
        assert_eq!(trade_site("tencent-poe2").unwrap().url("history", "永久"), "https://poe.game.qq.com/api/trade2/history/%E6%B0%B8%E4%B9%85");
    }

    #[test]
    fn asks_history_only_where_an_account_is_kept() {
        // no account of Garena's or Kakao's is kept, and no request is made
        for realm in ["garena", "kakao-poe2", "xbox"] {
            assert_eq!(history(&json!({ "realm": realm, "league": "x" }).to_string()), r#"{"error":"unsupported"}"#);
            assert_eq!(profile(realm), r#"{"error":"unsupported"}"#);
        }
        // Path of Exile 2 has no stash to ask for
        assert_eq!(stash(r#"{ "realm": "poe2", "league": "x", "index": 0 }"#), r#"{"error":"unsupported"}"#);
    }

    #[test]
    fn reads_a_stash_tab() {
        let tab = stash_of(&json!({ "numTabs": 1, "tabs": [{ "n": "$", "i": 0, "id": "f1", "type": "CurrencyStash", "colour": {} }],
            "items": [{ "typeLine": "混沌石", "stackSize": 40, "icon": "https://web.poecdn.com/gen/image/WzI1LDE0LHsiZiI6IjJESXRlbXMvQ3VycmVuY3kvQ3VycmVuY3lSZXJvbGxSYXJlIiwidyI6MSwiaCI6MSwic2NhbGUiOjF9XQ/46a2347805/CurrencyRerollRare.png" }, { "typeLine": "Simulacrum" }] }))
        .unwrap();
        assert_eq!(
            tab,
            json!({ "tabs": [{ "index": 0, "id": "f1", "name": "$", "type": "CurrencyStash" }], "items": [{ "name": "混沌石", "art": "Art/2DItems/Currency/CurrencyRerollRare", "count": 40.0 }, { "name": "Simulacrum", "art": "", "count": 1.0 }] })
        );
        assert_eq!(art_of("https://web.poecdn.com/image/Art/2DItems/Maps/Scarab.png?w=1"), "Art/2DItems/Maps/Scarab");
        assert!(stash_of(&json!({ "error": { "code": 6 } })).is_none());
    }

    #[test]
    fn searches_public_tabs() {
        let body = listed_body("Exile#1234", "currency.rune", "any", true);
        assert_eq!(body["query"]["filters"]["trade_filters"]["filters"], json!({ "account": { "input": "Exile#1234" }, "sale_type": { "option": "any" } }));
        assert_eq!(body["query"]["filters"]["type_filters"]["filters"]["category"]["option"], "currency.rune");
        assert_eq!(body["sort"]["price"], "desc");
        let hit = json!({ "id": "h", "listing": { "stash": { "name": "~price 1 divine" } }, "item": { "typeLine": "Desert Rune", "stackSize": 7 } });
        assert_eq!(listed_item(&hit).unwrap(), json!({ "id": "h", "name": "Desert Rune", "count": 7.0, "tab": "~price 1 divine" }));
    }

    #[test]
    fn reads_exchange_offers() {
        // the shape pathofexile.tw answered on 2026-12-02 (ids shortened)
        let answer = json!({ "id": "q", "total": 2, "result": {
            "a": { "listing": { "indexed": "2026-12-01T14:25:17+00:00", "account": { "name": "x" }, "offers": [
                { "exchange": { "currency": "chaos", "amount": 270 }, "item": { "currency": "divine", "amount": 1, "stock": 6 } } ] } },
            "b": { "listing": { "indexed": "2026-12-02T08:00:10+00:00", "account": { "name": "y" }, "offers": [
                { "exchange": { "currency": "exalted", "amount": 1 }, "item": { "currency": "divine", "amount": 1, "stock": 1 } } ] } } } });
        let offers = offers_of(&answer, "chaos", "divine");
        assert_eq!(offers, vec![Offer { pay: 270.0, get: 1.0, stock: 6.0, seller: "x".into(), indexed: "2026-12-01T14:25:17+00:00".into() }]);
    }

    #[test]
    fn converts_at_a_realms_rates() {
        let rates = r#"{ "league": "S31赛季", "divine": 300, "chaos": { "exalted": 12 }, "source": "tencent-trade", "at": 1 }"#;
        assert!(set_rates("tencent", rates));
        assert_eq!(convert("tencent", Some("S31赛季"), "divine", 2.0), Some((600.0, 2.0)));
        assert_eq!(convert("tencent", None, "chaos", 150.0), Some((150.0, 0.5)));
        assert_eq!(convert("tencent", None, "exalted", 10.0), Some((120.0, 0.4)));
        // another league, an unknown currency, another realm: none
        assert_eq!(convert("tencent", Some("永久"), "chaos", 1.0), None);
        assert_eq!(convert("tencent", None, "mirror", 1.0), None);
        assert_eq!(convert("garena", None, "chaos", 1.0), None);
        assert_eq!(rates_source("tencent"), Some(("tencent-trade".into(), 1)));
        // Kakao's market is the official realm's
        assert_eq!((market_of("kakao"), market_of("tencent")), ("pc", "tencent"));
        assert!(set_rates("poe2", r#"{ "league": "Runes of Aldur", "divine": 7.76, "chaos": {}, "source": "poe.ninja", "at": 2 }"#));
        assert_eq!(convert("kakao-poe2", Some("Runes of Aldur"), "chaos", 7.76), Some((7.76, 1.0)));
        assert_eq!(rates_source("kakao-poe2"), Some(("poe.ninja".into(), 2)));
        assert!(!set_rates("poe2", ""));
        assert_eq!(convert("kakao-poe2", None, "divine", 1.0), None);
    }

    /// A live price on Garena's site (no login), with `POBT_TEST_LIVE_PRICES=1`.
    #[test]
    fn live_garena_price() {
        if std::env::var("POBT_TEST_LIVE_PRICES").is_err() {
            return;
        }
        let leagues: Value = serde_json::from_str(&ureq::get("https://pathofexile.tw/api/trade/data/leagues").call().unwrap().into_string().unwrap()).unwrap();
        let league = leagues["result"][0]["id"].as_str().unwrap().to_string();
        let request = json!({ "realm": "garena", "league": league, "kind": "base", "name": "Leather Belt", "siteName": "皮革腰帶" });
        let answer: Value = serde_json::from_str(&price(&request.to_string())).unwrap();
        eprintln!("{answer}");
        assert!(answer["listings"].as_array().is_some_and(|l| !l.is_empty()), "{answer}");
        let ex: Value = serde_json::from_str(&exchange(&json!({ "realm": "garena", "league": league, "have": "chaos", "want": "divine" }).to_string())).unwrap();
        eprintln!("{ex}");
        assert!(ex.get("offers").is_some(), "{ex}");
    }
}
