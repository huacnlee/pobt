//! POBT's side of POBT Pro's browser extension (its `browser/`): a small HTTP server on `127.0.0.1:49270`, started by
//! Pro (`Pob::bridge_start`), that tries the items a trade site shows on the build open in POBT's build editor, with
//! Path of Building's own calculations (Pro's `service/bridge.lua`, given at run time), and equips one there. The
//! contract is Pro's `browser/PROTOCOL.md`. What the extension sent is kept (the last 200) for Pro's trade link page
//! (`Pob::bridge_info`).

use std::{
    collections::{HashMap, VecDeque, hash_map::DefaultHasher},
    hash::{Hash, Hasher},
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{LazyLock, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde_json::{Value, json};
use tokio::sync::watch;

pub const PORT: u16 = 49270;
pub const PROTOCOL: u32 = 1;
const MAX_BODY: usize = 4 << 20;
const MAX_HEAD: u64 = 64 << 10;
const MAX_ITEMS: usize = 100;
const LOG_LEN: usize = 200;
/// Results kept for items asked about again (a page of results seen twice) while the build is unchanged.
const CACHE_LEN: usize = 1000;

/// What the bridge asks of the rest of POBT: Path of Building (the build screens' service), the dictionary, the
/// Tencent items' English. A test gives its own.
pub(crate) trait Backend: Send + Sync {
    /// `host::service::status()`.
    fn status(&self) -> String;
    /// `host::service::request`, waited for.
    fn request(&self, op: &str, args: &str) -> String;
    /// A text of POB's in POBT's language, as the build screens show it.
    fn tr(&self, text: &str) -> String;
    /// POBT's language, None for English.
    fn language(&self) -> Option<String>;
    /// The game of the Path of Building running: "poe1" or "poe2".
    fn game(&self) -> &'static str;
    /// A Tencent item (in Chinese) turned back into English.
    fn english(&self, item: &mut Value);
    /// A price of `amount` `currency` (the trade site's id) at the rates of `realm`'s own market for `league`, with
    /// where those rates come from and when; None when POBT has none for it.
    fn price(&self, realm: &str, league: Option<&str>, currency: &str, amount: f64) -> Option<Priced>;
}

/// The real POBT.
struct Live;

impl Backend for Live {
    fn price(&self, realm: &str, league: Option<&str>, currency: &str, amount: f64) -> Option<Priced> {
        let (chaos, divine) = crate::prices::convert(realm, league, currency, amount)?;
        let (source, at) = crate::prices::rates_source(realm)?;
        Some(Priced { chaos, divine, source, at })
    }
    fn status(&self) -> String {
        crate::host::service::status()
    }

    fn request(&self, op: &str, args: &str) -> String {
        crate::host::service::request_blocking(op.into(), args.into())
    }

    fn tr(&self, text: &str) -> String {
        let dict = crate::TR_DICT.read().unwrap().clone();
        dict.and_then(|d| d.translate(text)).unwrap_or_else(|| text.to_string())
    }

    fn language(&self) -> Option<String> {
        crate::TR_DICT.read().unwrap().as_ref().map(|d| d.language.clone())
    }

    fn game(&self) -> &'static str {
        let poe2 = crate::settings::Settings::load().poe2_dir;
        if poe2.is_some() && crate::host::service::pob_dir() == poe2 { "poe2" } else { "poe1" }
    }

    fn english(&self, item: &mut Value) {
        let mut missed = 0;
        crate::account::translate_item(crate::account::reverse(), item, &mut missed);
    }
}

/// One item the extension sent, or POBT equipped, as POBT's page lists it.
#[derive(Clone)]
struct Entry {
    seq: u64,
    at: u64,
    kind: &'static str,
    /// "pending" while Path of Building has yet to try it, then "done" (`ok`) or "error".
    state: &'static str,
    /// The search its listing came from, `{ id, page? }` as the extension said; null when it did not.
    search: Value,
    site: String,
    realm: String,
    id: String,
    name: String,
    rarity: String,
    price: Value,
    /// The price valued at its realm's rates, when they are known.
    priced: Option<Priced>,
    ok: bool,
    error: Option<String>,
    best: Value,
    slots: Value,
    /// The item as POB made it, in its own text (`bridge.tooltip` shows it); None when POB read none.
    raw: Option<String>,
    /// The lines of POB's tooltip of it that tell it apart (bridge.lua's `brief`), in POB's text.
    brief: Vec<String>,
    /// The item as Path of Building is given it (in English), for equipping it later.
    item: Value,
}

impl Entry {
    fn info(&self) -> Value {
        let mut v = json!({
            "seq": self.seq, "at": self.at, "kind": self.kind, "state": self.state, "search": self.search, "site": self.site, "realm": self.realm, "id": self.id,
            "name": self.name, "rarity": self.rarity, "price": self.price, "ok": self.ok, "error": self.error,
            "best": self.best, "slots": self.slots, "raw": self.raw, "brief": self.brief,
        });
        Priced::put(self.priced.as_ref(), &mut v);
        v
    }
}

/// A listing's price valued at its realm's rates.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Priced {
    chaos: f64,
    divine: f64,
    source: String,
    at: u64,
}

impl Priced {
    /// PROTOCOL.md's `priceChaos`, `priceDivine`, `priceSource`, `ratesAt` on a result or a log entry: null unknown.
    fn put(priced: Option<&Self>, v: &mut Value) {
        v["priceChaos"] = priced.map(|p| p.chaos).into();
        v["priceDivine"] = priced.map(|p| p.divine).into();
        v["priceSource"] = priced.map(|p| p.source.clone()).into();
        v["ratesAt"] = priced.map(|p| p.at).into();
    }
}

/// A listing's price `{ amount, currency }` valued at the rates of its realm's own market (`Backend::price`), for the
/// item's league when it names one; None when it cannot be: never a guess.
fn value(backend: &dyn Backend, realm: &str, item: &Value, price: &Value) -> Option<Priced> {
    let amount = price["amount"].as_f64().filter(|a| *a > 0.0)?;
    backend.price(realm, item["league"].as_str(), price["currency"].as_str()?, amount)
}

/// A result's `best` with `perDivine` on each headline stat: its change for each divine the price comes to.
fn per_divine(best: &mut Value, price_divine: Option<f64>) {
    let Some(divines) = price_divine.filter(|d| *d > 0.0) else { return };
    for key in ["dps", "ehp", "life", "es"] {
        if let Some(diff) = best[key]["diff"].as_f64() {
            best[key]["perDivine"] = (diff / divines).into();
        }
    }
}

#[derive(Default)]
struct State {
    listening: bool,
    /// The port listened on, or tried.
    port: u16,
    /// Each listening (and each giving it up) is a new one: the accepting thread of an older one stops.
    generation: u64,
    /// Another POBT took the port over (`/v1/release`).
    released: bool,
    error: String,
    /// What holds the port when POBT cannot listen on it (`holder_json`); None for another error.
    holder: Option<Value>,
    last_seen: Option<u64>,
    client: Option<String>,
    seq: u64,
    /// Newest first.
    log: VecDeque<Entry>,
    /// The evaluation under way, as `bridge_info` tells it, with the token of the request it is.
    busy: Option<(u64, Value)>,
    tokens: u64,
    /// Path of Building's results (before translation) by listing id and item, for the build at a revision.
    cache: HashMap<(String, u64), (String, Value)>,
}

/// The bridge's state, and the counts the screens wait on: every change of what `info` answers (but `lastSeen`), and
/// every item equipped (the build editor reloads).
pub(crate) struct Bridge {
    state: Mutex<State>,
    changes: watch::Sender<u64>,
    equips: watch::Sender<u64>,
}

static BRIDGE: LazyLock<Bridge> = LazyLock::new(Bridge::new);

/// The market chosen in POBT for each game (`{ "poe1": "tencent", "poe2": "poe2" }`): the realm the user buys in, which
/// `/v1/status` tells the extension.
static MARKET: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Mutex::default);

/// Sets the market chosen for each game, as JSON `{ poe1, poe2 }` of realm ids.
pub fn set_market(realms: &str) {
    if let Ok(m) = serde_json::from_str::<HashMap<String, String>>(realms) {
        *MARKET.lock().unwrap() = m;
    }
}

/// The market chosen for `game`, None before POBT said.
fn market(game: &str) -> Option<String> {
    MARKET.lock().unwrap().get(game).cloned()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl Bridge {
    fn new() -> Self {
        let state = State { port: PORT, ..State::default() };
        Self { state: Mutex::new(state), changes: watch::Sender::new(0), equips: watch::Sender::new(0) }
    }

    fn changed(&self) {
        self.changes.send_modify(|n| *n += 1);
    }

    fn log(&self, mut entry: Entry) -> u64 {
        let mut s = self.state.lock().unwrap();
        s.seq += 1;
        entry.seq = s.seq;
        entry.at = now_ms();
        s.log.push_front(entry);
        s.log.truncate(LOG_LEN);
        s.seq
    }

    /// Changes the logged entry `seq` (gone when it fell out of the log).
    fn update(&self, seq: u64, f: impl FnOnce(&mut Entry)) {
        if let Some(e) = self.state.lock().unwrap().log.iter_mut().find(|e| e.seq == seq) {
            f(e);
        }
    }

    /// `Pob::bridge_info`'s JSON.
    fn info(&self) -> String {
        let s = self.state.lock().unwrap();
        json!({
            "listening": s.listening, "port": s.port, "released": s.released, "error": s.error, "holder": s.holder,
            "lastSeen": s.last_seen, "client": s.client,
            "busy": s.busy.as_ref().map(|(_, b)| b.clone()),
            "log": s.log.iter().map(Entry::info).collect::<Vec<_>>(),
        })
        .to_string()
    }

    fn seen(&self, client: &str) {
        let mut s = self.state.lock().unwrap();
        s.last_seen = Some(now_ms());
        if s.client.as_deref() != Some(client) {
            s.client = Some(client.to_string());
            drop(s);
            self.changed();
        }
    }
}

/// Starts listening, once; a port already taken is kept as `bridge_info`'s error (`retry`, `take_over`).
pub fn start() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        let _ = std::thread::Builder::new().name("pobt-bridge-start".into()).spawn(|| listen(&BRIDGE, &Live, PORT));
    });
}

/// `Pob::bridge_retry`: listens again, if it does not; whether it listens.
pub async fn retry() -> bool {
    off_thread(|| listen(&BRIDGE, &Live, PORT)).await.unwrap_or(false)
}

/// `Pob::bridge_take_over`: `take_over` of POBT's own port; whether it listens.
pub async fn take_port() -> bool {
    off_thread(|| take_over(&BRIDGE, &Live, PORT)).await.unwrap_or(false)
}

/// `f` run on a thread of its own and its answer awaited, so the UI thread never waits on the disk or the network.
pub(crate) async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _ = tx.send(f());
    });
    rx.await.ok()
}

/// What holds the port, as `bridge_info`'s `holder`: `kind` `"unknown"` before POBT asked it what it is, `"pobt"`
/// another POBT (that gives the port up when asked), `"old"` an older POBT that cannot (`version`), `"other"` a program
/// that is not POBT; `process`, the name of the program holding it when the system tells it.
fn holder_json(kind: &str, version: Option<&str>, port: u16) -> Value {
    json!({ "kind": kind, "version": version, "process": owner_process(port) })
}

/// Listens on `port` (if it does not yet), the connections served on threads of their own until another POBT takes the
/// port over; whether it listens. A port taken is kept as the error, with what holds it.
fn listen(bridge: &'static Bridge, backend: &'static dyn Backend, port: u16) -> bool {
    if bridge.state.lock().unwrap().listening {
        return true;
    }
    let listener = match TcpListener::bind(("127.0.0.1", port)) {
        Ok(l) => l,
        Err(e) => {
            log::warn!("the browser extension's bridge cannot listen on 127.0.0.1:{port}: {e}");
            let holder = (e.kind() == std::io::ErrorKind::AddrInUse).then(|| holder_json("unknown", None, port));
            let mut s = bridge.state.lock().unwrap();
            (s.port, s.error) = (port, format!("127.0.0.1:{port}: {e}"));
            // what `take_over` found out about the holder stays
            let known = s.holder.as_ref().is_some_and(|h| h["kind"] != "unknown");
            if holder.is_none() || !known {
                s.holder = holder;
            }
            drop(s);
            bridge.changed();
            return false;
        }
    };
    let generation = {
        let mut s = bridge.state.lock().unwrap();
        s.generation += 1;
        (s.listening, s.released, s.port, s.holder) = (true, false, port, None);
        s.error.clear();
        s.generation
    };
    bridge.changed();
    let spawned = std::thread::Builder::new().name("pobt-bridge".into()).spawn(move || {
        for stream in listener.incoming() {
            if bridge.state.lock().unwrap().generation != generation {
                break;
            }
            if let Ok(stream) = stream {
                let _ = std::thread::Builder::new().name("pobt-bridge-conn".into()).spawn(move || serve(bridge, backend, stream));
            }
        }
    });
    if let Err(e) = spawned {
        let mut s = bridge.state.lock().unwrap();
        (s.listening, s.error) = (false, e.to_string());
    }
    true
}

/// `/v1/release`: stops listening, for the POBT that asks to take the port over; the page says another POBT has it.
fn release(bridge: &Bridge) -> Response {
    let port = {
        let mut s = bridge.state.lock().unwrap();
        s.generation += 1;
        (s.listening, s.released, s.holder) = (false, true, None);
        s.error.clear();
        s.port
    };
    // the accepting thread waits for a connection: one wakes it, it sees it is no longer the one, and closes the port
    let _ = TcpStream::connect_timeout(&(std::net::Ipv4Addr::LOCALHOST, port).into(), Duration::from_secs(1));
    bridge.changed();
    log::info!("the browser extension's bridge gave 127.0.0.1:{port} up to another POBT");
    Response::json(200, json!({ "ok": true }))
}

/// How long POBT waits for what holds the port to answer.
const ASK_TIMEOUT: Duration = Duration::from_secs(5);

/// An HTTP request of POBT's own to `127.0.0.1:port` (as PROTOCOL.md's "POBT to POBT"): its status and body; None when
/// nothing listens there, Some((0, "")) when what does gives no HTTP answer.
fn ask(port: u16, method: &str, path: &str) -> Option<(u16, String)> {
    let addr = (std::net::Ipv4Addr::LOCALHOST, port).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(1)).ok()?;
    let _ = s.set_read_timeout(Some(ASK_TIMEOUT));
    let _ = s.set_write_timeout(Some(ASK_TIMEOUT));
    let version = env!("CARGO_PKG_VERSION");
    // X-POBT-Client too: an older POBT answers nothing without it
    let head = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-POBT-App: {version}\r\nX-POBT-Client: POBT/{version}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    );
    if s.write_all(head.as_bytes()).is_err() {
        return Some((0, String::new()));
    }
    let mut raw = Vec::new();
    let _ = s.take(1 << 20).read_to_end(&mut raw);
    let text = String::from_utf8_lossy(&raw);
    let Some((head, body)) = text.split_once("\r\n\r\n") else { return Some((0, String::new())) };
    let status = head.split(' ').nth(1).and_then(|c| c.parse().ok()).unwrap_or(0);
    Some((status, body.to_string()))
}

/// Takes `port` over from another POBT: listens if it is free; else asks what holds it whether it is POBT, and if it is,
/// asks it to give the port up (`/v1/release`) and listens once it has. An older POBT without `/v1/release`, or a
/// program that is not POBT, is left alone (never stopped), and named in `holder`. Whether it listens.
fn take_over(bridge: &'static Bridge, backend: &'static dyn Backend, port: u16) -> bool {
    if listen(bridge, backend, port) {
        return true;
    }
    let holder = match ask(port, "GET", "/v1/status") {
        // freed meanwhile
        None => return listen(bridge, backend, port),
        Some((200, body)) => serde_json::from_str::<Value>(&body).ok().filter(|v| v["app"] == "POBT").map(|v| v["version"].as_str().unwrap_or("").to_string()),
        Some(_) => None,
    };
    let found = match holder {
        None => holder_json("other", None, port),
        Some(version) => match ask(port, "POST", "/v1/release") {
            Some((200, _)) | None => {
                // the port closes as soon as the other POBT's accepting thread wakes
                for _ in 0..30 {
                    if listen(bridge, backend, port) {
                        return true;
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
                holder_json("pobt", Some(&version), port)
            }
            Some(_) => holder_json("old", Some(&version), port),
        },
    };
    bridge.state.lock().unwrap().holder = Some(found);
    bridge.changed();
    false
}

/// The name of the program listening on `port` of 127.0.0.1 (its executable's, "POBT.exe"), as Windows tells it
/// (`GetExtendedTcpTable`'s owner); None elsewhere, or when it does not.
#[cfg(windows)]
fn owner_process(port: u16) -> Option<String> {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        NetworkManagement::IpHelper::{GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER},
        Networking::WinSock::AF_INET,
        System::Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW},
    };
    let mut size = 0u32;
    // SAFETY: a size query (null table), then the table into a buffer of the size asked for (u32s, as the table's
    // fields are), read as the documented MIB_TCPTABLE_OWNER_PID: a count, then that many rows.
    let pid = unsafe {
        GetExtendedTcpTable(std::ptr::null_mut(), &mut size, 0, AF_INET as u32, TCP_TABLE_OWNER_PID_LISTENER, 0);
        let mut buf = vec![0u32; (size as usize).div_ceil(4) + 1];
        if GetExtendedTcpTable(buf.as_mut_ptr().cast(), &mut size, 0, AF_INET as u32, TCP_TABLE_OWNER_PID_LISTENER, 0) != 0 {
            return None;
        }
        let count = buf[0] as usize;
        let rows = std::slice::from_raw_parts(buf.as_ptr().add(1).cast::<MIB_TCPROW_OWNER_PID>(), count);
        rows.iter().find(|r| u16::from_be(r.dwLocalPort as u16) == port).map(|r| r.dwOwningPid)?
    };
    // SAFETY: a handle of the process, closed once its name is read into a buffer of the length given.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut name = [0u16; 1024];
        let mut len = name.len() as u32;
        let ok = QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, name.as_mut_ptr(), &mut len) != 0;
        CloseHandle(process);
        let path = String::from_utf16_lossy(&name[..len as usize]);
        ok.then(|| path.rsplit(['\\', '/']).next().unwrap_or(&path).to_string())
    }
}

#[cfg(not(windows))]
fn owner_process(_port: u16) -> Option<String> {
    None
}

// ====
// HTTP
// ====

#[derive(Debug)]
pub(crate) struct Request {
    pub(crate) method: String,
    pub(crate) path: String,
    http10: bool,
    /// Names in lower case.
    headers: Vec<(String, String)>,
    pub(crate) body: Vec<u8>,
}

impl Request {
    pub(crate) fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(n, _)| n == name).map(|(_, v)| v.as_str())
    }

    pub(crate) fn keep_alive(&self) -> bool {
        match self.header("connection").map(str::to_ascii_lowercase) {
            Some(c) if c.contains("close") => false,
            Some(c) if c.contains("keep-alive") => true,
            _ => !self.http10,
        }
    }
}

#[derive(Debug)]
pub(crate) struct Response {
    pub(crate) status: u16,
    pub(crate) body: Option<String>,
    /// The origin echoed in `Access-Control-Allow-Origin`: an extension's.
    origin: Option<String>,
    preflight: bool,
}

impl Response {
    fn json(status: u16, body: Value) -> Self {
        Self { status, body: Some(body.to_string()), origin: None, preflight: false }
    }

    /// An error by its PROTOCOL.md `code`, which sets its status.
    fn error(code: &'static str, message: &str) -> Self {
        let status = match code {
            "bad_request" => 400,
            "forbidden" => 403,
            "not_found" => 404,
            "no_build" | "wrong_game" => 409,
            "too_large" => 413,
            _ => 500,
        };
        Self::json(status, json!({ "error": message, "code": code }))
    }
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        _ => "",
    }
}

/// One line of the head, without its CRLF; None at the end of the stream.
fn head_line(r: &mut impl BufRead, budget: &mut u64) -> Result<Option<String>, Response> {
    let mut line = Vec::new();
    let n = r.by_ref().take(*budget).read_until(b'\n', &mut line).map_err(|_| Response::error("bad_request", "unreadable request"))?;
    if n == 0 {
        return Ok(None);
    }
    *budget -= n as u64;
    if !line.ends_with(b"\n") {
        return Err(Response::error("bad_request", "the request's head is too long"));
    }
    while matches!(line.last(), Some(b'\n' | b'\r')) {
        line.pop();
    }
    String::from_utf8(line).map(Some).map_err(|_| Response::error("bad_request", "the request's head is not UTF-8"))
}

/// The next request of a connection; None once the client closed it; an error to answer before closing.
pub(crate) fn read_request(r: &mut impl BufRead) -> Result<Option<Request>, Response> {
    let mut budget = MAX_HEAD;
    // blank lines between requests are allowed (RFC 9112 2.2)
    let start = loop {
        match head_line(r, &mut budget)? {
            None => return Ok(None),
            Some(l) if l.is_empty() => continue,
            Some(l) => break l,
        }
    };
    let mut parts = start.split(' ');
    let (Some(method), Some(target), Some(version), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return Err(Response::error("bad_request", "not an HTTP request"));
    };
    if !version.starts_with("HTTP/1.") {
        return Err(Response::error("bad_request", "only HTTP/1.x is understood"));
    }
    let mut headers = Vec::new();
    loop {
        let Some(line) = head_line(r, &mut budget)? else { return Err(Response::error("bad_request", "the request ended early")) };
        if line.is_empty() {
            break;
        }
        let Some((name, value)) = line.split_once(':') else { return Err(Response::error("bad_request", "a header without a value")) };
        headers.push((name.trim().to_ascii_lowercase(), value.trim().to_string()));
    }
    let mut req = Request {
        method: method.to_string(),
        path: target.split(['?', '#']).next().unwrap_or("").to_string(),
        http10: version == "HTTP/1.0",
        headers,
        body: Vec::new(),
    };
    if req.header("transfer-encoding").is_some() {
        return Err(Response::error("bad_request", "send the body with a Content-Length"));
    }
    let length = match req.header("content-length") {
        None => 0,
        Some(v) => v.parse::<usize>().map_err(|_| Response::error("bad_request", "a bad Content-Length"))?,
    };
    if length > MAX_BODY {
        return Err(Response::error("too_large", "the body is over 4 MiB"));
    }
    req.body = vec![0; length];
    r.read_exact(&mut req.body).map_err(|_| Response::error("bad_request", "the body ended early"))?;
    Ok(Some(req))
}

fn write_response(w: &mut impl Write, resp: &Response, keep_alive: bool) -> std::io::Result<()> {
    let mut head = format!("HTTP/1.1 {} {}\r\nCache-Control: no-store\r\nVary: Origin\r\n", resp.status, reason(resp.status));
    if let Some(origin) = &resp.origin {
        head += &format!("Access-Control-Allow-Origin: {origin}\r\n");
    }
    if resp.preflight {
        head += "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
                 Access-Control-Allow-Headers: Content-Type, X-POBT-Client\r\n\
                 Access-Control-Allow-Private-Network: true\r\n\
                 Access-Control-Max-Age: 600\r\n";
    }
    let body = resp.body.as_deref().unwrap_or("");
    if resp.body.is_some() {
        head += "Content-Type: application/json; charset=utf-8\r\n";
    }
    head += &format!("Content-Length: {}\r\nConnection: {}\r\n\r\n", body.len(), if keep_alive { "keep-alive" } else { "close" });
    w.write_all(head.as_bytes())?;
    w.write_all(body.as_bytes())?;
    w.flush()
}

/// A connection: its requests one after another, until the client closes it or stays quiet for 30 seconds.
fn serve(bridge: &Bridge, backend: &dyn Backend, stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let Ok(mut out) = stream.try_clone() else { return };
    let mut input = BufReader::new(stream);
    loop {
        match read_request(&mut input) {
            Ok(None) => break,
            Ok(Some(req)) => {
                let keep = req.keep_alive();
                let resp = handle(bridge, backend, &req);
                if write_response(&mut out, &resp, keep).is_err() || !keep {
                    break;
                }
            }
            Err(resp) => {
                let _ = write_response(&mut out, &resp, false);
                break;
            }
        }
    }
}

/// An origin whose requests are answered: an extension's (`chrome-extension://…`, `moz-extension://…`).
fn extension_origin(origin: &str) -> bool {
    ["chrome-extension://", "moz-extension://"].iter().any(|p| origin.len() > p.len() && origin.starts_with(p))
}

/// The machine itself, as the extension names it: a page of a name that resolves here (DNS rebinding) is refused.
pub(crate) fn local_host(host: &str) -> bool {
    let name = host.rsplit_once(':').filter(|(_, port)| port.parse::<u16>().is_ok()).map_or(host, |(n, _)| n);
    matches!(name, "127.0.0.1" | "localhost")
}

/// A request, by PROTOCOL.md's rules, then its route.
fn handle(bridge: &Bridge, backend: &dyn Backend, req: &Request) -> Response {
    if !req.header("host").is_some_and(local_host) {
        return Response::error("forbidden", "POBT answers 127.0.0.1 only");
    }
    let origin = req.header("origin").map(str::to_string);
    if origin.as_deref().is_some_and(|o| !extension_origin(o)) {
        return Response::error("forbidden", "POBT answers its browser extension only");
    }
    let mut resp = if req.method == "OPTIONS" {
        Response { status: 204, body: None, origin: None, preflight: true }
    } else if req.header("x-pobt-app").is_some_and(|a| !a.is_empty()) {
        // another POBT (PROTOCOL.md "POBT to POBT"): never a page, nor the extension, which send an Origin
        if origin.is_some() { Response::error("forbidden", "POBT's own requests carry no Origin") } else { app_route(bridge, req) }
    } else {
        match req.header("x-pobt-client").filter(|c| !c.is_empty()) {
            None => Response::error("forbidden", "a request needs X-POBT-Client"),
            Some(client) => {
                bridge.seen(client);
                let mut resp = route(bridge, backend, req);
                // the error in POBT's language
                if resp.status >= 400 {
                    if let Some(mut v) = resp.body.as_deref().and_then(|b| serde_json::from_str::<Value>(b).ok()) {
                        if let Some(e) = v["error"].as_str() {
                            v["error"] = backend.tr(e).into();
                            resp.body = Some(v.to_string());
                        }
                    }
                }
                resp
            }
        }
    };
    resp.origin = origin;
    resp
}

/// A request of another POBT's: who answers (`/v1/status`), and giving the port up to it (`/v1/release`).
fn app_route(bridge: &Bridge, req: &Request) -> Response {
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/v1/status") => Response::json(200, json!({ "app": "POBT", "version": env!("CARGO_PKG_VERSION"), "protocol": PROTOCOL })),
        ("POST", "/v1/release") => release(bridge),
        _ => Response::error("not_found", "no such request"),
    }
}

fn route(bridge: &Bridge, backend: &dyn Backend, req: &Request) -> Response {
    let method = match req.path.as_str() {
        "/v1/status" => "GET",
        "/v1/release" => return Response::error("forbidden", "only POBT itself asks this"),
        "/v1/evaluate" | "/v1/equip" | "/v1/crafts" => "POST",
        _ => return Response::error("not_found", "no such request"),
    };
    if req.method != method {
        return Response::error("not_found", &format!("{} takes {method}", req.path));
    }
    if req.path == "/v1/status" {
        return status(backend);
    }
    let body: Value = match std::str::from_utf8(&req.body).ok().and_then(|b| serde_json::from_str(b).ok()) {
        Some(v @ Value::Object(_)) => v,
        _ => return Response::error("bad_request", "the body is not a JSON object"),
    };
    match req.path.as_str() {
        "/v1/evaluate" => evaluate(bridge, backend, &body),
        "/v1/crafts" => crafts(backend, &body),
        _ => equip_request(bridge, backend, &body),
    }
}

// ========
// Requests
// ========

const NOT_RUNNING: &str = "Path of Building is not running";
const NO_BUILD: &str = "no build is open in POBT";

/// A Lua error as the extension shows it: its message, without where in the Lua it came from or its traceback.
fn clean_error(err: &str) -> String {
    let first = err.lines().next().unwrap_or("").trim();
    // "pobt/service/bridge.lua:12: message", or "[string \"…\"]:12: message"
    let mut rest = first;
    while let Some(i) = rest.find(": ") {
        let (place, after) = rest.split_at(i);
        if place.rsplit_once(':').is_some_and(|(_, line)| !line.is_empty() && line.chars().all(|c| c.is_ascii_digit())) {
            rest = &after[2..];
        } else {
            break;
        }
    }
    rest.to_string()
}

/// The service's answer (`{ ok }` or `{ err }`).
fn answer(text: &str) -> Result<Value, String> {
    let v: Value = serde_json::from_str(text).map_err(|e| format!("Path of Building answered no JSON: {e}"))?;
    match v.get("err") {
        Some(e) => Err(clean_error(e.as_str().unwrap_or("Path of Building failed"))),
        None => Ok(v.get("ok").cloned().unwrap_or(Value::Null)),
    }
}

/// None when Path of Building is ready to answer, else why not (`no_build`: there is no build editor to ask).
fn not_ready(backend: &dyn Backend) -> Option<String> {
    let s: Value = serde_json::from_str(&backend.status()).unwrap_or_default();
    match s["state"].as_str() {
        Some("ready") => None,
        Some("loading") => Some("Path of Building is still loading".into()),
        Some("failed") => Some(format!("Path of Building failed: {}", s["error"].as_str().unwrap_or(""))),
        _ => Some(NOT_RUNNING.into()),
    }
}

/// An error of the service by its code: `no_build` when there is nothing to ask (no POB, no build), else `pob`.
fn failure(message: String) -> (&'static str, String) {
    let unavailable = message == NO_BUILD || message == NOT_RUNNING || message == "Path of Building stopped";
    (if unavailable { "no_build" } else { "pob" }, message)
}

/// The game of a realm (PROTOCOL.md): the `/trade2` sites' are PoE2's.
fn realm_game(realm: &str) -> &'static str {
    if matches!(realm, "poe2" | "tencent-poe2" | "garena-poe2" | "kakao-poe2") { "poe2" } else { "poe1" }
}

/// Why the build open cannot take the realm's items, if it cannot: Path of Building not ready (`no_build`), or the
/// other game's (`wrong_game`).
fn refuse(backend: &dyn Backend, realm: &str) -> Option<(&'static str, String)> {
    if let Some(why) = not_ready(backend) {
        return Some(("no_build", why));
    }
    let (theirs, ours) = (realm_game(realm), backend.game());
    (theirs != ours).then(|| ("wrong_game", format!("these items are {theirs}'s, the build open in POBT is {ours}'s")))
}

fn status(backend: &dyn Backend) -> Response {
    let build = match not_ready(backend) {
        Some(_) => Value::Null,
        None => match answer(&backend.request("bridge.status", "{}")) {
            Ok(s) if s["ready"] == true => {
                let mut b = s["build"].clone();
                b["game"] = backend.game().into();
                b
            }
            _ => Value::Null,
        },
    };
    Response::json(
        200,
        json!({
            "app": "POBT",
            "version": env!("CARGO_PKG_VERSION"),
            "protocol": PROTOCOL,
            "language": backend.language(),
            "realm": market(backend.game()),
            "ready": !build.is_null(),
            "build": build,
        }),
    )
}

fn is_tencent(realm: &str) -> bool {
    realm.starts_with("tencent")
}

/// A listing's id as text (a site may give a number).
fn id_text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

/// The item's name as the site gives it: its name and base ("Doom Loop, Hubris Circlet").
fn item_name(item: &Value) -> String {
    let parts: Vec<&str> = ["name", "typeLine"].iter().filter_map(|k| item[*k].as_str()).filter(|s| !s.is_empty()).collect();
    parts.join(", ")
}

fn price_of(v: &Value) -> Value {
    if v.get("amount").is_some() && v.get("currency").is_some() { v.clone() } else { Value::Null }
}

/// The item's text as POB made it, taken out of a result: kept for POBT's list, not part of the extension's answer.
fn take_raw(result: &mut Value) -> Option<String> {
    result.as_object_mut()?.remove("raw")?.as_str().map(str::to_string)
}

/// An item's name in POBT's language, as the Items page shows it: a rare's or unique's own name (`title`) and its base
/// each translated ("符纹赠礼, 大型星团珠宝"), else POB's whole name.
fn item_title(backend: &dyn Backend, name: &str, title: Option<&str>, base: Option<&str>) -> String {
    match (title, base) {
        (Some(title), Some(base)) => format!("{}, {}", backend.tr(title), backend.tr(base)),
        _ => backend.tr(name),
    }
}

/// The item's name and the labels of a result (its slots', its stats') in POBT's language, as the Items page shows
/// them; a minion's stat says so. The parts POB gives the names in (`title`, `base`, `replacingTitle`,
/// `replacingBase`) go.
fn translate_result(backend: &dyn Backend, result: &mut Value) {
    if let Some(name) = result["name"].as_str().map(str::to_string) {
        result["name"] = item_title(backend, &name, result["title"].as_str(), result["base"].as_str()).into();
    }
    if let Some(o) = result.as_object_mut() {
        o.remove("title");
        o.remove("base");
    }
    let stat = |s: &mut Value| {
        if let Some(label) = s["label"].as_str().map(str::to_string) {
            let label = backend.tr(&label);
            s["label"] = if s["minion"] == true { format!("{}: {label}", backend.tr("Minion")) } else { label }.into();
        }
    };
    for slot in result["slots"].as_array_mut().into_iter().flatten() {
        if let Some(label) = slot["label"].as_str() {
            slot["label"] = backend.tr(label).into();
        }
        if let Some(name) = slot["replacing"].as_str().map(str::to_string) {
            slot["replacing"] = item_title(backend, &name, slot["replacingTitle"].as_str(), slot["replacingBase"].as_str()).into();
        }
        if let Some(o) = slot.as_object_mut() {
            o.remove("replacingTitle");
            o.remove("replacingBase");
        }
        for s in slot["stats"].as_array_mut().into_iter().flatten() {
            stat(s);
        }
    }
    let best = &mut result["best"];
    if best.is_object() {
        if let Some(label) = best["label"].as_str() {
            best["label"] = backend.tr(label).into();
        }
        for key in ["dps", "ehp", "life", "es"] {
            if best[key].is_object() {
                stat(&mut best[key]);
            }
        }
    }
}

/// What tells a listing's item from another's for the cache: a hash of its JSON.
fn item_hash(item: &Value) -> u64 {
    let mut h = DefaultHasher::new();
    item.to_string().hash(&mut h);
    h.finish()
}

/// The search an evaluate's items came from, as PROTOCOL.md's `search`: `{ id, page? }`; null for anything else.
fn search_of(v: &Value) -> Value {
    let id = v["id"].as_str().filter(|s| (1..=64).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'));
    let Some(id) = id else { return Value::Null };
    let mut out = json!({ "id": id });
    if let Some(page) = v["page"].as_u64() {
        out["page"] = page.into();
    }
    out
}

/// The build open in the build editor as the cache tells builds apart (its name and the revision of its
/// calculations), and that revision.
fn build_key(backend: &dyn Backend) -> Result<(String, Value), (&'static str, String)> {
    let s = answer(&backend.request("bridge.status", "{}")).map_err(failure)?;
    if s["ready"] != true {
        return Err(("no_build", NO_BUILD.into()));
    }
    let revision = s["build"]["revision"].clone();
    Ok((format!("{}#{revision}", s["build"]["name"].as_str().unwrap_or("")), revision))
}

/// Path of Building's result for one item (before translation): the one it gave for the same listing and item while
/// the build was `build`, else what it answers now (then kept).
fn tried(bridge: &Bridge, backend: &dyn Backend, build: &str, id: &str, item: &Value) -> Result<Value, String> {
    let key = (id.to_string(), item_hash(item));
    if let Some((b, r)) = bridge.state.lock().unwrap().cache.get(&key) {
        if b == build {
            return Ok(r.clone());
        }
    }
    let ok = answer(&backend.request("bridge.evaluate", &json!({ "items": [{ "id": id, "item": item }] }).to_string()))?;
    let result = ok["results"][0].clone();
    if !result.is_object() {
        return Err("Path of Building answered nothing for this item".into());
    }
    let mut s = bridge.state.lock().unwrap();
    if s.cache.len() >= CACHE_LEN {
        s.cache.clear();
    }
    s.cache.insert(key, (build.to_string(), result.clone()));
    Ok(result)
}

/// The tooltip lines that tell the item apart, taken out of a result as `raw` is.
fn take_brief(result: &mut Value) -> Vec<String> {
    let brief = result.as_object_mut().and_then(|o| o.remove("brief"));
    brief.as_ref().and_then(Value::as_array).into_iter().flatten().filter_map(|l| l.as_str().map(str::to_string)).collect()
}

/// PROTOCOL.md's evaluate. Every item is in the log at once, pending, and Path of Building tries them one by one, each
/// filled in as it is done (`bridge_info`'s `busy` says how far it is); the answer comes once all are.
fn evaluate(bridge: &Bridge, backend: &dyn Backend, body: &Value) -> Response {
    let realm = body["realm"].as_str().unwrap_or("pc").to_string();
    let site = body["site"].as_str().unwrap_or("").to_string();
    let Some(items) = body["items"].as_array() else { return Response::error("bad_request", "items is missing") };
    if items.len() > MAX_ITEMS {
        return Response::error("too_large", &format!("at most {MAX_ITEMS} items a request"));
    }
    let mut kept = Vec::with_capacity(items.len());
    for (i, entry) in items.iter().enumerate() {
        let id = id_text(&entry["id"]).unwrap_or_else(|| i.to_string());
        let mut item = entry["item"].clone();
        if is_tencent(&realm) && item.is_object() {
            backend.english(&mut item);
        }
        kept.push((id, item, price_of(&entry["price"])));
    }
    if let Some((code, why)) = refuse(backend, &realm) {
        return Response::error(code, &why);
    }
    let (build, revision) = match build_key(backend) {
        Ok(k) => k,
        Err((code, e)) => return Response::error(code, &e),
    };
    let search = search_of(&body["search"]);
    if kept.is_empty() {
        return Response::json(200, json!({ "revision": revision, "results": [] }));
    }

    // all of them listed at once, waiting
    let seqs: Vec<u64> = kept
        .iter()
        .map(|(id, item, price)| {
            bridge.log(Entry {
                seq: 0,
                at: 0,
                kind: "evaluate",
                state: "pending",
                search: search.clone(),
                site: site.clone(),
                realm: realm.clone(),
                id: id.clone(),
                name: item_name(item),
                rarity: String::new(),
                price: price.clone(),
                priced: value(backend, &realm, item, price),
                ok: false,
                error: None,
                best: Value::Null,
                slots: json!([]),
                raw: None,
                brief: Vec::new(),
                item: item.clone(),
            })
        })
        .collect();
    let token = {
        let mut s = bridge.state.lock().unwrap();
        s.tokens += 1;
        s.busy = Some((s.tokens, json!({ "site": site, "realm": realm, "total": kept.len(), "done": 0, "search": search })));
        s.tokens
    };
    bridge.changed();

    let mut results = Vec::with_capacity(kept.len());
    // Path of Building gone, or its build closed: the rest are not asked
    let mut stopped: Option<(&'static str, String)> = None;
    for ((id, item, price), seq) in kept.into_iter().zip(seqs) {
        let asked = match &stopped {
            Some((_, e)) => Err(e.clone()),
            None => tried(bridge, backend, &build, &id, &item).map_err(|e| {
                let (code, e) = failure(e);
                if code == "no_build" {
                    stopped = Some((code, e.clone()));
                }
                e
            }),
        };
        let mut result = asked.unwrap_or_else(|e| json!({ "ok": false, "error": e }));
        result["id"] = id.clone().into();
        let good = result["ok"] == true;
        if good {
            translate_result(backend, &mut result);
            if !result["slots"].is_array() {
                result["slots"] = json!([]);
            }
        } else if let Some(e) = result["error"].as_str() {
            result["error"] = backend.tr(e).into();
        }
        // what it costs at its realm's rates, and what each divine of that buys
        let priced = value(backend, &realm, &item, &price);
        Priced::put(priced.as_ref(), &mut result);
        if result["best"].is_object() {
            per_divine(&mut result["best"], priced.as_ref().map(|p| p.divine));
        }
        let (raw, brief) = (take_raw(&mut result), take_brief(&mut result));
        let r = &result;
        bridge.update(seq, |e| {
            e.state = if good { "done" } else { "error" };
            if let Some(name) = r["name"].as_str() {
                e.name = name.to_string();
            }
            e.rarity = r["rarity"].as_str().unwrap_or("").to_string();
            e.priced = priced;
            e.ok = good;
            e.error = r["error"].as_str().map(str::to_string);
            e.best = if good { r["best"].clone() } else { Value::Null };
            e.slots = if good { r["slots"].clone() } else { json!([]) };
            e.raw = raw;
            e.brief = brief;
        });
        if let Some((_, b)) = bridge.state.lock().unwrap().busy.as_mut().filter(|(t, _)| *t == token) {
            b["done"] = (b["done"].as_u64().unwrap_or(0) + 1).into();
        }
        bridge.changed();
        results.push(result);
    }
    {
        let mut s = bridge.state.lock().unwrap();
        if s.busy.as_ref().is_some_and(|(t, _)| *t == token) {
            s.busy = None;
        }
    }
    bridge.changed();
    if let Some((code, e)) = stopped {
        return Response::error(code, &e);
    }
    Response::json(200, json!({ "revision": revision, "results": results }))
}

/// PROTOCOL.md's `POST /v1/evaluate` of `body` (its JSON) as the real POBT answers the extension, without HTTP: the
/// status and the answer's JSON. Kept in the log `bridge_info` reads. For tests over a real Path of Building.
pub fn evaluate_body(body: &str) -> (u16, String) {
    let body: Value = serde_json::from_str(body).unwrap_or_default();
    let mut resp = evaluate(&BRIDGE, &Live, &body);
    (resp.status, resp.body.take().unwrap_or_default())
}

/// Where an item to equip came from, for the log.
struct Origin {
    site: String,
    realm: String,
    id: String,
    price: Value,
}

/// Equips `item` (in English) in `slot` ("" where `best` says) and lets POB recalculate: `{ slot, label, revision }`
/// (the label in POBT's language), or the error's status and message. Logged either way.
fn equip(bridge: &Bridge, backend: &dyn Backend, item: Value, slot: &str, from: Origin) -> Result<Value, (&'static str, String)> {
    let done = (|| {
        if let Some(refused) = refuse(backend, &from.realm) {
            return Err(refused);
        }
        let args = json!({ "item": item, "slot": slot }).to_string();
        let equipped = answer(&backend.request("bridge.equip", &args)).map_err(failure)?;
        let revision = answer(&backend.request("settle", "")).map(|s| s["revision"].clone()).unwrap_or(Value::Null);
        Ok((equipped, revision))
    })();
    let priced = value(backend, &from.realm, &item, &from.price);
    let mut entry = Entry {
        seq: 0,
        at: 0,
        kind: "equip",
        state: if done.is_ok() { "done" } else { "error" },
        search: Value::Null,
        site: from.site,
        realm: from.realm,
        id: from.id,
        name: item_name(&item),
        rarity: String::new(),
        price: from.price,
        priced,
        ok: done.is_ok(),
        error: None,
        best: Value::Null,
        raw: None,
        brief: Vec::new(),
        slots: json!([]),
        item,
    };
    let out = match done {
        Ok((equipped, revision)) => {
            let label = backend.tr(equipped["label"].as_str().unwrap_or(""));
            let slot = equipped["slot"].clone();
            if let Some(name) = equipped["name"].as_str().filter(|n| !n.is_empty()) {
                entry.name = item_title(backend, name, equipped["title"].as_str(), equipped["base"].as_str());
            }
            entry.rarity = equipped["rarity"].as_str().unwrap_or("").to_string();
            entry.raw = equipped["raw"].as_str().map(str::to_string);
            entry.slots = json!([{ "slot": slot, "label": label, "replacing": null, "stats": [] }]);
            Ok(json!({ "slot": slot, "label": label, "revision": revision }))
        }
        Err((code, e)) => {
            let e = backend.tr(&e);
            entry.error = Some(e.clone());
            Err((code, e))
        }
    };
    bridge.log(entry);
    if out.is_ok() {
        bridge.equips.send_modify(|n| *n += 1);
    }
    bridge.changed();
    out
}

fn equip_request(bridge: &Bridge, backend: &dyn Backend, body: &Value) -> Response {
    let realm = body["realm"].as_str().unwrap_or("pc").to_string();
    let mut item = body["item"].clone();
    if !item.is_object() {
        return Response::error("bad_request", "item is missing");
    }
    if is_tencent(&realm) {
        backend.english(&mut item);
    }
    let from = Origin {
        site: body["site"].as_str().unwrap_or("").to_string(),
        realm,
        id: id_text(&body["id"]).unwrap_or_default(),
        price: price_of(&body["price"]),
    };
    match equip(bridge, backend, item, body["slot"].as_str().unwrap_or(""), from) {
        Ok(mut v) => {
            v["ok"] = true.into();
            Response::json(200, v)
        }
        Err((code, e)) => Response::error(code, &e),
    }
}

/// PROTOCOL.md's crafts: what the crafting bench could add to `item` for the build (Path of Building's `bridge.crafts`),
/// its labels and lines in POBT's language. Not logged: nothing of the build changes.
fn crafts(backend: &dyn Backend, body: &Value) -> Response {
    let realm = body["realm"].as_str().unwrap_or("pc").to_string();
    let mut item = body["item"].clone();
    if !item.is_object() {
        return Response::error("bad_request", "item is missing");
    }
    if let Some((code, why)) = refuse(backend, &realm) {
        return Response::error(code, &why);
    }
    if is_tencent(&realm) {
        backend.english(&mut item);
    }
    let mut v = match answer(&backend.request("bridge.crafts", &json!({ "item": item }).to_string())) {
        Ok(v) if v.is_object() => v,
        Ok(_) => return Response::error("pob", "Path of Building answered nothing for this item"),
        Err(e) => {
            let (code, e) = failure(e);
            return Response::error(code, &backend.tr(&e));
        }
    };
    if let Some(label) = v["label"].as_str() {
        v["label"] = backend.tr(label).into();
    }
    if !v["crafts"].is_array() {
        v["crafts"] = json!([]);
    }
    for craft in v["crafts"].as_array_mut().into_iter().flatten() {
        for line in craft["lines"].as_array_mut().into_iter().flatten() {
            if let Some(text) = line.as_str() {
                *line = backend.tr(text).into();
            }
        }
        for key in ["dps", "ehp"] {
            if let Some(label) = craft[key]["label"].as_str() {
                craft[key]["label"] = backend.tr(label).into();
            }
        }
    }
    v["ok"] = true.into();
    Response::json(200, v)
}

// ===========
// POBT's page
// ===========

/// The extension's folder (`browser`, with its `manifest.json`), for the user to load in the browser: beside POBT in a
/// release (in a macOS bundle, its Resources), found as `trs::root` finds `trs`; the repository's in a development
/// run. With forward slashes; "" when there is none.
fn extension_dir() -> String {
    let is_extension = |d: &std::path::Path| d.join("manifest.json").is_file();
    let beside = std::env::current_exe().ok().and_then(|exe| {
        exe.ancestors().skip(1).take(6).flat_map(|d| [d.join("browser"), d.join("Resources").join("browser")]).find(|d| is_extension(d))
    });
    let found = beside.or_else(|| {
        if !cfg!(debug_assertions) {
            return None;
        }
        // This file's own path (ext/pobt-native/src/bridge.rs) leads to the repository, as `host::service::source`
        // finds the Lua: CARGO_MANIFEST_DIR may be a crate nsh generated elsewhere.
        let here = std::path::Path::new(file!());
        let here = if here.is_absolute() { here.to_path_buf() } else { std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(here) };
        let repo = here.ancestors().nth(4)?;
        Some(repo.join("browser")).filter(|d| is_extension(d))
    });
    found.map(|d| d.to_string_lossy().replace('\\', "/")).unwrap_or_default()
}


/// `Pob::bridge_info`.
pub fn info() -> String {
    let mut v: Value = serde_json::from_str(&BRIDGE.info()).unwrap_or_default();
    v["extensionDir"] = extension_dir().into();
    v.to_string()
}

/// Waits until `counter` is over `after` (text); its count as text.
async fn wait(counter: &watch::Sender<u64>, after: String) -> String {
    let after: u64 = after.parse().unwrap_or(0);
    let mut rx = counter.subscribe();
    match rx.wait_for(|n| *n > after).await {
        Ok(n) => n.to_string(),
        Err(_) => after.to_string(),
    }
}

/// `Pob::bridge_changed`.
pub async fn changed(after: String) -> String {
    wait(&BRIDGE.changes, after).await
}

/// `Pob::bridge_build_changed`.
pub async fn build_changed(after: String) -> String {
    wait(&BRIDGE.equips, after).await
}

/// Equips the logged item `seq` in `slot` ("" where `best` says), from POBT's page: `{ ok, slot, label, error }`.
fn equip_logged(bridge: &Bridge, backend: &dyn Backend, seq: &str, slot: &str) -> Value {
    let found = seq.parse::<u64>().ok().and_then(|seq| bridge.state.lock().unwrap().log.iter().find(|e| e.seq == seq).cloned());
    let Some(e) = found else {
        return json!({ "ok": false, "slot": null, "label": null, "error": "POBT no longer has this item" });
    };
    let from = Origin { site: e.site, realm: e.realm, id: e.id, price: e.price };
    match equip(bridge, backend, e.item, slot, from) {
        Ok(v) => json!({ "ok": true, "slot": v["slot"], "label": v["label"], "error": null }),
        Err((_, why)) => json!({ "ok": false, "slot": null, "label": null, "error": why }),
    }
}

/// `Pob::bridge_equip`: off the UI thread, as Path of Building answers in its own time.
pub async fn equip_from_page(seq: String, slot: String) -> String {
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _ = tx.send(equip_logged(&BRIDGE, &Live, &seq, &slot).to_string());
    });
    rx.await.unwrap_or_else(|_| json!({ "ok": false, "slot": null, "label": null, "error": "POBT stopped" }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A POBT whose Path of Building answers as a test says, and remembers what it was asked.
    struct Fake {
        ready: bool,
        calls: Mutex<Vec<(String, Value)>>,
        answer: Box<dyn Fn(&str, &Value) -> Value + Send + Sync>,
        /// Each realm's rates, as `prices` would give them: `(realm, league, chaos per divine, chaos per unit, source,
        /// at)`.
        rates: Mutex<Vec<(&'static str, Option<&'static str>, f64, Vec<(&'static str, f64)>, &'static str, u64)>>,
    }

    impl Fake {
        fn new(answer: impl Fn(&str, &Value) -> Value + Send + Sync + 'static) -> Self {
            Self { ready: true, calls: Mutex::default(), rates: Mutex::default(), answer: Box::new(answer) }
        }

        fn ops(&self) -> Vec<String> {
            self.calls.lock().unwrap().iter().map(|(op, _)| op.clone()).collect()
        }
    }

    impl Backend for Fake {
        fn status(&self) -> String {
            json!({ "state": if self.ready { "ready" } else { "idle" }, "error": "", "version": "2.50" }).to_string()
        }

        fn request(&self, op: &str, args: &str) -> String {
            let args: Value = serde_json::from_str(args).unwrap_or_default();
            self.calls.lock().unwrap().push((op.to_string(), args.clone()));
            (self.answer)(op, &args).to_string()
        }

        fn tr(&self, text: &str) -> String {
            match text {
                "Helmet" => "头部".into(),
                "Hubris Circlet" => "傲慢之冠".into(),
                "Full DPS" => "全部 DPS".into(),
                "Total Life" => "生命".into(),
                "Minion" => "召唤生物".into(),
                t => t.into(),
            }
        }

        fn language(&self) -> Option<String> {
            Some("zh-rCN".into())
        }

        fn game(&self) -> &'static str {
            "poe1"
        }

        fn english(&self, item: &mut Value) {
            item["typeLine"] = "Hubris Circlet".into();
        }

        fn price(&self, realm: &str, league: Option<&str>, currency: &str, amount: f64) -> Option<Priced> {
            let rates = self.rates.lock().unwrap();
            let (_, ours, divine, chaos, source, at) = rates.iter().find(|r| r.0 == realm)?;
            if ours.zip(league).is_some_and(|(o, l)| o != l) {
                return None;
            }
            let rate = chaos.iter().find(|(c, _)| *c == currency)?.1;
            Some(Priced { chaos: amount * rate, divine: amount * rate / divine, source: source.to_string(), at: *at })
        }
    }

    fn parse(raw: &str) -> Result<Option<Request>, Response> {
        read_request(&mut BufReader::new(raw.as_bytes()))
    }

    fn request(method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Request {
        let mut all = vec![("host".to_string(), "127.0.0.1:49270".to_string())];
        all.extend(headers.iter().map(|(n, v)| (n.to_string(), v.to_string())));
        Request { method: method.into(), path: path.into(), http10: false, headers: all, body: body.as_bytes().to_vec() }
    }

    fn client(method: &str, path: &str, body: &str) -> Request {
        request(method, path, &[("x-pobt-client", "POBT Trade/0.1.0")], body)
    }

    fn body(r: &Response) -> Value {
        serde_json::from_str(r.body.as_deref().unwrap_or("null")).unwrap()
    }

    #[test]
    fn reads_requests_one_after_another() {
        let raw = "POST /v1/evaluate?x=1 HTTP/1.1\r\nHost: 127.0.0.1:49270\r\nX-POBT-Client: a/1\r\nContent-Length: 2\r\n\r\n{}\
                   GET /v1/status HTTP/1.1\r\nConnection: close\r\n\r\n";
        let mut r = BufReader::new(raw.as_bytes());
        let a = read_request(&mut r).unwrap().unwrap();
        assert_eq!((a.method.as_str(), a.path.as_str(), a.body.as_slice()), ("POST", "/v1/evaluate", &b"{}"[..]));
        assert_eq!(a.header("x-pobt-client"), Some("a/1"));
        assert!(a.keep_alive());
        let b = read_request(&mut r).unwrap().unwrap();
        assert_eq!(b.path, "/v1/status");
        assert!(!b.keep_alive());
        assert!(read_request(&mut r).unwrap().is_none());
        assert!(!parse("GET / HTTP/1.0\r\n\r\n").unwrap().unwrap().keep_alive());
    }

    #[test]
    fn refuses_bad_requests() {
        let status = |raw: &str| parse(raw).unwrap_err().status;
        assert_eq!(status(&format!("POST /v1/evaluate HTTP/1.1\r\nContent-Length: {}\r\n\r\n", MAX_BODY + 1)), 413);
        assert_eq!(status("POST /v1/evaluate HTTP/1.1\r\nContent-Length: 10\r\n\r\n{}"), 400);
        assert_eq!(status("POST /v1/evaluate HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n"), 400);
        assert_eq!(status("GET /v1/status HTTP/2\r\n\r\n"), 400);
        assert_eq!(status("hello\r\n\r\n"), 400);
        assert_eq!(status(&format!("GET /{} HTTP/1.1\r\n\r\n", "a".repeat(MAX_HEAD as usize))), 400);
    }

    #[test]
    fn writes_responses() {
        let mut out = Vec::new();
        let mut r = Response::json(200, json!({ "a": 1 }));
        r.origin = Some("chrome-extension://abc".into());
        write_response(&mut out, &r, true).unwrap();
        let text = String::from_utf8(out).unwrap();
        assert!(text.starts_with("HTTP/1.1 200 OK\r\n"), "{text}");
        assert!(text.contains("Access-Control-Allow-Origin: chrome-extension://abc\r\n"));
        assert!(text.contains("Content-Length: 7\r\nConnection: keep-alive\r\n\r\n{\"a\":1}"), "{text}");
    }

    #[test]
    fn answers_extensions_only() {
        let (bridge, fake) = (Bridge::new(), Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        // no X-POBT-Client: refused, a plain form or image cannot set it
        let r = handle(&bridge, &fake, &request("GET", "/v1/status", &[], ""));
        assert_eq!(r.status, 403);
        // a web page's origin: refused, even with the header
        let r = handle(&bridge, &fake, &request("GET", "/v1/status", &[("x-pobt-client", "x/1"), ("origin", "https://evil.example")], ""));
        assert_eq!((r.status, r.origin.as_deref()), (403, None));
        // a name resolving here (DNS rebinding): refused
        let mut rebound = client("GET", "/v1/status", "");
        rebound.headers[0].1 = "evil.example:49270".into();
        assert_eq!(handle(&bridge, &fake, &rebound).status, 403);
        // the extension's pages, and its background worker (no origin)
        for origin in ["chrome-extension://abcdef", "moz-extension://1234-5678"] {
            let r = handle(&bridge, &fake, &request("GET", "/v1/status", &[("x-pobt-client", "x/1"), ("origin", origin)], ""));
            assert_eq!((r.status, r.origin.as_deref()), (200, Some(origin)));
        }
        let r = handle(&bridge, &fake, &client("GET", "/v1/status", ""));
        assert_eq!((r.status, r.origin), (200, None));
        assert!(!extension_origin("chrome-extension://"));
        assert!(local_host("localhost") && local_host("127.0.0.1:49270") && !local_host("127.0.0.1.evil.example"));
        // a preflight carries no X-POBT-Client; it is answered with what may follow
        let r = handle(&bridge, &fake, &request("OPTIONS", "/v1/evaluate", &[("origin", "chrome-extension://abc")], ""));
        assert_eq!((r.status, r.preflight, r.origin.as_deref()), (204, true, Some("chrome-extension://abc")));
        let r = handle(&bridge, &fake, &request("OPTIONS", "/v1/evaluate", &[("origin", "https://evil.example")], ""));
        assert_eq!(r.status, 403);
        // the client is remembered
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        assert_eq!(info["client"], "POBT Trade/0.1.0");
        assert!(info["lastSeen"].is_u64());
    }

    #[test]
    fn routes() {
        let (bridge, fake) = (Bridge::new(), Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        assert_eq!(handle(&bridge, &fake, &client("GET", "/v2/status", "")).status, 404);
        assert_eq!(handle(&bridge, &fake, &client("GET", "/v1/evaluate", "")).status, 404);
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/status", "")).status, 404);
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/evaluate", "[1]")).status, 400);
        let many = json!({ "items": vec![json!({ "id": "a", "item": {} }); MAX_ITEMS + 1] }).to_string();
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/evaluate", &many)).status, 413);
        assert!(fake.ops().is_empty());
    }

    #[test]
    fn answers_crafts() {
        let bridge = Bridge::new();
        let fake = Fake::new(|op, args| {
            assert_eq!(op, "bridge.crafts");
            // a Tencent item reaches Path of Building in English
            assert_eq!(args["item"]["typeLine"], "Hubris Circlet");
            json!({ "ok": {
                "slot": "Helmet", "label": "Helmet", "stat": "dps", "flags": ["fractured"], "craftable": true,
                "used": { "prefix": 2, "suffix": 3 }, "limit": { "prefix": 3, "suffix": 3 },
                "crafts": [{ "lines": ["+25 to maximum Life"], "affix": "prefix",
                    "dps": { "stat": "FullDPS", "label": "Full DPS", "diff": 10.0, "percent": 1.5, "better": true }, "ehp": null }],
            } })
        });
        let v = body(&handle(&bridge, &fake, &client("POST", "/v1/crafts", &json!({ "realm": "tencent", "item": { "typeLine": "傲慢之冠" } }).to_string())));
        assert_eq!((v["ok"].as_bool(), v["label"].as_str()), (Some(true), Some("头部")));
        assert_eq!(v["crafts"][0]["dps"]["label"], "全部 DPS");
        assert_eq!(v["crafts"][0]["lines"], json!(["+25 to maximum Life"]));
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/crafts", "{}")).status, 400);
        assert_eq!(handle(&bridge, &fake, &client("GET", "/v1/crafts", "")).status, 404);
        // nothing of the build changes, so nothing is logged
        assert!(bridge.state.lock().unwrap().log.is_empty());
    }

    #[test]
    fn reports_status() {
        let bridge = Bridge::new();
        let fake = Fake::new(|op, _| {
            assert_eq!(op, "bridge.status");
            json!({ "ok": { "ready": true, "build": { "name": "RF", "className": "Marauder", "ascendClassName": "Chieftain", "level": 94, "revision": 412 } } })
        });
        let v = body(&handle(&bridge, &fake, &client("GET", "/v1/status", "")));
        assert_eq!((v["app"].as_str(), v["protocol"].as_u64(), v["language"].as_str()), (Some("POBT"), Some(1), Some("zh-rCN")));
        assert_eq!(v["ready"], true);
        assert_eq!((v["build"]["game"].as_str(), v["build"]["level"].as_u64()), (Some("poe1"), Some(94)));
        // no build open in the build editor
        let fake = Fake::new(|_, _| json!({ "ok": { "ready": false } }));
        let v = body(&handle(&bridge, &fake, &client("GET", "/v1/status", "")));
        assert_eq!((v["ready"].as_bool(), v["build"].is_null()), (Some(false), true));
        // no Path of Building: not asked
        let mut fake = Fake::new(|_, _| unreachable!());
        fake.ready = false;
        let v = body(&handle(&bridge, &fake, &client("GET", "/v1/status", "")));
        assert_eq!(v["ready"], false);
    }

    /// Path of Building as the bridge asks it: a build open (at revision 412), and `result` of each item it is given
    /// (with its id), one at a time.
    fn pob(result: impl Fn(&Value) -> Value + Send + Sync + 'static) -> impl Fn(&str, &Value) -> Value + Send + Sync + 'static {
        move |op, args| match op {
            "bridge.status" => json!({ "ok": { "ready": true, "build": { "name": "RF", "revision": 412 } } }),
            "bridge.evaluate" => {
                let items = args["items"].as_array().unwrap();
                assert_eq!(items.len(), 1, "one item at a time");
                let mut r = result(&items[0]);
                r["id"] = items[0]["id"].clone();
                json!({ "ok": { "revision": 412, "results": [r] } })
            }
            _ => unreachable!("{op}"),
        }
    }

    /// Path of Building's result of the listing "a" (a rare helmet), and of any other (an item it cannot read).
    fn evaluated(item: &Value) -> Value {
        let results = canned();
        if item["id"] == "a" { results[0].clone() } else { results[1].clone() }
    }

    fn canned() -> Vec<Value> {
        let stat = |stat: &str, label: &str, diff: f64| json!({ "stat": stat, "label": label, "diff": diff, "percent": 4.2, "better": diff > 0.0 });
        vec![
            json!({
                "id": "a", "ok": true, "name": "Doom Loop, Hubris Circlet", "title": "Doom Loop", "base": "Hubris Circlet", "rarity": "RARE",
                "raw": "Rarity: RARE
Doom Loop
Hubris Circlet",
                "slots": [{ "slot": "Helmet", "label": "Helmet", "replacing": "Blight Crown, Hubris Circlet", "replacingTitle": "Blight Crown", "replacingBase": "Hubris Circlet", "stats": [
                    stat("FullDPS", "Full DPS", 125000.5),
                    { "stat": "MinionLife", "label": "Total Life", "minion": true, "diff": 10, "percent": null, "better": true },
                ] }],
                "best": { "slot": "Helmet", "label": "Helmet", "dps": stat("FullDPS", "Full DPS", 125000.5), "ehp": null, "life": stat("Life", "Total Life", -45.0), "es": null },
                "brief": ["^x8888FF+45 to maximum Life", "^x8888FF+30% to Cold Resistance"],
            }),
            json!({ "id": "b", "ok": false, "error": "Path of Building does not know this item's base" }),
        ]
    }

    #[test]
    fn evaluates_tencent_items_and_keeps_them() {
        let bridge = Bridge::new();
        let fake = Fake::new(pob(evaluated));
        let req = json!({ "realm": "tencent", "site": "poe.game.qq.com", "search": { "id": "Ab3_x", "page": 2, "other": 1 }, "items": [
            { "id": "a", "item": { "name": "末日 圆环", "typeLine": "傲慢之冠", "frameType": 2 }, "price": { "type": "~b/o", "amount": 5, "currency": "divine" } },
            { "id": "b", "item": { "name": "", "typeLine": "某物" } },
        ] });
        let r = handle(&bridge, &fake, &client("POST", "/v1/evaluate", &req.to_string()));
        assert_eq!(r.status, 200, "{:?}", r.body);
        let v = body(&r);
        // the items went to Path of Building in English, one by one, after asking which build is open
        assert_eq!(fake.ops(), ["bridge.status", "bridge.evaluate", "bridge.evaluate"]);
        let sent = |i: usize| fake.calls.lock().unwrap()[i].1["items"][0].clone();
        assert_eq!(sent(1)["item"]["typeLine"], "Hubris Circlet");
        assert_eq!(sent(2)["id"], "b");
        // labels in POBT's language; a minion's stat says so
        assert_eq!(v["revision"], 412);
        let a = &v["results"][0];
        assert_eq!(a["slots"][0]["label"], "头部");
        // names as the Items page shows them: a rare's own name and its base, each translated; POB's parts of them gone
        assert_eq!((a["name"].as_str(), a["slots"][0]["replacing"].as_str()), (Some("Doom Loop, 傲慢之冠"), Some("Blight Crown, 傲慢之冠")));
        for key in ["title", "base", "raw", "brief"] {
            assert!(a.get(key).is_none(), "{key}");
        }
        assert!(a["slots"][0].get("replacingTitle").is_none() && a["slots"][0].get("replacingBase").is_none());
        assert_eq!(a["slots"][0]["stats"][0]["label"], "全部 DPS");
        assert_eq!(a["slots"][0]["stats"][1]["label"], "召唤生物: 生命");
        assert_eq!((a["best"]["label"].as_str(), a["best"]["life"]["label"].as_str()), (Some("头部"), Some("生命")));
        assert_eq!(v["results"][1]["ok"], false);
        // both kept, newest first, with the site and price they came with
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        let log = info["log"].as_array().unwrap();
        assert_eq!(log.len(), 2);
        assert_eq!((log[0]["id"].as_str(), log[0]["ok"].as_bool(), log[0]["name"].as_str()), (Some("b"), Some(false), Some("Hubris Circlet")));
        assert_eq!(log[0]["error"], "Path of Building does not know this item's base");
        assert_eq!((log[1]["kind"].as_str(), log[1]["site"].as_str(), log[1]["realm"].as_str()), (Some("evaluate"), Some("poe.game.qq.com"), Some("tencent")));
        assert_eq!((log[1]["price"]["currency"].as_str(), log[1]["price"]["type"].as_str()), (Some("divine"), Some("~b/o")));
        assert_eq!(log[1]["best"]["slot"], "Helmet");
        // the item's text as POB made it, for its tooltip; none for one POB did not read
        assert_eq!((log[1]["raw"].as_str(), log[0]["raw"].is_null()), (Some("Rarity: RARE
Doom Loop
Hubris Circlet"), true));
        assert_eq!(log[1]["name"], "Doom Loop, 傲慢之冠");
        // what tells it apart, as POB's tooltip has it; none for one POB did not read
        assert_eq!(log[1]["brief"], json!(["^x8888FF+45 to maximum Life", "^x8888FF+30% to Cold Resistance"]));
        assert_eq!(log[0]["brief"], json!([]));
        // done, or failed; the search they came from (what it says of one, only)
        assert_eq!((log[1]["state"].as_str(), log[0]["state"].as_str()), (Some("done"), Some("error")));
        assert_eq!((log[0]["search"].clone(), log[1]["search"].clone()), (json!({ "id": "Ab3_x", "page": 2 }), json!({ "id": "Ab3_x", "page": 2 })));
        assert!(info["busy"].is_null());
        // the client first seen; both items listed; each done; the evaluation over
        assert_eq!(*bridge.changes.borrow(), 5);
    }

    #[test]
    fn errors_of_path_of_building() {
        let bridge = Bridge::new();
        let fake = Fake::new(|_, _| json!({ "err": "pobt/service/bridge.lua:265: no build is open in POBT\nstack traceback:\n\t[C]: in function 'assert'" }));
        let r = handle(&bridge, &fake, &client("POST", "/v1/evaluate", r#"{"realm":"pc","items":[]}"#));
        assert_eq!((r.status, body(&r)["error"].as_str(), body(&r)["code"].as_str()), (409, Some(NO_BUILD), Some("no_build")));
        let mut fake = Fake::new(|_, _| unreachable!());
        fake.ready = false;
        let r = handle(&bridge, &fake, &client("POST", "/v1/equip", r#"{"realm":"pc","item":{}}"#));
        assert_eq!((r.status, body(&r)["code"].as_str()), (409, Some("no_build")));
        // Path of Building failing: its message
        let fake = Fake::new(|_, _| json!({ "err": "pobt/service/bridge.lua:300: this item fits no slot of the build\nstack traceback:" }));
        let r = handle(&bridge, &fake, &client("POST", "/v1/equip", r#"{"realm":"pc","item":{}}"#));
        assert_eq!((r.status, body(&r)["code"].as_str(), body(&r)["error"].as_str()), (500, Some("pob"), Some("this item fits no slot of the build")));
        // the other game's items: not asked; every /trade2 realm is PoE2's
        let fake = Fake::new(|_, _| unreachable!());
        for realm in ["poe2", "tencent-poe2", "garena-poe2", "kakao-poe2"] {
            let r = handle(&bridge, &fake, &client("POST", "/v1/evaluate", &json!({ "realm": realm, "items": [] }).to_string()));
            assert_eq!((r.status, body(&r)["code"].as_str()), (409, Some("wrong_game")), "{realm}");
        }
        let r = handle(&bridge, &fake, &client("POST", "/v1/equip", r#"{"realm":"poe2","item":{}}"#));
        assert_eq!(body(&r)["code"], "wrong_game");
        // the codes the other refusals carry
        assert_eq!(body(&handle(&bridge, &fake, &request("GET", "/v1/status", &[], "")))["code"], "forbidden");
        assert_eq!(body(&handle(&bridge, &fake, &client("GET", "/nope", "")))["code"], "not_found");
        assert_eq!(body(&handle(&bridge, &fake, &client("POST", "/v1/equip", "{}")))["code"], "bad_request");
        assert_eq!(parse(&format!("POST / HTTP/1.1\r\nContent-Length: {}\r\n\r\n", MAX_BODY + 1)).unwrap_err().body.unwrap(), r#"{"code":"too_large","error":"the body is over 4 MiB"}"#);
        assert_eq!(clean_error("[string \"x\"]:3: a: b"), "a: b");
        assert_eq!(clean_error("plain"), "plain");
    }

    #[test]
    fn tells_the_market_chosen() {
        let (bridge, fake) = (Bridge::new(), Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        set_market(r#"{"poe1":"tencent","poe2":"poe2"}"#);
        // the realm of the game POB plays (the fake's is PoE1)
        assert_eq!(body(&handle(&bridge, &fake, &client("GET", "/v1/status", "")))["realm"], "tencent");
    }

    #[test]
    fn equips_and_tells_the_editor() {
        let bridge = Bridge::new();
        let fake = Fake::new(|op, args| match op {
            "bridge.status" | "bridge.evaluate" => pob(evaluated)(op, args),
            "bridge.equip" => {
                let slot = args["slot"].as_str().filter(|s| !s.is_empty()).unwrap_or("Helmet");
                json!({ "ok": { "slot": slot, "label": slot, "id": 7, "name": "Doom Loop, Hubris Circlet", "rarity": "RARE" } })
            }
            "settle" => json!({ "ok": { "revision": 413 } }),
            _ => unreachable!("{op}"),
        });
        let r = handle(&bridge, &fake, &client("POST", "/v1/equip", r#"{"realm":"pc","item":{"name":"Doom Loop","typeLine":"Hubris Circlet"}}"#));
        assert_eq!(r.status, 200, "{:?}", r.body);
        let v = body(&r);
        assert_eq!((v["ok"].as_bool(), v["slot"].as_str(), v["label"].as_str(), v["revision"].as_u64()), (Some(true), Some("Helmet"), Some("头部"), Some(413)));
        assert_eq!(fake.ops(), ["bridge.equip", "settle"]);
        assert_eq!(*bridge.equips.borrow(), 1);

        // from POBT's page: an item the extension sent, by its place in the log
        handle(&bridge, &fake, &client("POST", "/v1/evaluate", r#"{"realm":"pc","items":[{"id":"a","item":{"name":"x"}}]}"#));
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        let seq = info["log"][0]["seq"].as_u64().unwrap();
        let v = equip_logged(&bridge, &fake, &seq.to_string(), "Ring 2");
        assert_eq!((v["ok"].as_bool(), v["slot"].as_str()), (Some(true), Some("Ring 2")));
        assert_eq!(fake.calls.lock().unwrap().iter().rev().nth(1).unwrap().1["item"]["name"], "x");
        assert_eq!(*bridge.equips.borrow(), 2);
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        assert_eq!((info["log"][0]["kind"].as_str(), info["log"][0]["slots"][0]["slot"].as_str()), (Some("equip"), Some("Ring 2")));
        assert_eq!(equip_logged(&bridge, &fake, "9999", "")["ok"], false);
    }

    /// Each item is in the log at once, pending, and filled in as Path of Building is done with it, `busy` counting; an
    /// item asked about again while the build is unchanged is not asked of POB again.
    #[test]
    fn evaluates_item_by_item() {
        let bridge = std::sync::Arc::new(Bridge::new());
        let watched = bridge.clone();
        let revision = std::sync::Arc::new(Mutex::new(412));
        let current = revision.clone();
        let fake = Fake::new(move |op, args| {
            if op == "bridge.status" {
                return json!({ "ok": { "ready": true, "build": { "name": "RF", "revision": *current.lock().unwrap() } } });
            }
            // while the second is tried: the first done, the second waiting, and how far it is
            let info: Value = serde_json::from_str(&watched.info()).unwrap();
            if args["items"][0]["id"] == "b" {
                let log = info["log"].as_array().unwrap();
                assert_eq!((log[0]["id"].as_str(), log[0]["state"].as_str()), (Some("b"), Some("pending")));
                assert_eq!((log[0]["ok"].as_bool(), log[0]["best"].is_null()), (Some(false), true));
                assert_eq!((log[1]["id"].as_str(), log[1]["state"].as_str()), (Some("a"), Some("done")));
                assert_eq!(info["busy"], json!({ "site": "www.pathofexile.com", "realm": "pc", "total": 2, "done": 1, "search": { "id": "q1" } }));
            }
            pob(evaluated)(op, args)
        });
        let req = json!({ "realm": "pc", "site": "www.pathofexile.com", "search": { "id": "q1" }, "items": [
            { "id": "a", "item": { "name": "x" } },
            { "id": "b", "item": { "name": "y" } },
        ] })
        .to_string();
        let evaluations = || fake.ops().iter().filter(|op| *op == "bridge.evaluate").count();
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/evaluate", &req)).status, 200);
        assert_eq!(evaluations(), 2);
        // the same listings again: from what POB answered, listed again
        let v = body(&handle(&bridge, &fake, &client("POST", "/v1/evaluate", &req)));
        assert_eq!(evaluations(), 2);
        assert_eq!((v["results"][0]["name"].as_str(), v["results"][1]["ok"].as_bool()), (Some("Doom Loop, 傲慢之冠"), Some(false)));
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        assert_eq!(info["log"].as_array().unwrap().len(), 4);
        // another item under the same listing, or the build changed: asked again
        let other = req.replace(r#""name":"y""#, r#""name":"z""#);
        handle(&bridge, &fake, &client("POST", "/v1/evaluate", &other));
        assert_eq!(evaluations(), 3);
        *revision.lock().unwrap() = 413;
        handle(&bridge, &fake, &client("POST", "/v1/evaluate", &req));
        assert_eq!(evaluations(), 5);
        // nothing asked: nothing listed
        let before = info["log"].as_array().unwrap().len();
        let none = body(&handle(&bridge, &fake, &client("POST", "/v1/evaluate", r#"{"realm":"pc","items":[]}"#)));
        assert_eq!((none["results"].clone(), none["revision"].as_u64()), (json!([]), Some(413)));
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        assert_eq!(info["log"].as_array().unwrap().len(), before + 4);
        assert!(info["busy"].is_null());
    }

    /// Path of Building gone while the items are tried: those not tried yet fail with the same, and so does the request.
    #[test]
    fn stops_when_path_of_building_does() {
        let bridge = Bridge::new();
        let fake = Fake::new(|op, args| match op {
            "bridge.evaluate" if args["items"][0]["id"] == "b" => json!({ "err": "Path of Building stopped" }),
            _ => pob(evaluated)(op, args),
        });
        let req = json!({ "realm": "pc", "items": [{ "id": "a", "item": {} }, { "id": "b", "item": {} }, { "id": "c", "item": {} }] });
        let r = handle(&bridge, &fake, &client("POST", "/v1/evaluate", &req.to_string()));
        assert_eq!((r.status, body(&r)["code"].as_str()), (409, Some("no_build")));
        assert_eq!(fake.ops().iter().filter(|op| *op == "bridge.evaluate").count(), 2);
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        let states: Vec<_> = info["log"].as_array().unwrap().iter().map(|e| (e["id"].as_str().unwrap().to_string(), e["state"].as_str().unwrap().to_string())).collect();
        assert_eq!(states, [("c".into(), "error".into()), ("b".into(), "error".into()), ("a".into(), "done".into())] as [(String, String); 3]);
        assert!(info["busy"].is_null());
    }

    #[test]
    fn keeps_the_last_200() {
        let bridge = Bridge::new();
        let fake = Fake::new(pob(|_| json!({ "ok": false, "error": "x" })));
        let items: Vec<Value> = (0..MAX_ITEMS).map(|i| json!({ "id": i, "item": {} })).collect();
        for _ in 0..3 {
            handle(&bridge, &fake, &client("POST", "/v1/evaluate", &json!({ "items": items }).to_string()));
        }
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        let log = info["log"].as_array().unwrap();
        assert_eq!(log.len(), LOG_LEN);
        assert_eq!((log[0]["seq"].as_u64(), log[0]["id"].as_str()), (Some(300), Some("99")));
    }

    /// A development run finds the repository's extension, with its manifest: POBT Pro's build has it (`browser/`);
    /// POBT's own repository has none, and says so ("").
    #[test]
    fn finds_the_extension() {
        let info: Value = serde_json::from_str(&info()).unwrap();
        let dir = info["extensionDir"].as_str().unwrap();
        if dir.is_empty() {
            eprintln!("no browser/ beside this checkout: skipped");
            return;
        }
        assert!(dir.ends_with("/browser") && !dir.contains('\\'), "{dir}");
        assert!(std::path::Path::new(dir).join("manifest.json").is_file());
    }

    /// A listing's price at its own realm's rates, and what each divine of it buys; never a guess.
    #[test]
    fn values_listings_at_their_realms_rates() {
        let bridge = Bridge::new();
        let fake = Fake::new(pob(|_| canned()[0].clone()));
        let ask = |realm: &str, items: Value| body(&handle(&bridge, &fake, &client("POST", "/v1/evaluate", &json!({ "realm": realm, "items": items }).to_string())));
        let listing = |id: &str, league: &str, amount: f64, currency: &str| {
            json!({ "id": id, "item": { "name": "x", "league": league }, "price": { "type": "~price", "amount": amount, "currency": currency } })
        };
        // no rates for the realm: no value
        let v = ask("pc", json!([listing("a", "Covens", 2.0, "divine")]));
        for key in ["priceChaos", "priceDivine", "priceSource", "ratesAt"] {
            assert!(v["results"][0][key].is_null(), "{key}");
        }
        assert!(v["results"][0]["best"]["dps"].get("perDivine").is_none());

        fake.rates.lock().unwrap().push(("pc", Some("Covens"), 200.0, vec![("chaos", 1.0), ("divine", 200.0), ("exalted", 10.0)], "poe.ninja", 1764662400000));
        let v = ask(
            "pc",
            json!([
                listing("div", "Covens", 2.0, "divine"),
                listing("ex", "Covens", 5.0, "exalted"),
                listing("odd", "Covens", 1.0, "mirror-shard"),
                listing("std", "Standard", 1.0, "divine"),
                { "id": "free", "item": { "name": "x" } },
            ]),
        );
        let r = &v["results"];
        assert_eq!((r[0]["priceChaos"].as_f64(), r[0]["priceDivine"].as_f64()), (Some(400.0), Some(2.0)));
        assert_eq!((r[0]["priceSource"].as_str(), r[0]["ratesAt"].as_u64()), (Some("poe.ninja"), Some(1764662400000)));
        // dps changes by 125000.5 for 2 divines
        assert_eq!(r[0]["best"]["dps"]["perDivine"].as_f64(), Some(62500.25));
        assert_eq!(r[0]["best"]["life"]["perDivine"].as_f64(), Some(-22.5));
        assert!(r[0]["best"]["ehp"].is_null());
        assert_eq!((r[1]["priceChaos"].as_f64(), r[1]["priceDivine"].as_f64()), (Some(50.0), Some(0.25)));
        // a currency the market does not price, another league, no price: unknown
        for i in 2..5 {
            assert!(r[i]["priceChaos"].is_null() && r[i]["priceDivine"].is_null(), "{}", r[i]);
            assert!(r[i]["best"]["dps"].get("perDivine").is_none());
        }
        // another realm: never at the PC's rates; at its own once it has them (any league when they name none)
        let v = ask("tencent", json!([listing("t", "S28", 2.0, "divine")]));
        assert!(v["results"][0]["priceDivine"].is_null() && v["results"][0]["priceSource"].is_null());
        fake.rates.lock().unwrap().push(("tencent", None, 50.0, vec![("chaos", 1.0), ("divine", 50.0)], "tencent-trade", 1764662500000));
        let v = ask("tencent", json!([listing("t", "S28", 2.0, "divine")]));
        let t = &v["results"][0];
        assert_eq!((t["priceChaos"].as_f64(), t["priceDivine"].as_f64(), t["priceSource"].as_str()), (Some(100.0), Some(2.0), Some("tencent-trade")));
        assert_eq!(t["ratesAt"].as_u64(), Some(1764662500000));
        // kept in the log
        let info: Value = serde_json::from_str(&bridge.info()).unwrap();
        let div = info["log"].as_array().unwrap().iter().find(|e| e["id"] == "div").unwrap();
        assert_eq!((div["priceChaos"].as_f64(), div["best"]["dps"]["perDivine"].as_f64()), (Some(400.0), Some(62500.25)));
        assert_eq!((div["priceSource"].as_str(), div["ratesAt"].as_u64()), (Some("poe.ninja"), Some(1764662400000)));
        // the item's league goes along; a price of no amount is not asked about
        fake.rates.lock().unwrap().clear();
        fake.rates.lock().unwrap().push(("pc", Some("Covens"), 200.0, vec![("divine", 200.0)], "poe.ninja", 1));
        let v = ask("pc", json!([listing("z", "Covens", 0.0, "divine"), listing("s", "Standard", 1.0, "divine")]));
        assert!(v["results"][0]["priceChaos"].is_null() && v["results"][1]["priceChaos"].is_null());
    }

    /// A port nothing listens on.
    fn free_port() -> u16 {
        TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
    }

    fn info_of(bridge: &Bridge) -> Value {
        serde_json::from_str(&bridge.info()).unwrap()
    }

    /// Another program on a port of its own: it answers each request (its method and path) with the raw HTTP `answer`
    /// gives, and keeps what it was asked.
    fn stand_in(answer: fn(&str, &str) -> String) -> (u16, std::sync::Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let asked = std::sync::Arc::new(Mutex::new(Vec::new()));
        let kept = asked.clone();
        std::thread::spawn(move || {
            for mut s in listener.incoming().flatten() {
                let mut lines = BufReader::new(s.try_clone().unwrap()).lines();
                let start = lines.next().and_then(Result::ok).unwrap_or_default();
                while lines.next().and_then(Result::ok).is_some_and(|l| !l.is_empty()) {}
                let mut parts = start.split(' ');
                let (method, path) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
                kept.lock().unwrap().push(format!("{method} {path}"));
                let _ = s.write_all(answer(method, path).as_bytes());
            }
        });
        (port, asked)
    }

    #[test]
    fn another_pobt_takes_the_port_over() {
        static A: LazyLock<Bridge> = LazyLock::new(Bridge::new);
        static B: LazyLock<Bridge> = LazyLock::new(Bridge::new);
        static F: LazyLock<Fake> = LazyLock::new(|| Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        let port = free_port();
        assert!(listen(&A, &*F, port));
        // the second cannot listen: the port is taken, by this program
        assert!(!listen(&B, &*F, port));
        let b = info_of(&B);
        assert_eq!((b["listening"].as_bool(), b["port"].as_u64(), b["holder"]["kind"].as_str()), (Some(false), Some(port as u64), Some("unknown")));
        assert!(b["error"].as_str().unwrap().starts_with(&format!("127.0.0.1:{port}: ")), "{b}");
        // it takes it over: the first gave it up, and says so
        assert!(take_over(&B, &*F, port));
        let (a, b) = (info_of(&A), info_of(&B));
        assert_eq!((b["listening"].as_bool(), b["released"].as_bool(), b["error"].as_str()), (Some(true), Some(false), Some("")));
        assert!(b["holder"].is_null());
        assert_eq!((a["listening"].as_bool(), a["released"].as_bool()), (Some(false), Some(true)));
        // the second answers on the port now
        let (status, body) = ask(port, "GET", "/v1/status").unwrap();
        assert_eq!(status, 200, "{body}");
        // and the first takes it back
        assert!(take_over(&A, &*F, port));
        assert_eq!((info_of(&A)["listening"].as_bool(), info_of(&B)["released"].as_bool()), (Some(true), Some(true)));
        assert!(take_over(&A, &*F, port), "listening already");
    }

    #[test]
    fn leaves_an_older_pobt_alone() {
        static B: LazyLock<Bridge> = LazyLock::new(Bridge::new);
        static F: LazyLock<Fake> = LazyLock::new(|| Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        // POBT 0.8.0: a status, and no /v1/release
        let (port, asked) = stand_in(|_, path| {
            let (status, body) = if path == "/v1/status" { ("200 OK", r#"{"app":"POBT","version":"0.8.0","protocol":1}"#) } else { ("404 Not Found", r#"{"code":"not_found"}"#) };
            format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
        });
        assert!(!take_over(&B, &*F, port));
        let holder = &info_of(&B)["holder"];
        assert_eq!((holder["kind"].as_str(), holder["version"].as_str()), (Some("old"), Some("0.8.0")));
        assert_eq!(*asked.lock().unwrap(), ["GET /v1/status", "POST /v1/release"]);
        // still there, and still holding the port
        assert!(TcpStream::connect(("127.0.0.1", port)).is_ok());
        // what was found out stays when trying again
        assert!(!listen(&B, &*F, port));
        assert_eq!(info_of(&B)["holder"]["kind"], "old");
    }

    #[test]
    fn leaves_another_program_alone() {
        static B: LazyLock<Bridge> = LazyLock::new(Bridge::new);
        static F: LazyLock<Fake> = LazyLock::new(|| Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        let (port, asked) = stand_in(|_, _| "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".into());
        assert!(!take_over(&B, &*F, port));
        let holder = info_of(&B)["holder"].clone();
        assert_eq!(holder["kind"], "other");
        // asked what it is, never to give the port up
        assert_eq!(*asked.lock().unwrap(), ["GET /v1/status"]);
        // the program holding it, by name: this test's own
        if cfg!(windows) {
            let exe = std::env::current_exe().unwrap();
            assert_eq!(holder["process"].as_str(), exe.file_name().and_then(|n| n.to_str()), "{holder}");
        }
        // one that gives no HTTP answer at all
        let silent = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = silent.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for s in silent.incoming().flatten() {
                drop(s);
            }
        });
        assert!(!take_over(&B, &*F, port));
        assert_eq!(info_of(&B)["holder"]["kind"], "other");
    }

    #[test]
    fn gives_the_port_up_to_pobt_only() {
        let (bridge, fake) = (Bridge::new(), Fake::new(|_, _| json!({ "ok": { "ready": false } })));
        // nothing to wake on the user's own port
        bridge.state.lock().unwrap().port = free_port();
        bridge.state.lock().unwrap().listening = true;
        // POBT's own identity: no Path of Building asked, the extension not counted as seen
        let v = body(&handle(&bridge, &fake, &request("GET", "/v1/status", &[("x-pobt-app", "0.9.0")], "")));
        assert_eq!((v["app"].as_str(), v["protocol"].as_u64()), (Some("POBT"), Some(1)));
        assert!(fake.ops().is_empty() && info_of(&bridge)["client"].is_null());
        // the extension's header is not POBT's
        assert_eq!(handle(&bridge, &fake, &client("POST", "/v1/release", "")).status, 403);
        assert_eq!(handle(&bridge, &fake, &request("POST", "/v1/release", &[], "")).status, 403);
        // POBT's, from a page or the extension (an Origin): refused
        for origin in ["https://evil.example", "chrome-extension://abc"] {
            let r = handle(&bridge, &fake, &request("POST", "/v1/release", &[("x-pobt-app", "0.9.0"), ("origin", origin)], ""));
            assert_eq!(r.status, 403, "{origin}");
        }
        // a name resolving here: refused
        let mut rebound = request("POST", "/v1/release", &[("x-pobt-app", "0.9.0")], "");
        rebound.headers[0].1 = "evil.example:49270".into();
        assert_eq!(handle(&bridge, &fake, &rebound).status, 403);
        assert_eq!(handle(&bridge, &fake, &request("GET", "/v1/release", &[("x-pobt-app", "0.9.0")], "")).status, 404);
        assert_eq!(info_of(&bridge)["listening"], true);
        // another POBT
        let r = handle(&bridge, &fake, &request("POST", "/v1/release", &[("x-pobt-app", "0.9.0")], ""));
        assert_eq!(r.status, 200);
        let info = info_of(&bridge);
        assert_eq!((info["listening"].as_bool(), info["released"].as_bool()), (Some(false), Some(true)));
    }

    /// The server over a real socket, on a port of its own.
    #[test]
    fn serves_over_tcp() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            static B: LazyLock<Bridge> = LazyLock::new(Bridge::new);
            static F: LazyLock<Fake> = LazyLock::new(|| Fake::new(|_, _| json!({ "ok": { "ready": false } })));
            for s in listener.incoming().flatten() {
                serve(&B, &*F, s);
            }
        });
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let req = format!("GET /v1/status HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-POBT-Client: t/1\r\n\r\n");
        s.write_all(format!("{req}{}", req.replace("\r\n\r\n", "\r\nConnection: close\r\n\r\n")).as_bytes()).unwrap();
        let mut text = String::new();
        s.read_to_string(&mut text).unwrap();
        assert_eq!(text.matches("HTTP/1.1 200 OK").count(), 2, "{text}");
        assert!(text.contains("\"app\":\"POBT\""));
    }
}
