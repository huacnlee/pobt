//! POBT as an MCP server (the Model Context Protocol, Streamable HTTP at `http://127.0.0.1:49271/mcp`), for an AI agent
//! on the user's machine (Claude Code, Codex, Cursor, ...): the build open in POBT's build editor, read and changed
//! with Path of Building's own calculations (`host::service`, the same POB with no window), the builds folder kept,
//! and characters imported from an account (`account.rs`). Every change shows in the editor at once (`changed`), as
//! the user's own would. On from the start unless turned off in its guide (`Settings::mcp`, `src/McpDialog.tsx`), it
//! listens on 127.0.0.1 only and answers no web page (an `Origin` other than the machine's own is refused).
//!
//! The server keeps no session: each JSON-RPC message is answered on its own, as JSON (no SSE stream: nothing is sent
//! unasked). Results are POB's own words, without its colour codes.

use std::{
    io::{BufReader, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde_json::{Value, json};
use tokio::sync::watch;

use crate::bridge::{Request, local_host, read_request};
use crate::host::service;

pub const PORT: u16 = 49271;
/// The protocol versions understood, the latest first: a client asking for another is answered with the latest.
const PROTOCOLS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];

#[derive(Default)]
struct State {
    listening: bool,
    /// Counts each start: a listener of an older one stops at its next connection.
    generation: u64,
    error: String,
    /// The last client, as `initialize` named it, and when it last asked (unix ms).
    client: Option<String>,
    last_seen: Option<u64>,
}

static STATE: LazyLock<Mutex<State>> = LazyLock::new(Mutex::default);
/// The listener's thread, joined as it stops: the port is free once it has ended.
static LISTENER: Mutex<Option<std::thread::JoinHandle<()>>> = Mutex::new(None);
/// Counts the agent's changes to the build: the editor reloads on each (`changed`).
static CHANGES: LazyLock<watch::Sender<u64>> = LazyLock::new(|| watch::Sender::new(0));

/// Where clients connect.
pub fn url() -> String {
    format!("http://127.0.0.1:{PORT}/mcp")
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Starts listening, if it does not; "" once it listens, or why it cannot (the port taken).
pub fn start() -> String {
    let mut s = STATE.lock().unwrap();
    if s.listening {
        return String::new();
    }
    let listener = match TcpListener::bind(("127.0.0.1", PORT)) {
        Ok(l) => l,
        Err(e) => {
            s.error = format!("127.0.0.1:{PORT}: {e}");
            log::warn!("the MCP server cannot listen: {}", s.error);
            return s.error.clone();
        }
    };
    s.generation += 1;
    s.listening = true;
    s.error.clear();
    let generation = s.generation;
    drop(s);
    let spawned = std::thread::Builder::new().name("pobt-mcp".into()).spawn(move || {
        for stream in listener.incoming() {
            if STATE.lock().unwrap().generation != generation {
                break;
            }
            if let Ok(stream) = stream {
                let _ = std::thread::Builder::new().name("pobt-mcp-conn".into()).spawn(move || serve(stream));
            }
        }
    });
    match spawned {
        Ok(thread) => *LISTENER.lock().unwrap() = Some(thread),
        Err(e) => {
            let mut s = STATE.lock().unwrap();
            (s.listening, s.error) = (false, e.to_string());
            return s.error.clone();
        }
    }
    String::new()
}

/// Stops listening: the listener ends at the connection made to wake it, and the port is free once this returns.
pub fn stop() {
    let mut s = STATE.lock().unwrap();
    if !s.listening {
        return;
    }
    s.generation += 1;
    s.listening = false;
    drop(s);
    let woken = TcpStream::connect_timeout(&([127, 0, 0, 1], PORT).into(), Duration::from_millis(300)).is_ok();
    if let Some(thread) = LISTENER.lock().unwrap().take().filter(|_| woken) {
        let _ = thread.join();
    }
}

/// `Pob::mcp_info`: `{ listening, url, error, client, lastSeen }`.
pub fn info() -> String {
    let s = STATE.lock().unwrap();
    json!({ "listening": s.listening, "url": url(), "error": s.error, "client": s.client, "lastSeen": s.last_seen }).to_string()
}

/// `Pob::mcp_changed`: waits until the agent changed the build more than `after` times (text); the count as text.
pub async fn changed(after: String) -> String {
    let after: u64 = after.parse().unwrap_or(0);
    let mut rx = CHANGES.subscribe();
    match rx.wait_for(|n| *n > after).await {
        Ok(n) => n.to_string(),
        Err(_) => after.to_string(),
    }
}

/// The command that adds POBT to agent `client` ("claude": Claude Code, "codex": Codex), as the guide shows it.
pub fn add_command(client: &str) -> Option<Vec<String>> {
    let url = url();
    let args: Vec<&str> = match client {
        "claude" => vec!["claude", "mcp", "add", "--transport", "http", "--scope", "user", "pobt", &url],
        "codex" => vec!["codex", "mcp", "add", "pobt", "--url", &url],
        _ => return None,
    };
    Some(args.into_iter().map(str::to_string).collect())
}

/// `Pob::mcp_clients`: the agents on the machine POBT can add itself to, as JSON `{ claude, codex }` (booleans).
pub fn clients() -> String {
    json!({ "claude": crate::ai::find_program("claude").is_some(), "codex": crate::ai::find_program("codex").is_some() }).to_string()
}

/// `Pob::mcp_install`: adds POBT to agent `client` with its own CLI (`add_command`); "" once added (or there already),
/// or what went wrong.
pub fn install(client: &str) -> String {
    let Some(args) = add_command(client) else { return format!("unknown client {client}") };
    let Some(program) = crate::ai::find_program(&args[0]) else { return format!("{} is not installed", args[0]) };
    let mut cmd = std::process::Command::new(program);
    cmd.args(&args[1..]).stdin(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(crate::ai::CREATE_NO_WINDOW);
    }
    match cmd.output() {
        Ok(out) if out.status.success() => String::new(),
        Ok(out) => {
            let text = format!("{}{}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout));
            // added before: what the user wanted is there
            if text.to_lowercase().contains("already exists") { String::new() } else { text.trim().to_string() }
        }
        Err(e) => e.to_string(),
    }
}

// ==== HTTP

struct Reply {
    status: u16,
    body: Option<String>,
    headers: Vec<(&'static str, String)>,
}

impl Reply {
    fn json(status: u16, body: &Value) -> Self {
        Self { status, body: Some(body.to_string()), headers: Vec::new() }
    }

    fn empty(status: u16) -> Self {
        Self { status, body: None, headers: Vec::new() }
    }

    /// A refusal before any JSON-RPC: a JSON-RPC error with no id, as the transport's spec has it.
    fn refuse(status: u16, message: &str) -> Self {
        Self::json(status, &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32600, "message": message } }))
    }
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        _ => "",
    }
}

fn write_reply(w: &mut impl Write, reply: &Reply, keep_alive: bool) -> std::io::Result<()> {
    let mut head = format!("HTTP/1.1 {} {}\r\nCache-Control: no-store\r\n", reply.status, reason(reply.status));
    for (name, value) in &reply.headers {
        head += &format!("{name}: {value}\r\n");
    }
    let body = reply.body.as_deref().unwrap_or("");
    if reply.body.is_some() {
        head += "Content-Type: application/json; charset=utf-8\r\n";
    }
    head += &format!("Content-Length: {}\r\nConnection: {}\r\n\r\n", body.len(), if keep_alive { "keep-alive" } else { "close" });
    w.write_all(head.as_bytes())?;
    w.write_all(body.as_bytes())?;
    w.flush()
}

/// A connection: its requests one after another, until the client closes it or stays quiet for 5 minutes (a tool
/// may run that long: the node power of a large tree).
fn serve(stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(300)));
    let Ok(mut out) = stream.try_clone() else { return };
    let mut input = BufReader::new(stream);
    loop {
        match read_request(&mut input) {
            Ok(None) => break,
            Ok(Some(req)) => {
                let keep = req.keep_alive();
                let reply = handle(&req);
                if write_reply(&mut out, &reply, keep).is_err() || !keep {
                    break;
                }
            }
            Err(resp) => {
                let reply = Reply::refuse(resp.status, "unreadable request");
                let _ = write_reply(&mut out, &reply, false);
                break;
            }
        }
    }
}

/// An `Origin` of the machine itself (a local tool's page): any other is a web page, refused (DNS rebinding).
fn local_origin(origin: &str) -> bool {
    let rest = origin.strip_prefix("http://").or_else(|| origin.strip_prefix("https://")).unwrap_or("");
    !rest.is_empty() && local_host(rest)
}

fn handle(req: &Request) -> Reply {
    if !req.header("host").is_some_and(local_host) {
        return Reply::refuse(403, "POBT answers 127.0.0.1 only");
    }
    if req.header("origin").is_some_and(|o| !local_origin(o)) {
        return Reply::refuse(403, "POBT answers no web page");
    }
    if req.path != "/mcp" {
        return Reply::refuse(404, "POBT's MCP server is at /mcp");
    }
    match req.method.as_str() {
        "POST" => post(req),
        // No stream of the server's own messages: it sends none unasked.
        "GET" => Reply { headers: vec![("Allow", "POST, DELETE".into())], ..Reply::empty(405) },
        // No session is kept: ending one ends nothing.
        "DELETE" => Reply::empty(200),
        _ => Reply { headers: vec![("Allow", "POST, DELETE".into())], ..Reply::empty(405) },
    }
}

fn post(req: &Request) -> Reply {
    let message: Value = match serde_json::from_slice(&req.body) {
        Ok(v) => v,
        Err(e) => return Reply::json(400, &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": format!("Parse error: {e}") } })),
    };
    STATE.lock().unwrap().last_seen = Some(now_ms());
    let initialize = |m: &Value| m["method"] == "initialize";
    let session = if message.as_array().map_or(initialize(&message), |a| a.iter().any(initialize)) {
        let mut id = [0u8; 16];
        let _ = getrandom::getrandom(&mut id);
        Some(id.iter().map(|b| format!("{b:02x}")).collect::<String>())
    } else {
        None
    };
    let answer = match &message {
        Value::Array(batch) => {
            let answers: Vec<Value> = batch.iter().filter_map(rpc).collect();
            (!answers.is_empty()).then(|| Value::Array(answers))
        }
        one => rpc(one),
    };
    let mut reply = match answer {
        Some(a) => Reply::json(200, &a),
        // notifications and responses only
        None => Reply::empty(202),
    };
    if let Some(id) = session {
        reply.headers.push(("Mcp-Session-Id", id));
    }
    reply
}

// ==== JSON-RPC

/// A message's answer; None for a notification or a response.
fn rpc(message: &Value) -> Option<Value> {
    let id = message.get("id").filter(|v| !v.is_null())?.clone();
    let Some(method) = message["method"].as_str() else {
        // a response to a request the server never sends
        return None;
    };
    let params = message.get("params").cloned().unwrap_or(json!({}));
    let result = match method {
        "initialize" => Ok(initialize(&params)),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools().iter().map(Tool::describe).collect::<Vec<_>>() })),
        "tools/call" => call_tool(&params),
        "resources/list" => Ok(json!({ "resources": resources() })),
        "resources/templates/list" => Ok(json!({ "resourceTemplates": [] })),
        "resources/read" => read_resource(&params),
        "prompts/list" => Ok(json!({ "prompts": prompts() })),
        "prompts/get" => get_prompt(&params),
        "logging/setLevel" => Ok(json!({})),
        "completion/complete" => Ok(json!({ "completion": { "values": [], "hasMore": false } })),
        _ => Err((-32601, format!("Method not found: {method}"))),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err((code, message)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
    })
}

const INSTRUCTIONS: &str = "POBT runs the official Path of Building (POB) with no window and holds ONE open build: the one \
in POBT's build editor. Tools read and change that build with POB's own calculations, and every change shows in the \
editor at once. Changes are in memory until save_build writes the file. Typical flows: \
(1) Analyse: get_build_digest (everything an analyst needs, as text), then get_stats / get_calcs for details. \
(2) Maintain builds: list_builds, open_build, save_build, rename/move/delete_build_entry, create_build_folder. \
(3) Update builds from the game: list_accounts, refresh_characters, import_character with save_as and replace (the \
build's notes and configuration are kept). \
(4) Optimise: node_power and search_tree_nodes then allocate_nodes; rank_support_gems then add_gem; test_item before \
equip_item; get_config / set_config for the scenario. Compare get_stats before and after each change, and say what \
changed. Groups, gems and item sets are 1-based, as get_skills and get_items number them.";

fn initialize(params: &Value) -> Value {
    let asked = params["protocolVersion"].as_str().unwrap_or("");
    let version = PROTOCOLS.iter().find(|v| **v == asked).copied().unwrap_or(PROTOCOLS[0]);
    if let Some(name) = params["clientInfo"]["name"].as_str() {
        let client = match params["clientInfo"]["version"].as_str() {
            Some(v) => format!("{name} {v}"),
            None => name.to_string(),
        };
        STATE.lock().unwrap().client = Some(client);
    }
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": { "listChanged": false }, "resources": { "listChanged": false, "subscribe": false }, "prompts": { "listChanged": false }, "logging": {} },
        "serverInfo": { "name": "pobt", "title": "POBT (Path of Building)", "version": env!("CARGO_PKG_VERSION") },
        "instructions": INSTRUCTIONS,
    })
}

// ==== Path of Building

/// The game of the Path of Building the service runs ("poe1" or "poe2"), or of the one it would start.
fn game() -> &'static str {
    let s = crate::settings::Settings::load();
    let poe2 = match service::pob_dir() {
        Some(dir) => s.poe2_dir.as_ref() == Some(&dir),
        None => s.game == crate::settings::Game::Poe2,
    };
    if poe2 { "poe2" } else { "poe1" }
}

fn status() -> Value {
    serde_json::from_str(&service::status()).unwrap_or_default()
}

/// The service ready, started on the game chosen in the launcher if it runs no POB: an agent may ask before the user
/// opened the build editor.
fn ready() -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(180);
    let mut started = false;
    loop {
        let s = status();
        match s["state"].as_str() {
            Some("ready") if service::pob_dir().is_some() => return Ok(()),
            Some("loading") => {}
            Some("failed") if started => return Err(format!("Path of Building failed to start: {}", s["error"].as_str().unwrap_or(""))),
            _ => {
                let settings = crate::settings::Settings::load();
                let dir = if settings.game == crate::settings::Game::Poe2 { settings.poe2_dir } else { settings.poe1_dir };
                let dir = dir.ok_or("Path of Building is not installed: install it in POBT first")?;
                let why = service::start(dir);
                if !why.is_empty() {
                    return Err(why);
                }
                started = true;
            }
        }
        if Instant::now() > deadline {
            return Err("Path of Building is still loading: try again in a moment".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Runs operation `op` of the service (service.lua, service/*.lua); its answer, or POB's message.
fn call(op: &str, args: Value) -> Result<Value, String> {
    let answer = service::request_blocking(op.into(), args.to_string());
    let mut v: Value = serde_json::from_str(&answer).map_err(|e| format!("{op}: {e}"))?;
    if let Some(err) = v.get("err").and_then(Value::as_str) {
        // POB's message; the Lua traceback after it is the log's
        log::warn!("MCP {op}: {err}");
        let first = err.lines().next().unwrap_or(err);
        let first = first.trim_start_matches("Error: ");
        let first = match first.find(".lua:") {
            Some(i) => first[i..].split_once(": ").map_or(first, |(_, m)| m),
            None => first,
        };
        // what POB says of a build that is not there
        if first.contains("a nil value") && !build_open() {
            return Err("no build is open in POBT: open one with open_build, or new_build".into());
        }
        return Err(first.to_string());
    }
    Ok(v["ok"].take())
}

/// Whether POB holds a build (it starts on its build list, with none).
fn build_open() -> bool {
    let answer = service::request_blocking("summary".into(), "{}".into());
    serde_json::from_str::<Value>(&answer).is_ok_and(|v| v["ok"]["className"].as_str().is_some_and(|c| !c.is_empty()))
}

/// A change: the operation, then POB's frames so it recalculates.
fn change(op: &str, args: Value) -> Result<Value, String> {
    let v = call(op, args)?;
    call("settle", json!({}))?;
    Ok(v)
}

/// POB's colour codes out of every text of `v`.
fn plain(v: Value) -> Value {
    match v {
        Value::String(s) if s.contains('^') => Value::String(crate::ai::strip_colours(&s)),
        Value::Array(a) => Value::Array(a.into_iter().map(plain).collect()),
        Value::Object(o) => Value::Object(o.into_iter().map(|(k, v)| (k, plain(v))).collect()),
        v => v,
    }
}

/// A tooltip (`{ text }` lines, `{ sep }` rules) as text lines, a rule as "---".
fn tooltip(lines: &Value) -> Vec<String> {
    lines
        .as_array()
        .map(|a| a.iter().map(|l| if l["sep"] == true { "---".to_string() } else { crate::ai::strip_colours(l["text"].as_str().unwrap_or("")) }).collect())
        .unwrap_or_default()
}

// ==== Arguments

fn opt_str<'a>(a: &'a Value, key: &str) -> Option<&'a str> {
    a.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
}

fn req_str<'a>(a: &'a Value, key: &str) -> Result<&'a str, String> {
    opt_str(a, key).ok_or_else(|| format!("`{key}` is required"))
}

fn opt_int(a: &Value, key: &str) -> Option<i64> {
    a.get(key).and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)).or_else(|| v.as_str().and_then(|s| s.trim().parse().ok())))
}

fn req_int(a: &Value, key: &str) -> Result<i64, String> {
    opt_int(a, key).ok_or_else(|| format!("`{key}` is required (a number)"))
}

fn opt_bool(a: &Value, key: &str) -> Option<bool> {
    a.get(key).and_then(Value::as_bool)
}

// ==== Tools

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    /// Reads only.
    Read,
    /// Changes the open build (the editor reloads).
    Change,
    /// Changes or removes files.
    Files,
}

struct Tool {
    name: &'static str,
    description: &'static str,
    input: Value,
    kind: Kind,
    run: fn(&Value) -> Result<Value, String>,
}

impl Tool {
    fn describe(&self) -> Value {
        json!({
            "name": self.name,
            "description": self.description,
            "inputSchema": self.input,
            "annotations": {
                "readOnlyHint": self.kind == Kind::Read,
                "destructiveHint": self.kind == Kind::Files,
                "idempotentHint": self.kind == Kind::Read,
                "openWorldHint": false,
            },
        })
    }
}

/// An object schema: `props` its properties, `required` the ones it must have.
fn schema(props: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": props, "required": required, "additionalProperties": false })
}

fn none() -> Value {
    schema(json!({}), &[])
}

fn tool(name: &'static str, kind: Kind, description: &'static str, input: Value, run: fn(&Value) -> Result<Value, String>) -> Tool {
    Tool { name, description, input, kind, run }
}

fn tools() -> Vec<Tool> {
    use Kind::*;
    let group = json!({ "type": "integer", "minimum": 1, "description": "socket group, 1-based as get_skills numbers it" });
    let gem = json!({ "type": "integer", "minimum": 1, "description": "gem in the group, 1-based as get_skills numbers it" });
    let path = json!({ "type": "string", "description": "a build or folder of the builds folder: its path as list_builds gives it, or relative to the builds folder (\"Folder/Build.xml\")" });
    let account = json!({ "type": "string", "description": "the account's id, as list_accounts gives it" });
    vec![
        tool("pobt_status", Read, "POBT and its Path of Building: the game, POB's version and state, the open build (class, level, points, file, unsaved), and the MCP server's address.", none(), pobt_status),
        // the builds folder
        tool("list_builds", Read, "The builds in Path of Building's builds folder (the files POB opens and saves): a folder's builds and subfolders, or every build matching `filter` in all folders.",
            schema(json!({ "sub_path": { "type": "string", "description": "the folder, \"\" for the top, \"Folder/Sub/\" below" }, "filter": { "type": "string", "description": "only builds whose name contains this" }, "sort": { "enum": ["NAME", "CLASS", "EDITED", "LEVEL"] } }), &[]), list_builds),
        tool("list_build_folders", Read, "Every folder of the builds folder, by its sub path (\"Act/\", \"Act/Sub/\").", none(), |_| call("folders", json!({}))),
        tool("create_build_folder", Files, "Makes a folder in the builds folder.",
            schema(json!({ "name": { "type": "string" }, "sub_path": { "type": "string", "description": "where, \"\" for the top" } }), &["name"]),
            |a| call("newFolder", json!({ "subPath": opt_str(a, "sub_path").unwrap_or(""), "name": req_str(a, "name")? }))),
        tool("rename_build_entry", Files, "Renames a build or folder of the builds folder, or copies it under the new name (`copy`). Answers its new path.",
            schema(json!({ "path": path, "name": { "type": "string", "description": "the new name, without .xml" }, "copy": { "type": "boolean" } }), &["path", "name"]), rename_entry),
        tool("move_build_entry", Files, "Moves a build or folder into another folder of the builds folder (\"\" the top). Answers its new path.",
            schema(json!({ "path": path, "to": { "type": "string", "description": "the folder's sub path, \"Act/\"; \"\" for the top" } }), &["path", "to"]), move_entry),
        tool("delete_build_entry", Files, "Deletes a build file, or a folder with everything in it, from the builds folder. It cannot be undone: ask the user first.",
            schema(json!({ "path": path }), &["path"]), delete_entry),
        // the open build
        tool("open_build", Change, "Opens a build in POBT's build editor, the one it showed staying open beside it as it was (the editor's header switches between them; tools work on the one shown): a file of the builds folder (`path`), a build code (`code`), a build's XML (`xml`) or a build site's link POB knows (`url`: pobb.in, poe.ninja, ...).",
            schema(json!({ "path": path, "code": { "type": "string" }, "xml": { "type": "string" }, "url": { "type": "string" }, "name": { "type": "string", "description": "the name of a build opened from a code, XML or link" } }), &[]), open_build),
        tool("new_build", Change, "Opens a new, empty build, as POB's New does; the one shown stays open beside it in the editor.", none(), |_| {
            ready()?;
            call("new", json!({}))
        }),
        tool("save_build", Files, "Saves the open build to its file; one never saved, or with `name`, is saved as `name` in the builds folder (`sub_path`). An existing other file is replaced only with `overwrite`.",
            schema(json!({ "name": { "type": "string" }, "sub_path": { "type": "string" }, "overwrite": { "type": "boolean" } }), &[]), save_build),
        tool("get_build_code", Read, "The open build's code, as POB's Import/Export tab gives it (to share or paste in POB); with `xml`, its XML too.",
            schema(json!({ "xml": { "type": "boolean" } }), &[]), get_build_code),
        tool("get_build_digest", Read, "Everything an analyst reads of the open build, as text: the character, every stat POB computed, the skills and gems, the items worn with their mods, the tree in brief, the configuration and the notes. Start an analysis here.", none(), get_build_digest),
        tool("get_build_overview", Read, "The open build at a glance: POB's sidebar (its stat lines and warnings, the main skill), and the Overview's headline, defences, resistances, gear and hints, and its review (what is wrong with the build, worst first, each with a fix).", none(), get_build_overview),
        tool("get_stats", Read, "POB's computed numbers for the open build by its own keys (TotalDPS, CombinedDPS, Life, EnergyShield, FireResist, TotalEHP, ...), the minion's too; `filter` keeps the keys containing it.",
            schema(json!({ "filter": { "type": "string" } }), &[]), |a| call("mcp.stats", json!({ "filter": opt_str(a, "filter").unwrap_or("") }))),
        tool("get_calcs", Read, "POB's Calcs tab: each section's rows (label and values as POB shows them); `filter` keeps rows or subsections whose label contains it. A value marked `detail` has a breakdown (get_calc_breakdown).",
            schema(json!({ "filter": { "type": "string" } }), &[]), get_calcs),
        tool("get_calc_breakdown", Read, "The breakdown POB shows for a value of its Calcs tab: where it comes from, its sources and their totals. `section`, `sub`, `row`, `col` as get_calcs gives them.",
            schema(json!({ "section": { "type": "integer" }, "sub": { "type": "integer" }, "row": { "type": "integer" }, "col": { "type": "integer" } }), &["section", "sub", "row", "col"]),
            |a| call("calcs.breakdown", json!({ "section": req_int(a, "section")?, "sub": req_int(a, "sub")?, "row": req_int(a, "row")?, "col": req_int(a, "col")? })).map(plain)),
        // skills
        tool("get_skills", Read, "The open build's socket groups (1-based): label, slot, enabled, the skills each grants and its gems (name, level, quality, enabled), and which is the main skill.", none(), |_| call("mcp.skills", json!({}))),
        tool("set_main_skill", Change, "Makes a socket group the main skill (the one the sidebar and DPS numbers follow); `skill`: which of its skills (1-based), for a group with several.",
            schema(json!({ "group": group, "skill": { "type": "integer", "minimum": 1 } }), &["group"]), set_main_skill),
        tool("add_skill_group", Change, "Adds a socket group with its gems (the active gem and its supports, by name), as POB's New and gem selectors do.",
            schema(json!({ "label": { "type": "string" }, "slot": { "type": "string", "description": "the item slot it is socketed in (\"Body Armour\", \"Weapon 1\", ...)" }, "gems": { "type": "array", "items": { "type": "object", "properties": { "name": { "type": "string" }, "level": { "type": "integer" }, "quality": { "type": "integer" } }, "required": ["name"] } }, "main": { "type": "boolean", "description": "make it the main skill" } }), &["gems"]), add_skill_group),
        tool("update_skill_group", Change, "Changes a socket group: its label, slot, whether it is enabled and included in Full DPS.",
            schema(json!({ "group": group, "label": { "type": "string" }, "slot": { "type": "string" }, "enabled": { "type": "boolean" }, "include_in_full_dps": { "type": "boolean" } }), &["group"]), update_skill_group),
        tool("delete_skill_group", Change, "Deletes a socket group (not one an item grants).", schema(json!({ "group": group }), &["group"]),
            |a| change("skills.deleteGroup", json!({ "group": req_int(a, "group")? }))),
        tool("add_gem", Change, "Puts a gem (by name) in a socket group, after its gems or in place of gem `replace`; optionally its level and quality.",
            schema(json!({ "group": group, "name": { "type": "string" }, "replace": gem, "level": { "type": "integer" }, "quality": { "type": "integer" } }), &["group", "name"]), add_gem),
        tool("update_gem", Change, "Changes a gem of a socket group: level, quality, count, enabled.",
            schema(json!({ "group": group, "gem": gem, "level": { "type": "integer" }, "quality": { "type": "integer" }, "count": { "type": "integer" }, "enabled": { "type": "boolean" } }), &["group", "gem"]), update_gem),
        tool("remove_gem", Change, "Removes a gem from a socket group.", schema(json!({ "group": group, "gem": gem }), &["group", "gem"]),
            |a| change("skills.removeGem", json!({ "group": req_int(a, "group")?, "gem": req_int(a, "gem")? }))),
        tool("rank_support_gems", Read, "POB's support gem search for a socket group: every support it can take, tried added (`add`) or in place of each of its supports (`replace`), ranked by what it gives (`field`, POB's \"Sort gems by\", CombinedDPS by default). Those whose number is not their worth are listed apart: `waiting` for a condition the configuration has off (what each adds now and with it on), or `unknown`, which POB does not calculate; the group's own `supports` say so too. Changes nothing.",
            schema(json!({ "group": group, "mode": { "enum": ["add", "replace"] }, "field": { "type": "string" }, "limit": { "type": "integer" } }), &["group"]), rank_support_gems),
        // items
        tool("get_items", Read, "The open build's active item set: each slot with the item in it as its text (as POB's Copy gives it), the item sets and the weapon set used.", none(), |_| call("mcp.items", json!({}))),
        tool("test_item", Read, "What an item (its text, as copied from the game or a trade site) would do in the open build: POB's tooltip of it with what equipping it in each slot it fits would give. Changes nothing.",
            schema(json!({ "text": { "type": "string" } }), &["text"]), test_item),
        tool("equip_item", Change, "Adds an item (its text) to the open build and equips it: in `slot`, or in a free slot it fits.",
            schema(json!({ "text": { "type": "string" }, "slot": { "type": "string", "description": "\"Helmet\", \"Ring 2\", \"Weapon 1\", ... as get_items names them" } }), &["text"]), equip_item),
        tool("unequip_slot", Change, "Empties a slot of the active item set (the item stays in the build).", schema(json!({ "slot": { "type": "string" } }), &["slot"]),
            |a| change("act", json!({ "path": ["itemsTab", "slots", req_str(a, "slot")?], "value": 1 }))),
        tool("select_item_set", Change, "Uses item set `index` (1-based as get_items lists them) and/or weapon set 1, 2 or 3 (PoE2's third, with \"Gain an additional Weapon Set\"; get_items says how many the build has).",
            schema(json!({ "index": { "type": "integer", "minimum": 1 }, "weapon_set": { "enum": [1, 2, 3] } }), &[]), select_item_set),
        // the tree
        tool("get_tree", Read, "The open build's passive tree: class, ascendancy, points used, the specs, and the allocated keystones, notables, masteries (with the effect chosen), jewel sockets and ascendancy nodes by id, name and stats.", none(), |_| call("mcp.tree", json!({}))),
        tool("search_tree_nodes", Read, "The tree's nodes whose name or stats contain `query`, the nearest first: id, name, type, allocated, `pathDist` (points to reach it) and stats; a mastery's effects with their ids.",
            schema(json!({ "query": { "type": "string" }, "limit": { "type": "integer" }, "unallocated": { "type": "boolean", "description": "leave out the allocated ones" } }), &["query"]),
            |a| call("mcp.searchNodes", json!({ "query": req_str(a, "query")?, "limit": opt_int(a, "limit"), "unallocated": opt_bool(a, "unallocated").unwrap_or(false) }))),
        tool("allocate_nodes", Change, "Allocates tree nodes by id, each with the shortest path to it, as a click in POB's tree does. A mastery answers its effects (choose with set_mastery); another class's ascendancy node asks first.",
            schema(json!({ "ids": { "type": "array", "items": { "type": "integer" } }, "change_class": { "enum": ["continue", "connect"], "description": "for another class's ascendancy node: reset the tree, or connect a start node of the class" } }), &["ids"]), allocate_nodes),
        tool("deallocate_nodes", Change, "Deallocates tree nodes by id, with the nodes that depend on them.",
            schema(json!({ "ids": { "type": "array", "items": { "type": "integer" } } }), &["ids"]), deallocate_nodes),
        tool("set_mastery", Change, "Chooses a mastery's effect (ids from search_tree_nodes or get_tree), allocating the mastery.",
            schema(json!({ "id": { "type": "integer" }, "effect": { "type": "integer" } }), &["id", "effect"]),
            |a| change("tree.mastery", json!({ "id": req_int(a, "id")?, "effect": req_int(a, "effect")? }))),
        tool("select_tree_spec", Change, "Uses tree spec `index` (1-based, as get_tree lists them).", schema(json!({ "index": { "type": "integer", "minimum": 1 } }), &["index"]),
            |a| change("tree.spec", json!({ "index": req_int(a, "index")? }))),
        tool("node_power", Read, "POB's node power: every unallocated node within `depth` points, by what it (and the path to it) gives to `stat` (a stat of POB's heat map by its label or key: \"Full DPS\", \"Life\", \"Effective Hit Pool\", ...; the one chosen in POB by default). The best first. May take a minute.",
            schema(json!({ "stat": { "type": "string" }, "depth": { "type": "integer", "description": "points from the tree; all by default" }, "limit": { "type": "integer" }, "include_allocated": { "type": "boolean" } }), &[]), node_power),
        // configuration
        tool("get_config", Read, "The open build's configuration (POB's Config tab): the options that affect the build (or every option, `all`), each with its `var`, value and choices, and the config sets.",
            schema(json!({ "all": { "type": "boolean" }, "filter": { "type": "string", "description": "only options whose label, var or section contains this" } }), &[]), get_config),
        tool("set_config", Change, "Sets a configuration option by its `var` (from get_config): a check box true/false, a list's choice by its text (or 1-based index), an edit box's value.",
            schema(json!({ "var": { "type": "string" }, "value": {} }), &["var", "value"]), set_config),
        tool("reset_config", Change, "Sets a configuration option back to its default.", schema(json!({ "var": { "type": "string" } }), &["var"]),
            |a| change("config.reset", json!({ "var": req_str(a, "var")? }))),
        tool("list_config_sets", Read, "The config sets (scenarios: mapping, bossing, ...) and every set's headline numbers, as if it were active.", none(), list_config_sets),
        tool("select_config_set", Change, "Uses config set `index` (1-based).", schema(json!({ "index": { "type": "integer", "minimum": 1 } }), &["index"]),
            |a| change("config.selectSet", json!({ "index": req_int(a, "index")? }))),
        // notes
        tool("get_notes", Read, "The open build's notes.", none(), |_| call("notes.read", json!({})).map(plain)),
        tool("set_notes", Change, "Replaces the open build's notes (POB's colour codes such as ^7 or ^xRRGGBB colour them).", schema(json!({ "text": { "type": "string" } }), &["text"]),
            |a| call("notes.write", json!({ "text": a.get("text").and_then(Value::as_str).unwrap_or("") }))),
        // characters
        tool("list_accounts", Read, "The game accounts used in POBT's Import characters (Path of Exile's site, Tencent's, PoE2's, WeGame's), with the characters listed last for each: what import_character takes.", none(), list_accounts),
        tool("refresh_characters", Read, "Asks the account's site for its characters again (a PoE2 account may open the browser to sign in).",
            schema(json!({ "account": account }), &["account"]), refresh_characters),
        tool("import_character", Files, "Makes a build of an account's character with POB's own import, as POBT's Import characters does; with `save_as`, saves it in the builds folder (an existing file only with `replace`, keeping that build's notes and configuration unless `keep` says otherwise); then opens it (unless `open` is false). Keeps a character's build up to date.",
            schema(json!({ "account": account, "character": { "type": "string", "description": "the character's name" }, "save_as": { "type": "string", "description": "path in the builds folder, \"Folder/Name\" (.xml added)" }, "replace": { "type": "boolean" }, "keep": { "type": "array", "items": { "enum": ["notes", "config"] }, "description": "what a replaced build keeps (both by default)" }, "open": { "type": "boolean" } }), &["account", "character"]), import_character),
        // everything else
        tool("pob_operations", Read, "Every operation of POBT's Path of Building service (`<page>.<op>`, service.lua and service/*.lua in POBT's source), for pob_call.", none(), |_| call("operations", json!({}))),
        tool("pob_call", Files, "Runs one operation of POBT's Path of Building service as POBT's own screens do (`op` from pob_operations, `args` as its source documents), then lets POB recalculate. For what the other tools do not cover.",
            schema(json!({ "op": { "type": "string" }, "args": { "type": "object" } }), &["op"]), pob_call),
    ]
}

fn call_tool(params: &Value) -> Result<Value, (i64, String)> {
    let name = params["name"].as_str().unwrap_or("");
    let args = params.get("arguments").filter(|a| a.is_object()).cloned().unwrap_or(json!({}));
    let list = tools();
    let tool = list.iter().find(|t| t.name == name).ok_or((-32602, format!("Unknown tool: {name}")))?;
    let out = (tool.run)(&args);
    if tool.kind != Kind::Read {
        CHANGES.send_modify(|n| *n += 1);
    }
    Ok(match out {
        Ok(v) => {
            let text = match plain(v) {
                Value::String(s) => s,
                Value::Null => "done".into(),
                Value::Array(a) if a.is_empty() => "done".into(),
                Value::Object(o) if o.is_empty() => "done".into(),
                v => v.to_string(),
            };
            json!({ "content": [{ "type": "text", "text": text }], "isError": false })
        }
        Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
    })
}

fn pobt_status(_: &Value) -> Result<Value, String> {
    let s = status();
    let build = if s["state"] == "ready" { call("summary", json!({})).ok() } else { None };
    Ok(json!({
        "pobt": env!("CARGO_PKG_VERSION"),
        "game": game(),
        "pob": { "state": s["state"], "version": s["version"], "error": s["error"], "folder": service::pob_dir().map(|d| d.display().to_string()) },
        "build": build,
        "mcp": url(),
    }))
}

fn list_builds(a: &Value) -> Result<Value, String> {
    ready()?;
    let mut args = json!({ "subPath": opt_str(a, "sub_path").unwrap_or(""), "filter": opt_str(a, "filter").unwrap_or("") });
    if let Some(sort) = opt_str(a, "sort") {
        args["sort"] = sort.into();
    }
    call("builds", args)
}

/// The builds folder (POB's `main.buildPath`, with its trailing slash).
fn build_root() -> Result<String, String> {
    ready()?;
    let v = call("builds", json!({ "subPath": "", "filter": "\u{1}" }))?;
    v["buildPath"].as_str().map(str::to_string).ok_or_else(|| "Path of Building has no builds folder".into())
}

/// A path of the builds folder, given as list_builds gives it or relative to the folder: its full path as POB writes
/// it, its sub path's folder ("" or "Act/") and whether it is a folder.
fn entry(path: &str) -> Result<(String, String, bool), String> {
    let root = build_root()?;
    let norm = |s: &str| s.replace('\\', "/").to_lowercase();
    let given = path.trim().trim_end_matches(['/', '\\']);
    let rel = if norm(given).starts_with(&norm(&root)) { given[root.len()..].to_string() } else { given.trim_start_matches(['/', '\\']).to_string() };
    let rel = rel.replace('\\', "/");
    if rel.is_empty() || rel.split('/').any(|p| p == ".." || p.is_empty()) {
        return Err(format!("{path}: not in the builds folder ({root})"));
    }
    let full = format!("{root}{rel}");
    let folder = Path::new(&full).is_dir();
    if !folder && !Path::new(&full).is_file() {
        return Err(format!("{path}: no such build or folder"));
    }
    let sub = rel.rsplit_once('/').map(|(dir, _)| format!("{dir}/")).unwrap_or_default();
    Ok((full, sub, folder))
}

fn rename_entry(a: &Value) -> Result<Value, String> {
    let (path, sub, folder) = entry(req_str(a, "path")?)?;
    let name = req_str(a, "name")?.trim_end_matches(".xml");
    call("renameEntry", json!({ "path": path, "subPath": sub, "folder": folder, "name": name, "copy": opt_bool(a, "copy").unwrap_or(false) }))
}

fn move_entry(a: &Value) -> Result<Value, String> {
    let (path, _, folder) = entry(req_str(a, "path")?)?;
    let to = a.get("to").and_then(Value::as_str).unwrap_or("").trim().replace('\\', "/");
    let to = if to.is_empty() || to.ends_with('/') { to } else { format!("{to}/") };
    call("moveEntry", json!({ "path": path, "folder": folder, "to": to.trim_start_matches('/') }))
}

fn delete_entry(a: &Value) -> Result<Value, String> {
    let (path, _, folder) = entry(req_str(a, "path")?)?;
    call("deleteEntry", json!({ "path": path, "folder": folder }))?;
    Ok(json!({ "deleted": path }))
}

fn open_build(a: &Value) -> Result<Value, String> {
    ready()?;
    let name = opt_str(a, "name");
    if let Some(path) = opt_str(a, "path") {
        let (full, _, folder) = entry(path)?;
        if folder {
            return Err(format!("{path} is a folder"));
        }
        let stem = Path::new(&full).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        return call("openFile", json!({ "path": full, "name": name.unwrap_or(&stem) }));
    }
    let (key, text) = if let Some(url) = opt_str(a, "url") {
        let link = call("link", json!({ "url": url }))?;
        let link = link.as_str().ok_or("Path of Building does not know this site")?;
        let body = crate::proxy::get(link).call().map_err(|e| format!("{link}: {e}"))?.into_string().map_err(|e| e.to_string())?;
        let body = body.trim().to_string();
        if body.starts_with('<') { ("xml", body) } else { ("code", body) }
    } else if let Some(code) = opt_str(a, "code") {
        ("code", code.to_string())
    } else if let Some(xml) = opt_str(a, "xml") {
        ("xml", xml.to_string())
    } else {
        return Err("give a `path`, `code`, `xml` or `url`".into());
    };
    let mut args = json!({ key: text });
    if let Some(n) = name {
        args["name"] = n.into();
    }
    call("open", args)
}

fn save_build(a: &Value) -> Result<Value, String> {
    ready()?;
    let mut args = json!({});
    if let Some(name) = opt_str(a, "name") {
        args = json!({ "name": name.trim_end_matches(".xml"), "subPath": opt_str(a, "sub_path").unwrap_or(""), "overwrite": opt_bool(a, "overwrite").unwrap_or(false) });
    }
    let v = call("save", args)?;
    if let Some(file) = v["exists"].as_str() {
        return Err(format!("{file} already exists: pass `overwrite` to replace it"));
    }
    if v["needsName"] == true {
        return Err("this build has never been saved: give it a `name`".into());
    }
    Ok(v)
}

fn get_build_code(a: &Value) -> Result<Value, String> {
    ready()?;
    let mut v = call("export", json!({}))?;
    if opt_bool(a, "xml") != Some(true) {
        v.as_object_mut().map(|o| o.remove("xml"));
    }
    Ok(v)
}

fn get_build_digest(_: &Value) -> Result<Value, String> {
    ready()?;
    let v = call("export", json!({}))?;
    let xml = v["xml"].as_str().ok_or("Path of Building gave no build")?;
    crate::ai::digest(xml).map(Value::String)
}

fn get_build_overview(_: &Value) -> Result<Value, String> {
    ready()?;
    let side = call("sidebar", json!({}))?;
    let lines: Vec<String> = side["lines"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|l| format!("{} {}", l["left"].as_str().unwrap_or(""), l["right"].as_str().unwrap_or("")).trim().to_string())
                .filter(|l| !l.is_empty())
                .collect()
        })
        .unwrap_or_default();
    let chosen = |c: &Value| -> Value {
        let sel = c["sel"].as_u64().unwrap_or(0) as usize;
        if c["shown"] == false || sel == 0 { Value::Null } else { c["items"].get(sel - 1).cloned().unwrap_or(Value::Null) }
    };
    let overview = call("overview.read", json!({})).unwrap_or(Value::Null);
    // what is wrong with the build, worst first, each with its fix (service/review.lua)
    let review = call("review.read", json!({})).map(|r| r["findings"].clone()).unwrap_or(Value::Null);
    Ok(json!({
        "summary": side["summary"],
        "mainSkill": { "group": chosen(&side["mainSocketGroup"]), "skill": chosen(&side["mainSkill"]), "part": chosen(&side["mainSkillPart"]) },
        "sidebar": lines,
        "warnings": side["warnings"],
        "overview": overview,
        "review": review,
    }))
}

fn get_calcs(a: &Value) -> Result<Value, String> {
    ready()?;
    let v = call("calcs.read", json!({}))?;
    let filter = opt_str(a, "filter").map(str::to_lowercase);
    let has = |s: &str| filter.as_ref().is_none_or(|f| crate::ai::strip_colours(s).to_lowercase().contains(f));
    let mut out = Vec::new();
    for (si, section) in v["sections"].as_array().into_iter().flatten().enumerate() {
        if section["enabled"] != true {
            continue;
        }
        for (ui, sub) in section["subsections"].as_array().into_iter().flatten().enumerate() {
            let sub_label = sub["label"].as_str().unwrap_or("");
            let whole = filter.is_some() && has(sub_label);
            let rows: Vec<Value> = sub["rows"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|r| whole || has(r["label"].as_str().unwrap_or("")))
                .map(|r| {
                    let values: Vec<Value> = r["cells"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter(|c| c["text"].as_str().is_some_and(|t| !t.is_empty()))
                        .map(|c| json!({ "col": c["col"], "text": c["text"], "detail": c["detail"] == true }))
                        .collect();
                    json!({ "row": r["row"], "label": r["label"], "values": values })
                })
                .collect();
            if !rows.is_empty() {
                out.push(json!({ "section": si + 1, "sub": ui + 1, "label": sub_label, "extra": sub["extra"], "rows": rows }));
            }
        }
    }
    Ok(Value::Array(out))
}

fn set_main_skill(a: &Value) -> Result<Value, String> {
    ready()?;
    change("skills.setMain", json!({ "group": req_int(a, "group")? }))?;
    if let Some(skill) = opt_int(a, "skill") {
        call("act", json!({ "path": ["controls", "mainSkill"], "value": skill }))?;
    }
    get_build_overview(a).map(|v| v["mainSkill"].clone())
}

/// The gem selector's id of the gem named `name`.
fn gem_id(name: &str) -> Result<String, String> {
    let g = call("mcp.findGem", json!({ "name": name }))?;
    g["id"].as_str().map(str::to_string).ok_or_else(|| format!("no gem named {name}"))
}

/// The number of gems of socket group `group`.
fn gem_count(group: i64) -> Result<i64, String> {
    let s = call("mcp.skills", json!({}))?;
    let g = s["groups"].get((group - 1).max(0) as usize).ok_or("no such socket group")?;
    Ok(g["gems"].as_array().map_or(0, |a| a.len() as i64))
}

/// Puts gem `name` in `group` (after its gems, or at `replace`), with its level and quality if given; its index.
fn put_gem(group: i64, name: &str, replace: Option<i64>, level: Option<i64>, quality: Option<i64>) -> Result<i64, String> {
    let id = gem_id(name)?;
    let index = match replace {
        Some(r) => r,
        None => gem_count(group)? + 1,
    };
    let mut args = json!({ "group": group, "id": id });
    if let Some(r) = replace {
        args["gem"] = r.into();
    }
    call("skills.setGem", args)?;
    if let Some(l) = level {
        call("skills.setGemLevel", json!({ "group": group, "gem": index, "value": l }))?;
    }
    if let Some(q) = quality {
        call("skills.setGemQuality", json!({ "group": group, "gem": index, "value": q }))?;
    }
    Ok(index)
}

fn group_of(group: i64) -> Result<Value, String> {
    let s = call("mcp.skills", json!({}))?;
    s["groups"].get((group - 1).max(0) as usize).cloned().ok_or_else(|| "no such socket group".into())
}

/// Sets the "Socketed in" of `group` to the slot named `slot` (any case), from its drop-down's own list.
fn set_slot(group: i64, slot: &str) -> Result<(), String> {
    call("skills.select", json!({ "group": group }))?;
    let c = call("control", json!({ "path": ["skillsTab", "controls", "groupSlot"] }))?;
    let items: Vec<String> = c["items"].as_array().into_iter().flatten().map(|v| crate::ai::strip_colours(v.as_str().unwrap_or(""))).collect();
    let index = items.iter().position(|i| i.eq_ignore_ascii_case(slot)).ok_or_else(|| format!("no slot {slot}: one of {}", items.join(", ")))?;
    call("skills.setSlot", json!({ "group": group, "index": index + 1 }))?;
    Ok(())
}

fn add_skill_group(a: &Value) -> Result<Value, String> {
    ready()?;
    let gems = a.get("gems").and_then(Value::as_array).filter(|g| !g.is_empty()).ok_or("`gems` is required")?;
    // every gem known before the group is made
    for g in gems {
        gem_id(req_str(g, "name")?)?;
    }
    let group = call("skills.newGroup", json!({}))?["group"].as_i64().ok_or("Path of Building made no group")?;
    if let Some(label) = opt_str(a, "label") {
        call("skills.setLabel", json!({ "group": group, "text": label }))?;
    }
    if let Some(slot) = opt_str(a, "slot") {
        set_slot(group, slot)?;
    }
    for g in gems {
        put_gem(group, req_str(g, "name")?, None, opt_int(g, "level"), opt_int(g, "quality"))?;
    }
    if opt_bool(a, "main") == Some(true) {
        call("skills.setMain", json!({ "group": group }))?;
    }
    call("settle", json!({}))?;
    group_of(group)
}

fn update_skill_group(a: &Value) -> Result<Value, String> {
    ready()?;
    let group = req_int(a, "group")?;
    if let Some(label) = a.get("label").and_then(Value::as_str) {
        call("skills.setLabel", json!({ "group": group, "text": label }))?;
    }
    if let Some(slot) = opt_str(a, "slot") {
        set_slot(group, slot)?;
    }
    if let Some(on) = opt_bool(a, "enabled") {
        call("skills.setEnabled", json!({ "group": group, "on": on }))?;
    }
    if let Some(on) = opt_bool(a, "include_in_full_dps") {
        call("skills.setFullDPS", json!({ "group": group, "on": on }))?;
    }
    call("settle", json!({}))?;
    group_of(group)
}

fn add_gem(a: &Value) -> Result<Value, String> {
    ready()?;
    let group = req_int(a, "group")?;
    put_gem(group, req_str(a, "name")?, opt_int(a, "replace"), opt_int(a, "level"), opt_int(a, "quality"))?;
    call("settle", json!({}))?;
    group_of(group)
}

fn update_gem(a: &Value) -> Result<Value, String> {
    ready()?;
    let (group, gem) = (req_int(a, "group")?, req_int(a, "gem")?);
    for (key, op) in [("level", "skills.setGemLevel"), ("quality", "skills.setGemQuality"), ("count", "skills.setGemCount")] {
        if let Some(v) = opt_int(a, key) {
            call(op, json!({ "group": group, "gem": gem, "value": v }))?;
        }
    }
    if let Some(on) = opt_bool(a, "enabled") {
        call("skills.setGemEnabled", json!({ "group": group, "gem": gem, "value": on }))?;
    }
    call("settle", json!({}))?;
    group_of(group)
}

/// How long rank_support_gems looks into the supports that count for nothing; `not_checked` says how many are left.
const WAITS_TIME: std::time::Duration = std::time::Duration::from_secs(20);

/// What each of `items` waits for (`gems.waits`), and how many were not reached by `until`.
fn support_waits(group: i64, field: &str, items: &[Value], until: std::time::Instant) -> Result<(Vec<Value>, usize), String> {
    let (mut found, mut done) = (Vec::new(), 0);
    while done < items.len() && std::time::Instant::now() < until {
        let r = call("gems.waits", json!({ "group": group, "field": field, "items": &items[done..], "budget": 500 }))?;
        found.extend(r["waits"].as_array().into_iter().flatten().cloned());
        done += (r["checked"].as_u64().unwrap_or(1) as usize).max(1);
    }
    Ok((found, items.len().saturating_sub(done)))
}

fn waits_said(w: &Value) -> Value {
    if w["reason"] != "condition" {
        return json!({ "reason": "POB does not calculate it: value unknown", "effects": w["lines"] });
    }
    let share = |v: &Value| format!("{:+.1}%", v.as_f64().unwrap_or(0.0));
    json!({ "reason": "waits for a condition the configuration has off", "conditions": w["conditions"], "adds_now": share(&w["share"]), "adds_with_it": share(&w["met"]) })
}

fn rank_support_gems(a: &Value) -> Result<Value, String> {
    ready()?;
    let group = req_int(a, "group")?;
    let cand = call("gems.candidates", json!({ "group": group }))?;
    let names: std::collections::HashMap<String, String> = cand["candidates"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|c| Some((c["id"].as_str()?.to_string(), c["name"].as_str().unwrap_or("").to_string())))
        .collect();
    if names.is_empty() {
        return Err("this group takes no support gems".into());
    }
    let field = opt_str(a, "field").map(str::to_string).unwrap_or_else(|| cand["field"].as_str().unwrap_or("CombinedDPS").to_string());
    let ids: Vec<&String> = names.keys().collect();
    let mode = opt_str(a, "mode").unwrap_or("add");
    let v = call("gems.evaluate", json!({ "group": group, "ids": ids, "mode": mode, "field": field }))?;
    let mut results: Vec<Value> = v["results"].as_array().cloned().unwrap_or_default();
    results.sort_by(|x, y| y["value"].as_f64().unwrap_or(f64::MIN).total_cmp(&x["value"].as_f64().unwrap_or(f64::MIN)));
    let limit = opt_int(a, "limit").unwrap_or(15).clamp(1, 200) as usize;
    let name_of = |id: &str| names.get(id).cloned().unwrap_or_else(|| id.to_string());
    let ranked: Vec<Value> = results
        .iter()
        .take(limit)
        .map(|r| {
            let id = r["id"].as_str().unwrap_or("");
            json!({ "name": name_of(id), "value": r["text"], "change": r["deltaText"], "percent": r["pct"], "replaces": r["replaces"], "level": r["level"], "quality": r["quality"] })
        })
        .collect();

    // what the supports that count for nothing wait for: the group's own, then the candidates that add nothing
    let until = std::time::Instant::now() + WAITS_TIME;
    let mut supports = cand["supports"].as_array().cloned().unwrap_or_default();
    let own: Vec<Value> = supports.iter().filter(|s| s["enabled"] == true).map(|s| json!({ "slot": s["slot"] })).collect();
    let (found, own_left) = support_waits(group, &field, &own, until)?;
    for w in &found {
        if let Some(s) = supports.iter_mut().find(|s| s["slot"] == w["slot"]) {
            s["not_its_worth"] = waits_said(w);
        }
    }
    let idle: Vec<Value> = results.iter().filter(|r| r["idle"] == true).map(|r| json!({ "id": r["id"], "slot": r["slot"] })).collect();
    let (found, left) = support_waits(group, &field, &idle, until)?;
    let (mut waiting, mut unknown) = (Vec::new(), Vec::new());
    for w in &found {
        let name = name_of(w["id"].as_str().unwrap_or(""));
        if w["reason"] == "condition" {
            let mut said = waits_said(w);
            said["name"] = json!(name);
            waiting.push((w["met"].as_f64().unwrap_or(0.0), said));
        } else {
            unknown.push(name);
        }
    }
    waiting.sort_by(|a, b| b.0.total_cmp(&a.0));
    unknown.sort();
    Ok(json!({
        "field": field,
        "fields": cand["fields"],
        "supports": supports,
        "waiting": waiting.into_iter().map(|w| w.1).collect::<Vec<_>>(),
        "unknown": unknown,
        "not_checked": own_left + left,
        "base": v["baseText"],
        "mode": mode,
        "ranked": ranked,
    }))
}

fn test_item(a: &Value) -> Result<Value, String> {
    ready()?;
    let p = call("items.parse", json!({ "text": req_str(a, "text")? }))?;
    let _ = call("items.cancel", json!({}));
    if let Some(e) = p["error"].as_str() {
        return Err(e.to_string());
    }
    Ok(json!({ "item": p["item"], "fits": p["fits"], "tooltip": tooltip(&p["lines"]) }))
}

fn equip_item(a: &Value) -> Result<Value, String> {
    ready()?;
    let p = call("items.parse", json!({ "text": req_str(a, "text")? }))?;
    if let Some(e) = p["error"].as_str() {
        return Err(e.to_string());
    }
    let mut args = json!({});
    if let Some(slot) = opt_str(a, "slot") {
        let fits = p["fits"].as_array().into_iter().flatten().any(|f| f["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(slot)));
        if !fits {
            let _ = call("items.cancel", json!({}));
            let names: Vec<&str> = p["fits"].as_array().into_iter().flatten().filter_map(|f| f["name"].as_str()).collect();
            return Err(format!("this item does not fit {slot}: it fits {}", names.join(", ")));
        }
        let name = p["fits"].as_array().into_iter().flatten().filter_map(|f| f["name"].as_str()).find(|n| n.eq_ignore_ascii_case(slot)).unwrap_or(slot);
        args["slot"] = name.into();
    }
    let added = change("items.add", args)?;
    Ok(json!({ "item": p["item"], "id": added["id"], "fits": p["fits"] }))
}

fn select_item_set(a: &Value) -> Result<Value, String> {
    ready()?;
    if let Some(i) = opt_int(a, "index") {
        call("items.setActiveSet", json!({ "index": i }))?;
    }
    if let Some(w) = opt_int(a, "weapon_set") {
        call("items.setWeaponSet", json!({ "set": w }))?;
    }
    call("settle", json!({}))?;
    let v = call("mcp.items", json!({}))?;
    Ok(json!({ "sets": v["sets"], "activeSet": v["activeSet"], "weaponSet": v["weaponSet"] }))
}

fn ids(a: &Value) -> Result<Vec<i64>, String> {
    let list = a.get("ids").and_then(Value::as_array).ok_or("`ids` is required")?;
    list.iter().map(|v| v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).ok_or_else(|| format!("not a node id: {v}"))).collect()
}

/// Node `id` of the tree: name, type, whether it is allocated, stats.
fn node(id: i64) -> Result<Value, String> {
    call("mcp.node", json!({ "id": id }))
}

fn allocate_nodes(a: &Value) -> Result<Value, String> {
    ready()?;
    let before = call("mcp.tree", json!({}))?["pointsUsed"].clone();
    let mut done = Vec::new();
    for id in ids(a)? {
        let n = node(id)?;
        if n["allocated"] == true {
            done.push(json!({ "id": id, "name": n["name"], "result": "already allocated" }));
            continue;
        }
        let mut args = json!({ "id": id });
        if let Some(choice) = opt_str(a, "change_class") {
            args["choice"] = choice.into();
        }
        let r = call("tree.click", args)?;
        if r["masteries"].is_array() {
            done.push(json!({ "id": id, "name": n["name"], "result": "a mastery: choose an effect with set_mastery", "effects": n["effects"] }));
        } else if r["confirm"].is_object() {
            done.push(json!({ "id": id, "name": n["name"], "result": "needs change_class", "question": r["confirm"]["text"] }));
        } else {
            let allocated = node(id)?["allocated"] == true;
            done.push(json!({ "id": id, "name": n["name"], "result": if allocated { "allocated" } else { "not allocated: no path to it" } }));
        }
    }
    call("settle", json!({}))?;
    let after = call("mcp.tree", json!({}))?;
    Ok(json!({ "nodes": done, "pointsBefore": before, "pointsUsed": after["pointsUsed"], "ascendancyPointsUsed": after["ascendancyPointsUsed"] }))
}

fn deallocate_nodes(a: &Value) -> Result<Value, String> {
    ready()?;
    let mut done = Vec::new();
    for id in ids(a)? {
        // a click on an allocated node deallocates it (and what depends on it); on another, it would allocate it
        let n = node(id)?;
        if n["allocated"] != true {
            done.push(json!({ "id": id, "name": n["name"], "result": "not allocated" }));
            continue;
        }
        call("tree.click", json!({ "id": id }))?;
        done.push(json!({ "id": id, "name": n["name"], "result": "deallocated" }));
    }
    call("settle", json!({}))?;
    let after = call("mcp.tree", json!({}))?;
    Ok(json!({ "nodes": done, "pointsUsed": after["pointsUsed"] }))
}

fn node_power(a: &Value) -> Result<Value, String> {
    ready()?;
    let read = call("power.read", json!({}))?;
    let stats = read["stats"].as_array().cloned().unwrap_or_default();
    let stat = match opt_str(a, "stat") {
        None => read["stat"].as_i64().unwrap_or(1),
        Some(want) => {
            let want = want.to_lowercase();
            let pos = stats
                .iter()
                .position(|s| s["label"].as_str().is_some_and(|l| l.to_lowercase() == want) || s["stat"].as_str().is_some_and(|k| k.to_lowercase() == want))
                .or_else(|| stats.iter().position(|s| s["label"].as_str().is_some_and(|l| l.to_lowercase().contains(&want))));
            let labels: Vec<&str> = stats.iter().filter_map(|s| s["label"].as_str()).collect();
            pos.ok_or_else(|| format!("no stat {want}: one of {}", labels.join(", ")))? as i64 + 1
        }
    };
    call("power.start", json!({ "stat": stat, "depth": opt_int(a, "depth") }))?;
    let deadline = Instant::now() + Duration::from_secs(280);
    let done = loop {
        let step = call("power.step", json!({ "budget": 1000 }))?;
        if step["done"] == true {
            break step;
        }
        if step["stale"] == true {
            return Err("the build changed meanwhile: ask again".into());
        }
        if Instant::now() > deadline {
            let _ = call("power.stop", json!({}));
            return Err("the node power took too long: give a smaller `depth`".into());
        }
    };
    if let Some(why) = done["unsupported"].as_str() {
        return Err(crate::ai::strip_colours(why).trim().to_string());
    }
    let with_allocated = opt_bool(a, "include_allocated") == Some(true);
    let mut report: Vec<Value> = done["report"].as_array().cloned().unwrap_or_default();
    report.retain(|e| with_allocated || e["allocated"] != true);
    report.sort_by(|x, y| y["power"].as_f64().unwrap_or(0.0).total_cmp(&x["power"].as_f64().unwrap_or(0.0)));
    let limit = opt_int(a, "limit").unwrap_or(30).clamp(1, 300) as usize;
    let nodes: Vec<Value> = report
        .iter()
        .take(limit)
        .map(|e| {
            json!({ "id": e["id"], "name": e["name"], "type": e["type"], "effect": e["effect"], "power": e["powerStr"], "pathPower": e["pathPowerStr"], "pathDist": e["pathDist"], "allocated": e["allocated"], "stats": e["sd"] })
        })
        .collect();
    Ok(json!({ "stat": done["stat"]["label"], "depth": opt_int(a, "depth"), "nodes": nodes }))
}

/// A config option's value as its control holds it: a list's choice, a check box's state, an edit box's text.
fn config_value(c: &Value) -> Value {
    match c["kind"].as_str() {
        Some("list") => {
            let sel = c["sel"].as_u64().unwrap_or(0) as usize;
            c["items"].get(sel.wrapping_sub(1)).cloned().unwrap_or(Value::Null)
        }
        Some("check") => c["checked"].clone(),
        Some("edit") => {
            let text = c["text"].as_str().unwrap_or("");
            if text.is_empty() { json!({ "default": c["placeholder"] }) } else { text.into() }
        }
        _ => Value::Null,
    }
}

fn config_rows(all: bool) -> Result<(Value, Vec<Value>), String> {
    let v = call("config.read", json!({}))?;
    let mut rows = Vec::new();
    for section in v["sections"].as_array().into_iter().flatten() {
        for row in section["rows"].as_array().into_iter().flatten() {
            if row["var"].is_null() || !(all || row["shown"] == true) {
                continue;
            }
            let mut r = json!({ "var": row["var"], "label": row["label"], "section": section["name"], "type": row["type"], "value": config_value(&row["control"]) });
            if row["control"]["kind"] == "list" {
                r["choices"] = row["control"]["items"].clone();
            }
            if row["modified"] == true {
                r["modified"] = true.into();
            }
            if row["invalid"] == true {
                r["unused"] = true.into();
            }
            rows.push(r);
        }
    }
    Ok((json!({ "sets": v["sets"], "activeSet": v["activeSet"] }), rows))
}

fn get_config(a: &Value) -> Result<Value, String> {
    ready()?;
    let (sets, rows) = config_rows(opt_bool(a, "all") == Some(true))?;
    let filter = opt_str(a, "filter").map(str::to_lowercase);
    let rows: Vec<Value> = rows
        .into_iter()
        .filter(|r| {
            filter.as_ref().is_none_or(|f| ["var", "label", "section"].iter().any(|k| crate::ai::strip_colours(r[*k].as_str().unwrap_or("")).to_lowercase().contains(f)))
        })
        .collect();
    Ok(json!({ "sets": sets["sets"], "activeSet": sets["activeSet"], "options": rows }))
}

fn set_config(a: &Value) -> Result<Value, String> {
    ready()?;
    let var = req_str(a, "var")?;
    let value = a.get("value").cloned().ok_or("`value` is required")?;
    let (_, rows) = config_rows(true)?;
    let row = rows.iter().find(|r| r["var"] == var).ok_or_else(|| format!("no option {var}: get_config lists them"))?;
    let value = match (row["choices"].as_array(), &value) {
        (Some(choices), Value::String(s)) => {
            let want = s.trim().to_lowercase();
            let names: Vec<String> = choices.iter().map(|c| crate::ai::strip_colours(c.as_str().unwrap_or(""))).collect();
            // its text, or the one choice containing it
            let exact = names.iter().position(|n| n.to_lowercase() == want);
            let partial: Vec<usize> = (0..names.len()).filter(|i| names[*i].to_lowercase().contains(&want)).collect();
            let i = exact.or((partial.len() == 1).then(|| partial[0])).ok_or_else(|| format!("{var} takes one of: {}", names.join(", ")))?;
            json!(i + 1)
        }
        (None, Value::Number(n)) if row["type"] != "check" => n.to_string().into(),
        _ => value,
    };
    change("config.set", json!({ "var": var, "value": value }))?;
    let (_, rows) = config_rows(true)?;
    Ok(rows.into_iter().find(|r| r["var"] == var).unwrap_or(Value::Null))
}

fn list_config_sets(_: &Value) -> Result<Value, String> {
    ready()?;
    let sets = call("configsets.read", json!({}))?;
    let compare = call("configsets.compare", json!({})).unwrap_or(Value::Null);
    Ok(json!({ "sets": sets, "compare": compare }))
}

/// An account's id for an agent: its realm and name (a POESESSID is never given out), or its place among the realm's
/// nameless ones.
fn account_ids() -> Vec<(String, crate::account::Account)> {
    let mut nameless = std::collections::HashMap::<String, usize>::new();
    crate::account::accounts()
        .into_iter()
        .map(|acc| {
            let id = if acc.name.is_empty() {
                let n = nameless.entry(acc.realm.clone()).or_default();
                *n += 1;
                format!("{}:#{}", acc.realm, n)
            } else {
                format!("{}:{}", acc.realm, acc.name)
            };
            (id, acc)
        })
        .collect()
}

fn find_account(id: &str) -> Result<crate::account::Account, String> {
    account_ids()
        .into_iter()
        .find(|(i, _)| i.eq_ignore_ascii_case(id))
        .map(|(_, a)| a)
        .ok_or_else(|| format!("no account {id}: list_accounts gives them (an account is added in POBT's Import characters)"))
}

fn account_game(acc: &crate::account::Account) -> &'static str {
    if acc.poe2() || acc.wegame() { "poe2" } else { "poe1" }
}

fn characters_of(acc: &crate::account::Account) -> Vec<Value> {
    acc.characters
        .as_ref()
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|c| json!({ "name": c["name"], "class": c["class"], "level": c["level"], "league": c["league"] }))
        .collect()
}

fn list_accounts(_: &Value) -> Result<Value, String> {
    Ok(Value::Array(
        account_ids()
            .into_iter()
            .map(|(id, acc)| json!({ "id": id, "realm": acc.realm, "name": acc.name, "game": account_game(&acc), "listed": acc.updated, "characters": characters_of(&acc) }))
            .collect(),
    ))
}

/// Runs an account job (`account.rs`) to its end: its result, or its error.
fn account_job(kind: &str, request: crate::account::Request) -> Result<Value, String> {
    if !crate::account::start(kind, request) {
        return Err("POBT is already importing from an account: try again when it is done".into());
    }
    let deadline = Instant::now() + Duration::from_secs(300);
    loop {
        std::thread::sleep(Duration::from_millis(200));
        let Some(p) = crate::account::progress() else { return Err("the job vanished".into()) };
        match p.state.as_str() {
            "done" => return Ok(p.result),
            "failed" => {
                let hint = match p.error.as_str() {
                    "needSessid" => "this Tencent account needs its POESESSID again: enter it in POBT's Import characters",
                    "needShare" => "this WeGame account needs a new share link: enter it in POBT's Import characters",
                    "noCharacters" => "the account has no characters (or they are private)",
                    "noPob" => "Path of Building of this game is not installed",
                    "notFound" => "no such character",
                    "restart" => "POBT runs the other game's Path of Building: restart POBT first",
                    e => e,
                };
                return Err(hint.to_string());
            }
            _ if Instant::now() > deadline => return Err("the account's site took too long".into()),
            _ => {}
        }
    }
}

fn refresh_characters(a: &Value) -> Result<Value, String> {
    let acc = find_account(req_str(a, "account")?)?;
    let got = account_job("characters", crate::account::Request { account: acc, character: None, pob_dir: String::new() })?;
    let acc: crate::account::Account = serde_json::from_value(got).map_err(|e| e.to_string())?;
    Ok(json!({ "characters": characters_of(&acc) }))
}

/// `new`'s XML with `old`'s top-level elements `tags` in place of its own (or added): what a build imported again keeps
/// of the build it replaces.
fn keep_parts(new: &str, old: &str, tags: &[&str]) -> Result<String, String> {
    let new_doc = roxmltree::Document::parse(new).map_err(|e| format!("the new build: {e}"))?;
    let old_doc = roxmltree::Document::parse(old).map_err(|e| format!("the build replaced: {e}"))?;
    let new_root = new_doc.root_element();
    let end = new[..new_root.range().end].rfind("</").ok_or("the new build has no end")?;
    let mut edits: Vec<(std::ops::Range<usize>, &str)> = Vec::new();
    for tag in tags {
        let Some(kept) = old_doc.root_element().children().find(|n| n.has_tag_name(*tag)) else { continue };
        let text = &old[kept.range()];
        match new_root.children().find(|n| n.has_tag_name(*tag)) {
            Some(n) => edits.push((n.range(), text)),
            None => edits.push((end..end, text)),
        }
    }
    edits.sort_by_key(|(r, _)| std::cmp::Reverse(r.start));
    let mut out = new.to_string();
    for (range, text) in edits {
        out.replace_range(range, text);
    }
    Ok(out)
}

fn import_character(a: &Value) -> Result<Value, String> {
    let acc = find_account(req_str(a, "account")?)?;
    let name = req_str(a, "character")?;
    let character = acc
        .characters
        .as_ref()
        .and_then(Value::as_array)
        .and_then(|list| list.iter().find(|c| c["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name))))
        .cloned()
        .ok_or_else(|| format!("{name} is not among the account's characters: refresh_characters lists them again"))?;
    let game = account_game(&acc);
    let settings = crate::settings::Settings::load();
    let pob_dir = if game == "poe2" { settings.poe2_dir } else { settings.poe1_dir };
    let pob_dir = pob_dir.ok_or("Path of Building of this game is not installed")?;
    // the build opens in the Path of Building that runs: this game's
    if opt_bool(a, "open") != Some(false) && service::running_in(&pob_dir) == Some(false) {
        return Err("POBT runs the other game's Path of Building: switch the game in POBT first, or pass `open` false".into());
    }
    let made = account_job("export", crate::account::Request { account: acc, character: Some(character), pob_dir: pob_dir.display().to_string() })?;
    let (xml, root) = {
        let build = crate::account::BUILD.lock().unwrap();
        let build = build.as_ref().ok_or("POB made no build")?;
        (build.xml.clone(), build.file.parent().map(Path::to_path_buf).ok_or("no builds folder")?)
    };
    // `missing`: items this Path of Building does not know the bases of, left out of the build
    let mut out = json!({ "untranslated": made["untranslated"], "missing": made["missing"] });
    let mut saved: Option<PathBuf> = None;
    if let Some(to) = opt_str(a, "save_as") {
        let rel = Path::new(to);
        if rel.as_os_str().is_empty() || !rel.components().all(|c| matches!(c, std::path::Component::Normal(_))) {
            return Err(format!("{to}: not in the builds folder ({})", root.display()));
        }
        let mut file = root.join(rel);
        if !file.extension().is_some_and(|e| e.eq_ignore_ascii_case("xml")) {
            let mut n = file.file_name().unwrap_or_default().to_os_string();
            n.push(".xml");
            file.set_file_name(n);
        }
        let mut text = xml.clone();
        if file.exists() {
            if opt_bool(a, "replace") != Some(true) {
                return Err(format!("{} already exists: pass `replace` to update it", file.display()));
            }
            let keep: Vec<String> = match a.get("keep").and_then(Value::as_array) {
                Some(list) => list.iter().filter_map(|v| v.as_str()).map(str::to_string).collect(),
                None => vec!["notes".into(), "config".into()],
            };
            let tags: Vec<&str> = keep.iter().filter_map(|k| match k.as_str() { "notes" => Some("Notes"), "config" => Some("Config"), _ => None }).collect();
            let old = std::fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
            text = keep_parts(&xml, &old, &tags)?;
            out["kept"] = json!(keep);
        }
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        std::fs::write(&file, &text).map_err(|e| format!("{}: {e}", file.display()))?;
        out["path"] = file.display().to_string().into();
        saved = Some(file);
    }
    if opt_bool(a, "open") != Some(false) {
        ready()?;
        let summary = match &saved {
            Some(file) => call("openFile", json!({ "path": file.display().to_string(), "name": file.file_stem().map(|s| s.to_string_lossy().into_owned()) }))?,
            None => call("open", json!({ "xml": xml, "name": name }))?,
        };
        out["build"] = summary;
    } else if saved.is_none() {
        out["code"] = made["code"].clone();
    }
    Ok(out)
}

fn pob_call(a: &Value) -> Result<Value, String> {
    ready()?;
    let op = req_str(a, "op")?;
    let args = a.get("args").cloned().filter(Value::is_object).unwrap_or(json!({}));
    let v = call(op, args)?;
    let _ = call("settle", json!({}));
    Ok(v)
}

// ==== Resources

fn resources() -> Value {
    json!([
        { "uri": "pobt://build/digest", "name": "build-digest", "title": "The open build, digested", "description": "Everything an analyst reads of the build open in POBT: stats, skills, items, tree, configuration, notes.", "mimeType": "text/plain" },
        { "uri": "pobt://build/code", "name": "build-code", "title": "The open build's code", "description": "The build code of the build open in POBT, as POB's Import/Export tab gives it.", "mimeType": "text/plain" },
        { "uri": "pobt://build/notes", "name": "build-notes", "title": "The open build's notes", "mimeType": "text/plain" },
        { "uri": "pobt://builds", "name": "builds", "title": "The builds folder", "description": "Every build of Path of Building's builds folder.", "mimeType": "application/json" },
    ])
}

fn read_resource(params: &Value) -> Result<Value, (i64, String)> {
    let uri = params["uri"].as_str().unwrap_or("");
    let fail = |e: String| (-32603, e);
    let (mime, text) = match uri {
        "pobt://build/digest" => ("text/plain", get_build_digest(&json!({})).map_err(fail)?.as_str().unwrap_or("").to_string()),
        "pobt://build/code" => ("text/plain", get_build_code(&json!({})).map_err(fail)?["code"].as_str().unwrap_or("").to_string()),
        "pobt://build/notes" => {
            ready().map_err(fail)?;
            ("text/plain", crate::ai::strip_colours(call("notes.read", json!({})).map_err(fail)?.as_str().unwrap_or("")))
        }
        "pobt://builds" => ("application/json", list_builds(&json!({})).map_err(fail)?.to_string()),
        _ => return Err((-32002, format!("Resource not found: {uri}"))),
    };
    Ok(json!({ "contents": [{ "uri": uri, "mimeType": mime, "text": text }] }))
}

// ==== Prompts

fn prompts() -> Value {
    json!([
        { "name": "analyze_build", "title": "Analyse the open build", "description": "A full analysis of the build open in POBT, from POB's own numbers.",
          "arguments": [{ "name": "focus", "description": "what to look at most (damage, defences, bossing, mapping, budget...)", "required": false }] },
        { "name": "optimize_build", "title": "Optimise the open build", "description": "Improve the build open in POBT towards a goal, trying each change with POB and keeping what helps.",
          "arguments": [{ "name": "goal", "description": "what to improve: \"more DPS without losing life\", \"cap resistances\", ...", "required": true }, { "name": "limits", "description": "what not to change (items, keystones, budget...)", "required": false }] },
        { "name": "update_character_builds", "title": "Update builds from the game", "description": "Import an account's characters again and update their builds in the builds folder, keeping notes and configuration.",
          "arguments": [{ "name": "account", "description": "the account (list_accounts); every account when left out", "required": false }] },
    ])
}

fn get_prompt(params: &Value) -> Result<Value, (i64, String)> {
    let name = params["name"].as_str().unwrap_or("");
    let args = &params["arguments"];
    let arg = |k: &str| args[k].as_str().map(str::trim).filter(|s| !s.is_empty());
    let (description, text) = match name {
        "analyze_build" => (
            "Analyse the open build",
            format!(
                "Analyse the Path of Building build open in POBT. Start with get_build_digest, then look closer with get_stats, get_calcs \
                 (and get_calc_breakdown), get_skills, get_items, get_tree and get_config as needed. Base every claim on POB's numbers. Report: \
                 what the build is and how it deals damage; offence; defences (resistances, max hit, recovery, ailments); the weak points, most \
                 serious first; and concrete changes, each with what it should give.{}",
                arg("focus").map(|f| format!(" Focus most on: {f}.")).unwrap_or_default()
            ),
        ),
        "optimize_build" => (
            "Optimise the open build",
            format!(
                "Improve the Path of Building build open in POBT. Goal: {}.{} Read it first (get_build_digest, get_stats). Then try changes one \
                 at a time with POB: node_power and search_tree_nodes then allocate_nodes / deallocate_nodes; rank_support_gems then add_gem; \
                 set_config for the scenario; test_item before equip_item. After each change compare get_stats with before, and undo what does \
                 not help (deallocate the nodes, put the gem back). Recommend nothing you have not measured with POB. A support \
                 rank_support_gems lists as waiting for a condition, or as unknown, is not weak: POB's number leaves it out. Say what it \
                 waits for and what it gives then, and do not replace it for its +0%. Do not save_build unless I ask: tell me what you changed and the numbers \
                 before and after.",
                arg("goal").unwrap_or("a better build overall"),
                arg("limits").map(|l| format!(" Do not change: {l}.")).unwrap_or_default()
            ),
        ),
        "update_character_builds" => (
            "Update builds from the game",
            format!(
                "Update my Path of Building builds from the game. {} For each character: refresh_characters, then find its build in the builds \
                 folder (list_builds with its name as `filter`), and import_character with that path as `save_as` and `replace` true, which \
                 keeps the build's notes and configuration; a character with no build yet goes under a new name. Then get_build_digest and \
                 tell me what changed (level, items, tree, DPS, life) for each.",
                match arg("account") {
                    Some(acc) => format!("Use the account {acc}."),
                    None => "Use every account list_accounts gives.".into(),
                }
            ),
        ),
        _ => return Err((-32602, format!("Unknown prompt: {name}"))),
    };
    Ok(json!({ "description": description, "messages": [{ "role": "user", "content": { "type": "text", "text": text } }] }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post_json(body: Value) -> Reply {
        let raw = body.to_string();
        let text = format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{raw}", raw.len());
        let req = read_request(&mut text.as_bytes()).unwrap().unwrap();
        handle(&req)
    }

    fn body(r: &Reply) -> Value {
        serde_json::from_str(r.body.as_deref().unwrap_or("null")).unwrap()
    }

    #[test]
    fn initializes() {
        let r = post_json(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-03-26", "clientInfo": { "name": "test", "version": "1" }, "capabilities": {} } }));
        assert_eq!(r.status, 200);
        let v = body(&r);
        assert_eq!(v["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(v["result"]["serverInfo"]["name"], "pobt");
        assert!(r.headers.iter().any(|(n, _)| *n == "Mcp-Session-Id"));
        // a version not known: the latest
        let r = post_json(json!({ "jsonrpc": "2.0", "id": 2, "method": "initialize", "params": { "protocolVersion": "1999-01-01" } }));
        assert_eq!(body(&r)["result"]["protocolVersion"], PROTOCOLS[0]);
    }

    #[test]
    fn answers_notifications_and_batches() {
        let r = post_json(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }));
        assert_eq!((r.status, r.body.is_none()), (202, true));
        let r = post_json(json!([{ "jsonrpc": "2.0", "id": 1, "method": "ping" }, { "jsonrpc": "2.0", "method": "notifications/initialized" }]));
        let v = body(&r);
        assert_eq!(v.as_array().map(Vec::len), Some(1));
        assert_eq!(v[0]["result"], json!({}));
        let r = post_json(json!({ "jsonrpc": "2.0", "id": 3, "method": "nope" }));
        assert_eq!(body(&r)["error"]["code"], -32601);
    }

    #[test]
    fn lists_tools_resources_and_prompts() {
        let v = body(&post_json(json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" })));
        let tools = v["result"]["tools"].as_array().unwrap();
        let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
        for want in ["get_build_digest", "open_build", "import_character", "node_power", "pob_call"] {
            assert!(names.contains(&want), "{want}");
        }
        let unique: std::collections::HashSet<_> = names.iter().collect();
        assert_eq!(unique.len(), names.len());
        for t in tools {
            assert_eq!(t["inputSchema"]["type"], "object", "{}", t["name"]);
            // every required property is one it lists
            for r in t["inputSchema"]["required"].as_array().unwrap() {
                assert!(t["inputSchema"]["properties"].get(r.as_str().unwrap()).is_some(), "{}: {r}", t["name"]);
            }
        }
        let v = body(&post_json(json!({ "jsonrpc": "2.0", "id": 2, "method": "resources/list" })));
        assert!(v["result"]["resources"].as_array().is_some_and(|r| !r.is_empty()));
        let v = body(&post_json(json!({ "jsonrpc": "2.0", "id": 3, "method": "prompts/get", "params": { "name": "optimize_build", "arguments": { "goal": "more life" } } })));
        assert!(v["result"]["messages"][0]["content"]["text"].as_str().unwrap().contains("more life"));
        assert!(v["result"]["messages"][0]["content"]["text"].as_str().unwrap().contains("Recommend nothing you have not measured"));
        let v = body(&post_json(json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "no_such_tool" } })));
        assert_eq!(v["error"]["code"], -32602);
    }

    #[test]
    fn refuses_web_pages_and_other_paths() {
        let req = |head: &str| {
            let text = format!("{head}\r\nContent-Length: 2\r\n\r\n{{}}");
            handle(&read_request(&mut text.as_bytes()).unwrap().unwrap())
        };
        assert_eq!(req(&format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nOrigin: https://evil.example")).status, 403);
        assert_eq!(req("POST /mcp HTTP/1.1\r\nHost: evil.example").status, 403);
        assert_eq!(req(&format!("POST /mcp HTTP/1.1\r\nHost: localhost:{PORT}\r\nOrigin: http://localhost:3000")).status, 202);
        assert_eq!(req(&format!("POST /other HTTP/1.1\r\nHost: 127.0.0.1:{PORT}")).status, 404);
        assert_eq!(req(&format!("GET /mcp HTTP/1.1\r\nHost: 127.0.0.1:{PORT}")).status, 405);
    }

    /// Over a real connection: listening, an answer, and stopping.
    #[test]
    fn serves_over_http() {
        use std::io::Read;
        if !start().is_empty() {
            eprintln!("127.0.0.1:{PORT} taken (a POBT running?): skipped");
            return;
        }
        let body = r#"{"jsonrpc":"2.0","id":7,"method":"ping"}"#;
        let mut conn = TcpStream::connect(("127.0.0.1", PORT)).unwrap();
        write!(conn, "POST /mcp HTTP/1.1
Host: 127.0.0.1:{PORT}
Accept: application/json, text/event-stream
Content-Type: application/json
Connection: close
Content-Length: {}

{body}", body.len()).unwrap();
        let mut answer = String::new();
        conn.read_to_string(&mut answer).unwrap();
        assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
        assert!(answer.ends_with(r#"{"id":7,"jsonrpc":"2.0","result":{}}"#), "{answer}");
        assert!(info().contains(r#""listening":true"#));
        stop();
        assert!(info().contains(r#""listening":false"#));
        assert_eq!(start(), "", "listens again once stopped");
        stop();
    }

    #[test]
    fn keeps_notes_and_config_of_the_build_replaced() {
        let new = r#"<?xml version="1.0"?><PathOfBuilding><Build level="90"/><Notes>new</Notes><Items/></PathOfBuilding>"#;
        let old = r#"<PathOfBuilding><Build level="80"/><Notes>my notes &amp; plans</Notes><Config><Input name="enemyIsBoss" string="Pinnacle"/></Config></PathOfBuilding>"#;
        let out = keep_parts(new, old, &["Notes", "Config"]).unwrap();
        assert!(out.contains(r#"<Build level="90"/>"#), "{out}");
        assert!(out.contains("<Notes>my notes &amp; plans</Notes>") && !out.contains("<Notes>new"), "{out}");
        assert!(out.ends_with(r#"<Config><Input name="enemyIsBoss" string="Pinnacle"/></Config></PathOfBuilding>"#), "{out}");
        roxmltree::Document::parse(&out).unwrap();
    }

    fn call_tool_text(name: &str, args: Value) -> (bool, String) {
        let v = call_tool(&json!({ "name": name, "arguments": args })).unwrap();
        (v["isError"] == true, v["content"][0]["text"].as_str().unwrap_or("").to_string())
    }

    /// The tools on a real Path of Building: needs `POB_DIR` and `POBT_TEST_BUILD` (a build's XML); skipped without.
    #[test]
    fn drives_a_build() {
        let (Some(dir), Some(xml)) = (std::env::var_os("POB_DIR"), std::env::var_os("POBT_TEST_BUILD")) else {
            eprintln!("POB_DIR or POBT_TEST_BUILD not set: skipped");
            return;
        };
        let _one = service::tests::one_at_a_time();
        assert_eq!(service::start(PathBuf::from(dir)), "");
        let xml = std::fs::read_to_string(xml).unwrap();
        let (err, text) = call_tool_text("open_build", json!({ "xml": xml, "name": "MCP test" }));
        assert!(!err, "{text}");
        let check = |name: &str, args: Value| -> String {
            let (err, text) = call_tool_text(name, args);
            let end = text.char_indices().nth(1500).map_or(text.len(), |(i, _)| i);
            eprintln!("== {name}: {}", &text[..end]);
            assert!(!err, "{name}: {text}");
            text
        };
        assert!(check("get_build_digest", json!({})).contains("Life"));
        check("pobt_status", json!({}));
        check("get_build_overview", json!({}));
        let stats: Value = serde_json::from_str(&check("get_stats", json!({ "filter": "life" }))).unwrap();
        assert!(stats["player"]["Life"].is_number(), "{stats}");
        let skills: Value = serde_json::from_str(&check("get_skills", json!({}))).unwrap();
        check("get_items", json!({}));
        let tree: Value = serde_json::from_str(&check("get_tree", json!({}))).unwrap();
        assert!(tree["pointsUsed"].as_i64().is_some_and(|p| p > 0), "{tree}");
        let found: Value = serde_json::from_str(&check("search_tree_nodes", json!({ "query": "life", "unallocated": true, "limit": 3 }))).unwrap();
        let id = found["nodes"][0]["id"].as_i64().unwrap();
        let used = tree["pointsUsed"].as_i64().unwrap();
        let after: Value = serde_json::from_str(&check("allocate_nodes", json!({ "ids": [id] }))).unwrap();
        assert!(after["pointsUsed"].as_i64().unwrap() > used, "{after}");
        let back: Value = serde_json::from_str(&check("deallocate_nodes", json!({ "ids": [id] }))).unwrap();
        assert!(back["pointsUsed"].as_i64().unwrap() < after["pointsUsed"].as_i64().unwrap(), "{back}");
        check("get_config", json!({}));
        check("set_config", json!({ "var": "enemyIsBoss", "value": "Uber" }));
        check("get_calcs", json!({ "filter": "life" }));
        check("list_config_sets", json!({}));
        check("get_notes", json!({}));
        check("set_notes", json!({ "text": "from MCP" }));
        assert!(check("get_notes", json!({})).contains("from MCP"));
        let group = json!({ "gems": [{ "name": "Fireball", "level": 20 }, { "name": "Added Fire Damage" }], "label": "MCP" });
        let made: Value = serde_json::from_str(&check("add_skill_group", group)).unwrap();
        assert_eq!(made["gems"].as_array().map(Vec::len), Some(2), "{made}");
        let g = made["index"].as_i64().unwrap();
        check("update_gem", json!({ "group": g, "gem": 1, "quality": 20 }));
        let ranked: Value = serde_json::from_str(&check("rank_support_gems", json!({ "group": g, "limit": 5 }))).unwrap();
        assert!(ranked["waiting"].is_array() && ranked["not_checked"].is_number(), "{ranked}");
        assert!(ranked["unknown"].as_array().is_some_and(|u| !u.is_empty()), "{ranked}");
        assert!(ranked["waiting"].as_array().unwrap().iter().all(|w| w["name"].is_string() && w["conditions"].is_array()), "{ranked}");
        check("delete_skill_group", json!({ "group": g }));
        let _ = skills;
        check("test_item", json!({ "text": "Rarity: Rare\nDoom Loop\nLeather Belt\n--------\n+40 to maximum Life\n+30% to Fire Resistance" }));
        check("node_power", json!({ "stat": "Life", "depth": 5, "limit": 5 }));
        check("get_build_code", json!({}));
        check("list_builds", json!({}));
        check("pob_operations", json!({}));
    }
}
