//! Builds analysed by an AI already on the user's machine: Claude Code (`claude`) or Codex (`codex`), found on the
//! PATH. The build, a POB `.xml` or a build code, is boiled down to what an analyst reads (POB's computed stats,
//! skills, items, tree, configuration, and the build editor's engine analyses when it sends them) and given to the
//! agent on stdin, with no tools; its answer is a report as JSON: the facts POB gave, what is inferred from them, what
//! is missing, a score by dimension, an analysis of each focus the user chose, and the actions to take. Each finished
//! report is kept in the history (POBT's settings folder, `ai-history/`) and beside its build (`<name>.ai.json`).

use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::account::Entry;

/// An agent the user has: `id` "claude" or "codex", and where its program is.
#[derive(Debug, Clone, Serialize)]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub path: String,
}

const AGENTS: [(&str, &str); 2] = [("claude", "Claude Code"), ("codex", "Codex")];

/// The agents on the PATH (or where their installers put them), Claude Code first.
pub fn agents() -> Vec<Agent> {
    AGENTS
        .iter()
        .filter_map(|(id, name)| find_program(id).map(|p| Agent { id: id.to_string(), name: name.to_string(), path: p.display().to_string() }))
        .collect()
}

/// `name`'s program on the PATH: on Windows a `.exe`, or the `.cmd` npm makes.
pub(crate) fn find_program(name: &str) -> Option<PathBuf> {
    let exts: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ".bat"] } else { &[""] };
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    // Where Claude Code's own installer puts it, which a program started from the desktop may not have on its PATH.
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".local").join("bin"));
        dirs.push(home.join(".claude").join("local"));
    }
    if let Some(data) = dirs::data_dir() {
        dirs.push(data.join("npm"));
    }
    dirs.iter().flat_map(|d| exts.iter().map(move |e| d.join(format!("{name}{e}")))).find(|p| p.is_file())
}

/// A folder of builds: where POB keeps them (its `buildPath`, or `Builds` beside its settings), and what is in it.
#[derive(Debug, Clone, Serialize)]
pub struct Root {
    pub root: String,
    pub tree: Vec<Entry>,
}

/// POB's builds folders: each of `pob_dirs` (a portable POB) and the user's documents' (an installed one), as each
/// one's `Settings.xml` names it or by default, those there.
pub fn roots(pob_dirs: &[PathBuf]) -> Vec<Root> {
    let mut bases: Vec<PathBuf> = pob_dirs.to_vec();
    if let Some(docs) = dirs::document_dir() {
        bases.push(docs.join("Path of Building"));
        bases.push(docs.join("Path of Building (PoE2)"));
    }
    let mut seen: Vec<PathBuf> = Vec::new();
    for base in bases {
        let set = std::fs::read_to_string(base.join("Settings.xml")).ok().and_then(|xml| build_path(&xml));
        for dir in set.into_iter().chain([base.join("Builds")]) {
            let key = std::fs::canonicalize(&dir).unwrap_or_else(|_| dir.clone());
            if dir.is_dir() && !seen.contains(&key) {
                seen.push(key);
            }
        }
    }
    seen.into_iter()
        .map(|dir| {
            let shown = dir.display().to_string();
            let shown = shown.strip_prefix(r"\\?\").unwrap_or(&shown).to_string();
            Root { tree: crate::account::entries(&dir, "", 6, &mut 2000), root: shown }
        })
        .collect()
}

/// The `buildPath` POB's `Settings.xml` sets, if one.
fn build_path(xml: &str) -> Option<PathBuf> {
    let doc = roxmltree::Document::parse(xml).ok()?;
    let path = doc.descendants().find_map(|n| n.attribute("buildPath"))?.trim();
    (!path.is_empty()).then(|| PathBuf::from(path.trim_end_matches(['/', '\\'])))
}

/// What to analyse: the build at `path` (a POB `.xml`) or the build `code`, by `agent`, its words in `language`
/// ("Simplified Chinese"…), `question` the user's own, if any.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Request {
    pub agent: String,
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub language: String,
    #[serde(default)]
    pub question: String,
    /// The build's name, for one given as a code.
    #[serde(default)]
    pub name: String,
    /// The build's file to keep the report beside (`<name>.ai.json`, see [`saved_path`]) once done; "" for none.
    #[serde(default)]
    pub save_to: String,
    /// The skill to analyse, as POB's sidebar names its socket group; "" for the main one.
    #[serde(default)]
    pub skill: String,
    /// The focuses the user chose ([`FOCUSES`]' keys), each analysed in depth.
    #[serde(default)]
    pub focus: Vec<String>,
    /// "fast" or "deep": the agent's model and how hard it thinks ([`depth_args`]).
    #[serde(default)]
    pub depth: String,
    /// What POB's engine worked out of the open build, as the build editor sends it: `multipliers`
    /// (`multipliers.analyze`), `affixes` (`{ dps, ehp }`, `affixes.analyze`'s), `tree` (`{ keystones, notables,
    /// ascendancy }`), and `missing` (`{ <name>: why }`, those it could not get).
    #[serde(default)]
    pub facts: Value,
    /// A report to write again in `language` (a translation) instead of analysing, kept under `id` as made at `finished`.
    #[serde(default)]
    pub translate: Value,
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub finished: u64,
}

/// The analysis running or last run. `state`: "running", "done", "failed" or "cancelled"; `step`: "reading" (the
/// build), "starting" (the agent), "waiting" (for its first words), "thinking", "writing" (its answer), "parsing" (the
/// report in it); `activity`: the last of what it streams; `received`: how many characters of its answer have come;
/// `report`: its answer as JSON, else `raw`, its text; `finished`: when it ended (Unix seconds); `save_to`: the
/// build's file the report is kept beside, if any.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Progress {
    pub state: String,
    pub agent: String,
    pub build: String,
    pub step: String,
    pub activity: String,
    pub received: usize,
    pub error: String,
    pub report: Value,
    pub raw: String,
    pub finished: u64,
    pub language: String,
    pub question: String,
    pub save_to: String,
    /// The skill analysed ("" the main one), the focuses chosen, the depth, and the report's id in the history.
    pub skill: String,
    pub focus: Vec<String>,
    pub depth: String,
    pub id: String,
}

/// A job of an agent's, one at a time: how far it is, the agent's process while it runs (to stop it), and whether it
/// was stopped. The analysis has one, the translation (`trfill`) another.
pub struct Job {
    progress: Mutex<Option<Progress>>,
    child: Mutex<Option<Arc<Mutex<Child>>>>,
    cancel: AtomicBool,
}

impl Job {
    pub const fn new() -> Self {
        Self { progress: Mutex::new(None), child: Mutex::new(None), cancel: AtomicBool::new(false) }
    }

    pub fn progress(&self) -> Option<Progress> {
        self.progress.lock().unwrap().clone()
    }

    pub fn update(&self, f: impl FnOnce(&mut Progress)) {
        if let Some(p) = self.progress.lock().unwrap().as_mut() {
            f(p);
        }
    }

    pub fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::SeqCst)
    }

    /// Starts `work` in the background from `first` (as "running"); false while one runs. Its result is the report
    /// (JSON) and the agent's text; `then` sees the job once it has ended.
    pub fn start(
        &'static self,
        first: Progress,
        work: impl FnOnce() -> Result<(Value, String), String> + Send + 'static,
        then: impl FnOnce(&Progress) + Send + 'static,
    ) -> bool {
        {
            let mut job = self.progress.lock().unwrap();
            if job.as_ref().is_some_and(|p| p.state == "running") {
                return false;
            }
            *job = Some(Progress { state: "running".into(), ..first });
        }
        self.cancel.store(false, Ordering::SeqCst);
        std::thread::spawn(move || {
            let out = work();
            if let Err(e) = &out {
                log::warn!("ai: {e}");
            }
            let cancelled = self.cancelled();
            let finished = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            self.update(|p| {
                p.finished = finished;
                match out {
                    _ if cancelled => p.state = "cancelled".into(),
                    Ok((report, raw)) => {
                        p.state = "done".into();
                        p.report = report;
                        p.raw = raw;
                    }
                    Err(e) => {
                        p.state = "failed".into();
                        p.error = e;
                    }
                }
            });
            if let Some(p) = self.progress() {
                then(&p);
            }
        });
        true
    }

    /// Stops the job running, if one.
    pub fn cancel(&self) {
        self.cancel.store(true, Ordering::SeqCst);
        if let Some(child) = self.child.lock().unwrap().as_ref() {
            kill(&mut child.lock().unwrap());
        }
    }
}

static ANALYSIS: Job = Job::new();

pub fn progress() -> Option<Progress> {
    ANALYSIS.progress()
}

/// Starts an analysis (or, with `translate`, a translation of a report) in the background; false while one runs.
pub fn start(request: Request) -> bool {
    let translating = !request.translate.is_null();
    let first = Progress {
        agent: request.agent.clone(),
        build: request.name.clone(),
        step: if translating { "starting" } else { "reading" }.into(),
        language: request.language.clone(),
        question: request.question.clone(),
        save_to: request.save_to.clone(),
        skill: request.skill.clone(),
        focus: request.focus.clone(),
        depth: request.depth.clone(),
        id: if translating && !request.id.is_empty() { request.id.clone() } else { new_id() },
        ..Default::default()
    };
    let made = request.finished;
    ANALYSIS.start(first, move || if translating { translate(&request) } else { analyse(&request) }, move |p| {
        if p.state != "done" {
            return;
        }
        // A translation is the same report: it keeps the time it was made
        let mut p = p.clone();
        if translating && made > 0 {
            p.finished = made;
            ANALYSIS.update(|q| q.finished = made);
        }
        if let Err(e) = remember(&p) {
            log::warn!("ai: keeping the report in the history: {e}");
        }
        // Kept beside its build, to be shown when the build is opened again (a translation, when it is of the one there)
        let build = Path::new(&p.save_to);
        if !p.save_to.is_empty() && (!translating || saved(build).is_some_and(|k| k.id == p.id)) {
            if let Err(e) = save(build, &p) {
                log::warn!("ai: keeping the report beside {}: {e}", p.save_to);
            }
        }
    })
}

/// A new report's id in the history: when it began, in milliseconds.
fn new_id() -> String {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0).to_string()
}

/// Where the history is kept: `ai-history/` in POBT's settings folder, one `<id>.json` per report.
fn history_dir() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("pobt").join("ai-history"))
}

/// Keeps a finished report in the history.
fn remember(p: &Progress) -> Result<(), String> {
    remember_in(&history_dir().ok_or("no settings folder")?, p)
}

fn remember_in(dir: &Path, p: &Progress) -> Result<(), String> {
    if !valid_id(&p.id) {
        return Err(format!("bad id {:?}", p.id));
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut kept = p.clone();
    kept.activity.clear();
    let json = serde_json::to_string(&kept).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{}.json", p.id)), json).map_err(|e| e.to_string())
}

/// An id is a file's name in the history: digits only.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())
}

/// What the history is asked (`op` "list", "delete", "clear" or "put"): `build`, a build's file or name, limits it to that
/// build's reports ("" all); `id`, the report deleted; `entry`, a report kept again (once POB has recalculated its
/// actions). Each answers with the reports, newest first.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct HistoryRequest {
    pub op: String,
    pub build: String,
    pub id: String,
    pub entry: Option<Progress>,
}

/// Answers `req` from the history: the reports listed (after a delete or clear, those left).
pub fn history(req: &HistoryRequest) -> Vec<Progress> {
    history_dir().map(|dir| history_in(&dir, req)).unwrap_or_default()
}

fn history_in(dir: &Path, req: &HistoryRequest) -> Vec<Progress> {
    if let ("put", Some(entry)) = (req.op.as_str(), &req.entry) {
        if let Err(e) = remember_in(dir, entry) {
            log::warn!("ai: keeping the report in the history: {e}");
        }
    }
    let of_build = |p: &Progress| req.build.is_empty() || p.save_to == req.build || (p.save_to.is_empty() && p.build == req.build);
    let mut all: Vec<Progress> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| serde_json::from_str::<Progress>(&std::fs::read_to_string(e.path()).ok()?).ok())
        .filter(|p| valid_id(&p.id) && of_build(p))
        .collect();
    match req.op.as_str() {
        "delete" if valid_id(&req.id) => {
            let _ = std::fs::remove_file(dir.join(format!("{}.json", req.id)));
            all.retain(|p| p.id != req.id);
        }
        "clear" => {
            for p in all.drain(..) {
                let _ = std::fs::remove_file(dir.join(format!("{}.json", p.id)));
            }
        }
        _ => {}
    }
    all.sort_by(|a, b| b.finished.cmp(&a.finished).then_with(|| b.id.cmp(&a.id)));
    all
}

/// Where the report of the build in `build` (`<name>.xml`) is kept: `<name>.ai.json` beside it.
pub fn saved_path(build: &Path) -> PathBuf {
    build.with_extension("ai.json")
}

/// The report kept beside the build in `build`, if one.
pub fn saved(build: &Path) -> Option<Progress> {
    serde_json::from_str(&std::fs::read_to_string(saved_path(build)).ok()?).ok()
}

/// Keeps `report` beside the build in `build`.
pub fn save(build: &Path, report: &Progress) -> Result<(), String> {
    let mut kept = report.clone();
    kept.save_to = build.display().to_string();
    kept.activity.clear();
    let json = serde_json::to_string_pretty(&kept).map_err(|e| e.to_string())?;
    std::fs::write(saved_path(build), json).map_err(|e| e.to_string())
}

/// Stops the analysis running, if one.
pub fn cancel() {
    ANALYSIS.cancel();
}

/// The agent's process and what it started: npm's `.cmd` runs node under `cmd`, which killing alone leaves going.
fn kill(child: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &child.id().to_string()]).creation_flags(CREATE_NO_WINDOW).status();
    }
    let _ = child.kill();
}

#[cfg(windows)]
pub(crate) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn analyse(req: &Request) -> Result<(Value, String), String> {
    let (name, xml) = read_build(req)?;
    if !name.is_empty() {
        ANALYSIS.update(|p| p.build = name.clone());
    }
    let digest = digest(&xml)?;
    let prompt = prompt(&digest, req);
    let text = run_agent_at(&ANALYSIS, &req.agent, &prompt, None, &req.depth)?;
    ANALYSIS.update(|p| p.step = "parsing".into());
    Ok(match report(&text) {
        Some(report) => (report, text),
        None => (Value::Null, text),
    })
}

/// `req.translate`, a report, written again in `req.language` by the same kind of agent, at the fast depth.
fn translate(req: &Request) -> Result<(Value, String), String> {
    let text = run_agent_at(&ANALYSIS, &req.agent, &translate_prompt(&req.translate, &req.language), None, "fast")?;
    ANALYSIS.update(|p| p.step = "parsing".into());
    report(&text).map(|r| (r, text)).ok_or_else(|| "badTranslation".to_string())
}

/// The build's name and XML.
fn read_build(req: &Request) -> Result<(String, String), String> {
    if !req.code.trim().is_empty() {
        let xml = decode_code(&req.code).ok_or("badCode")?;
        return Ok((String::new(), xml));
    }
    let path = Path::new(&req.path);
    let xml = std::fs::read_to_string(path).map_err(|_| "noBuild".to_string())?;
    let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    Ok((name, xml))
}

/// A POB build code (URL-safe base64 of the zlib'd XML) as its XML.
pub fn decode_code(code: &str) -> Option<String> {
    let code: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    let code = code.replace('+', "-").replace('/', "_");
    let bytes = base64::engine::GeneralPurpose::new(
        &base64::alphabet::URL_SAFE,
        base64::engine::GeneralPurposeConfig::new().with_decode_padding_mode(base64::engine::DecodePaddingMode::Indifferent),
    )
    .decode(code.trim_end_matches('='))
    .ok()?;
    let mut xml = String::new();
    flate2::read::ZlibDecoder::new(&bytes[..]).read_to_string(&mut xml).ok()?;
    xml.contains("<PathOfBuilding").then_some(xml)
}

/// What an analyst reads of a POB build, as text: the character, the stats POB computed, the skills, the items
/// worn, the tree in brief, the configuration and the notes.
pub fn digest(xml: &str) -> Result<String, String> {
    let doc = roxmltree::Document::parse(xml).map_err(|_| "badBuild".to_string())?;
    let root = doc.root_element();
    let build = child(root, "Build").ok_or("badBuild")?;
    let attr = |n: roxmltree::Node<'_, '_>, a: &str| n.attribute(a).unwrap_or("").to_string();
    let mut out = String::new();
    let mut line = |s: String| {
        out.push_str(&s);
        out.push('\n');
    };

    line("# Character".into());
    line(format!("Level {} {} / {}", attr(build, "level"), attr(build, "className"), attr(build, "ascendClassName")));
    for a in ["targetVersion", "bandit", "pantheonMajorGod", "pantheonMinorGod"] {
        if let Some(v) = build.attribute(a) {
            line(format!("{a}: {v}"));
        }
    }

    line("\n# Stats Path of Building computed (main skill, configuration below)".into());
    for s in build.children().filter(|c| c.has_tag_name("PlayerStat")) {
        let value = s.attribute("value").unwrap_or("");
        let value = value.parse::<f64>().map(|v| format!("{}", (v * 100.0).round() / 100.0)).unwrap_or(value.to_string());
        line(format!("{}: {value}", attr(s, "stat")));
    }
    for minion in build.children().filter(|c| c.has_tag_name("MinionStat")) {
        line(format!("Minion {}: {}", attr(minion, "stat"), attr(minion, "value")));
    }

    if let Some(skills) = child(root, "Skills") {
        line("\n# Skills (socket groups; * the main one)".into());
        let main: usize = build.attribute("mainSocketGroup").and_then(|v| v.parse().ok()).unwrap_or(0);
        let active = skills.attribute("activeSkillSet").unwrap_or("1");
        // POB 2.x keeps them in skill sets; older builds right in `Skills`.
        let set = skills.children().filter(|c| c.has_tag_name("SkillSet")).find(|s| s.attribute("id") == Some(active)).unwrap_or(skills);
        for (i, skill) in set.children().filter(|c| c.has_tag_name("Skill")).enumerate() {
            let gems: Vec<String> = skill
                .children()
                .filter(|g| g.has_tag_name("Gem"))
                .map(|g| {
                    let name = g.attribute("nameSpec").filter(|n| !n.is_empty()).or(g.attribute("skillId")).unwrap_or("?");
                    let off = if g.attribute("enabled") == Some("false") { " (off)" } else { "" };
                    format!("{name} {}/{}{off}", attr(g, "level"), attr(g, "quality"))
                })
                .collect();
            if gems.is_empty() {
                continue;
            }
            let mark = if i + 1 == main { "*" } else { "-" };
            let off = if skill.attribute("enabled") == Some("false") { " (disabled)" } else { "" };
            let label = attr(skill, "label");
            let label = if label.is_empty() { String::new() } else { format!("{label}: ") };
            line(format!("{mark} [{}] {label}{}{off}", attr(skill, "slot"), gems.join(", ")));
        }
    }

    if let Some(items) = child(root, "Items") {
        let by_id: std::collections::HashMap<&str, roxmltree::Node<'_, '_>> =
            items.children().filter(|c| c.has_tag_name("Item")).filter_map(|i| Some((i.attribute("id")?, i))).collect();
        let active = items.attribute("activeItemSet").unwrap_or("1");
        let set = items.children().filter(|c| c.has_tag_name("ItemSet")).find(|s| s.attribute("id") == Some(active)).unwrap_or(items);
        let mut slots: Vec<(String, &str)> = set
            .children()
            .filter(|c| c.has_tag_name("Slot"))
            .filter_map(|s| Some((attr(s, "name"), s.attribute("itemId").filter(|id| *id != "0")?)))
            .collect();
        // The jewels in the tree.
        if let Some(tree) = child(root, "Tree") {
            let spec = active_spec(tree);
            for socket in spec.into_iter().flat_map(|s| s.descendants().filter(|c| c.has_tag_name("Socket"))) {
                if let Some(id) = socket.attribute("itemId").filter(|id| *id != "0") {
                    slots.push((format!("Tree jewel (node {})", attr(socket, "nodeId")), id));
                }
            }
        }
        line("\n# Items worn".into());
        for (slot, id) in slots {
            let Some(item) = by_id.get(id) else { continue };
            line(format!("## {slot}"));
            for text in item_text(*item) {
                line(text);
            }
        }
    }

    if let Some(spec) = child(root, "Tree").and_then(active_spec) {
        line("\n# Passive tree".into());
        let nodes = spec.attribute("nodes").map(|n| n.split(',').filter(|s| !s.is_empty()).count()).unwrap_or(0);
        let masteries = spec.attribute("masteryEffects").map(|m| m.matches('{').count()).unwrap_or(0);
        line(format!("{} ({}): {nodes} nodes allocated, {masteries} masteries", attr(spec, "title"), attr(spec, "treeVersion")));
        line("Its keystones and notables: the engine's tree below, when given.".into());
    }

    if let Some(config) = child(root, "Config") {
        line("\n# Configuration (the conditions POB's stats assume)".into());
        let active = config.attribute("activeConfigSet");
        let set = config.children().filter(|c| c.has_tag_name("ConfigSet")).find(|s| s.attribute("id") == active).unwrap_or(config);
        for input in set.children().filter(|c| c.has_tag_name("Input")) {
            let value = ["boolean", "number", "string"].iter().find_map(|k| input.attribute(*k)).unwrap_or("");
            line(format!("{}: {value}", attr(input, "name")));
        }
    }

    if let Some(notes) = child(root, "Notes").and_then(|n| n.text()).map(str::trim).filter(|n| !n.is_empty()) {
        line("\n# The author's notes".into());
        line(strip_colours(notes).chars().take(3000).collect());
    }
    Ok(out)
}

/// A socket group of a build, as POB's sidebar lists it to choose the main skill: `group` its number there (1 the
/// first), `label` its label or its active skills' names, `main` whether it is the main one.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SkillGroup {
    pub group: usize,
    pub label: String,
    pub main: bool,
}

/// The socket groups of a POB build's skill set in use that have an active skill.
pub fn skills(xml: &str) -> Vec<SkillGroup> {
    let Ok(doc) = roxmltree::Document::parse(xml) else { return Vec::new() };
    let root = doc.root_element();
    let main: usize = child(root, "Build").and_then(|b| b.attribute("mainSocketGroup")).and_then(|v| v.parse().ok()).unwrap_or(1);
    let Some(skills) = child(root, "Skills") else { return Vec::new() };
    let active = skills.attribute("activeSkillSet").unwrap_or("1");
    let set = skills.children().filter(|c| c.has_tag_name("SkillSet")).find(|s| s.attribute("id") == Some(active)).unwrap_or(skills);
    set.children()
        .filter(|c| c.has_tag_name("Skill"))
        .enumerate()
        .filter_map(|(i, skill)| {
            let actives: Vec<&str> = skill
                .children()
                .filter(|g| g.has_tag_name("Gem") && !g.attribute("skillId").unwrap_or("").starts_with("Support") && !g.attribute("gemId").unwrap_or("").contains("SupportGem"))
                .filter_map(|g| g.attribute("nameSpec").filter(|n| !n.is_empty()).or(g.attribute("skillId")))
                .collect();
            if actives.is_empty() {
                return None;
            }
            let label = skill.attribute("label").map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).unwrap_or_else(|| actives.join(", "));
            Some(SkillGroup { group: i + 1, label, main: i + 1 == main })
        })
        .collect()
}

/// The socket groups of the build at `path` (a POB `.xml`) or in the build `code`.
pub fn skills_of(path: &str, code: &str) -> Vec<SkillGroup> {
    let req = Request { path: path.into(), code: code.into(), ..Default::default() };
    read_build(&req).map(|(_, xml)| skills(&xml)).unwrap_or_default()
}

/// `n`'s first child named `tag`.
fn child<'a, 'i>(n: roxmltree::Node<'a, 'i>, tag: &str) -> Option<roxmltree::Node<'a, 'i>> {
    n.children().find(|c| c.has_tag_name(tag))
}

/// The passive tree in use.
fn active_spec<'a, 'i>(tree: roxmltree::Node<'a, 'i>) -> Option<roxmltree::Node<'a, 'i>> {
    let specs: Vec<_> = tree.children().filter(|c| c.has_tag_name("Spec")).collect();
    let active: usize = tree.attribute("activeSpec").and_then(|v| v.parse().ok()).unwrap_or(1);
    specs.get(active.saturating_sub(1)).or(specs.first()).copied()
}

/// An item's text as POB shows it: its rarity, name and base, item level, quality and sockets, then its mods (those
/// of the variant chosen), each implicit, crafted, fractured or enchanted one marked so; no blank lines, no mod ids.
fn item_text(item: roxmltree::Node<'_, '_>) -> Vec<String> {
    let text: String = item.children().filter(|c| c.is_text()).filter_map(|c| c.text()).collect();
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let variant = lines.iter().find_map(|l| l.strip_prefix("Selected Variant:")).map(str::trim);
    // The implicits left to come once POB's `Implicits: n` line has been passed, before which come no mods
    let mut implicits: Option<usize> = None;
    let mut out = Vec::new();
    for l in lines {
        if let Some(n) = l.strip_prefix("Implicits:") {
            implicits = Some(n.trim().parse().unwrap_or(0));
            continue;
        }
        if ["Unique ID:", "LevelReq:", "Prefix:", "Suffix:", "Catalyst", "Variant:", "Selected Variant:", "Has Alt Variant"].iter().any(|p| l.starts_with(p)) {
            continue;
        }
        let mut tags: Vec<&str> = Vec::new();
        let mut rest = l;
        while rest.starts_with('{') {
            let Some(end) = rest.find('}') else { break };
            tags.push(&rest[1..end]);
            rest = &rest[end + 1..];
        }
        let implicit = match implicits.as_mut() {
            Some(n) if *n > 0 => {
                *n -= 1;
                true
            }
            _ => false,
        };
        // A mod of another variant than the one chosen
        if let (Some(v), Some(of)) = (variant, tags.iter().find_map(|t| t.strip_prefix("variant:"))) {
            if !of.split(',').any(|x| x.trim() == v) {
                continue;
            }
        }
        let marks: Vec<&str> = implicit.then_some("implicit").into_iter().chain(["crafted", "fractured", "enchant"].into_iter().filter(|m| tags.contains(m))).collect();
        out.push(if marks.is_empty() { rest.to_string() } else { format!("{rest} ({})", marks.join(", ")) });
    }
    out
}

/// POB's colour codes (`^7`, `^xRRGGBB`) out.
pub(crate) fn strip_colours(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '^' {
            match chars.peek() {
                Some(d) if d.is_ascii_digit() => {
                    chars.next();
                    continue;
                }
                Some('x') => {
                    chars.next();
                    for _ in 0..6 {
                        chars.next();
                    }
                    continue;
                }
                _ => {}
            }
        }
        out.push(c);
    }
    out
}

/// The dimensions of a report, in their order: each scored, together the overall evaluation.
pub const DIMENSIONS: [&str; 6] = ["offence", "defence", "recovery", "ailments", "utility", "gear"];

/// The focuses the user may choose, each analysed in depth: its key, and what the agent is asked of it.
pub const FOCUSES: [(&str, &str); 18] = [
    ("mechanics", "Damage mechanics explained for a newcomer: how this skill's damage is made and scaled (base damage, added, increased vs more, crit, conversion, damage over time), with this build's own numbers as the examples."),
    ("multipliers", "Balance of the DPS multipliers: which multiplier zones (base, added/extra, increased, more, crit, enemy damage taken, attack/cast rate) carry the damage and which are underinvested; where one more point of investment gives the most."),
    ("survival", "Survivability: the life/ES pool, maximum hit taken by damage type, resistances and their overcap, armour, evasion, block, suppression, damage reduction and avoidance; the layers missing and the deaths most likely."),
    ("gems", "Gem synergy: whether each support suits the skill (its tags and mechanics), wasted or conflicting supports, gem levels and quality, better supports or alternates."),
    ("ailments", "Ailments in depth: the ailments the build inflicts (chance, effect, duration) and those it is exposed to (freeze, shock, ignite, bleed, poison, stun, curses), immunities and their sources."),
    ("skill", "The analysed skill's mechanics: how it hits, repeats, chains, pierces, triggers or channels, its tags and the interactions this build relies on."),
    ("levelling", "Upgrade priority: the order to improve the build in (gem levels, passive points, gear slots, cluster jewels, ascendancy), cheapest high-value first."),
    ("recovery", "The recovery chain: life/ES regeneration, leech, recoup, on-hit/on-kill gains, flasks and their uptime, how fast the pool refills after a big hit."),
    ("resources", "Life and mana cycle: reservation, mana cost per use and its sustain (regeneration, leech, cost reduction), life cost if any, flasks for mana."),
    ("gear-efficiency", "Gear efficiency: slot by slot, how much each item contributes to damage and defence (the engine's per-slot numbers when given), the weakest slots."),
    ("affix-room", "Affix headroom: which item lines are rolled low in their range and what reaching the top of the range would give (the engine's roll and to-max numbers when given), open affix slots."),
    ("affix-choice", "Affix choices: for each slot, which affixes this build should look for and which present lines are wasted on it, in order of value."),
    ("uniques", "Unique item recommendations: uniques that would fit this build better than what it wears, what each gives up and gains, for which slot."),
    ("conversion", "The damage conversion chain: physical to elemental to chaos conversions and 'gained as extra' sources, and how they make modifiers of several types apply; gaps in the chain."),
    ("triggers", "Trigger stability: triggered skills (cast on crit, cast while channelling, Cast when Damage Taken, Mjolner, totems, mines, traps…), their trigger rates, cooldowns and breakpoints, and how reliable they are."),
    ("charges", "Charges and buff uptime: power, frenzy, endurance and other charges, auras, heralds, golems, banners, flasks and other buffs: how they are generated and kept, their uptime as configured."),
    ("ascendancy", "Ascendancy synergy: how well each allocated ascendancy notable serves this build, and better choices."),
    ("tree", "Passive tree efficiency: the keystones and notables taken, their value per point, paths and travel nodes wasted, better clusters within reach."),
];

/// Whether `req` asks for the full analysis (POBT Pro's: a skill, focuses, a depth or the engine's analyses given),
/// else the plain one POBT asks for (POBT 0.7.0's: a summary, the six dimensions and the priorities).
pub fn full_analysis(req: &Request) -> bool {
    !req.skill.trim().is_empty() || !req.focus.is_empty() || !req.depth.trim().is_empty() || !req.facts.is_null()
}

/// What the agent is asked: the report's JSON, then the build. The plain analysis (`full_analysis` false): a summary,
/// the six dimensions and the priorities. The full one: with an analysis of each focus in `req.focus`, the facts
/// separated from inferences, the actions, and what POB's engine worked out of the build (`req.facts`).
pub fn prompt(digest: &str, req: &Request) -> String {
    if !full_analysis(req) {
        return basic_prompt(digest, &req.language, &req.question);
    }
    let language = if req.language.trim().is_empty() { "English" } else { req.language.trim() };
    let question = if req.question.trim().is_empty() {
        String::new()
    } else {
        format!("\nThe player also asks; answer it in `evaluation` and where it concerns the rest: {}\n", req.question.trim())
    };
    let skill = if req.skill.trim().is_empty() {
        "the build's main skill (marked * in the skills)".to_string()
    } else {
        format!("\"{}\" (POB's stats below are for the main skill marked *; the engine's analyses are for this one when given)", req.skill.trim())
    };
    let focuses: Vec<(&str, &str)> = req.focus.iter().filter_map(|k| FOCUSES.iter().find(|(key, _)| key == k).copied()).collect();
    let focus = if focuses.is_empty() {
        "The player chose no focus: give `analyses` as an empty array and spend the depth on the dimensions.".to_string()
    } else {
        let list: Vec<String> = focuses.iter().map(|(k, what)| format!("- \"{k}\": {what}")).collect();
        format!(
            "Give `analyses` one entry per focus the player chose, in this order, with these keys, each thorough (three to eight findings, one to five suggestions):\n{}",
            list.join("\n")
        )
    };
    let engine = engine_facts(&req.facts);
    format!(
        r#"You are an expert Path of Exile build analyst. Below is a character build from Path of Building (for Path of Exile, or Path of Exile 2 when its targetVersion says so): the stats POB computed for its main skill, its skills and gems, every item worn with its full text, its tree, its configuration, and what POB's engine worked out of it (the damage taken apart into multipliers, what each item line is worth) when given. Analyse {skill} for endgame play (red maps, pinnacle bosses) and answer with ONE JSON object only — no prose around it, no code fence — of this shape:

{{
  "title": "the build in a few words: main skill and ascendancy",
  "summary": "two or three sentences: what the build does well and what holds it back",
  "score": 0-100, how ready it is for the endgame,
  "facts": [{{ "label": "what it is", "value": "the number exactly as the data gives it (e.g. 1.24M, 75%)", "source": "stats | multipliers | affixes | items | gems | tree | config" }}],
  "inferences": [{{ "text": "a mechanic or consequence you infer", "basis": "the facts it rests on" }}],
  "limits": ["data missing or uncertain, and what it keeps this analysis from saying"],
  "dimensions": [
    {{
      "key": "offence",
      "score": 0-10,
      "verdict": "one sentence",
      "metrics": [{{ "label": "a short name", "value": "a number from the data, formatted (e.g. 1.2M)" }}],
      "strengths": ["…"],
      "weaknesses": ["…"],
      "suggestions": ["a concrete change: a gem, an item mod, a passive cluster, a config"]
    }}
  ],
  "analyses": [{{ "key": "a focus key", "verdict": "one sentence", "findings": ["…"], "suggestions": ["…"] }}],
  "evaluation": "the overall evaluation: a paragraph weighing it all",
  "actions": [{{ "what": "the change", "why": "the problem it solves, with its number", "effect": "what it should give (an estimate unless the engine gave it)", "cost": "currency or effort it takes", "difficulty": "easy | medium | hard", "recalc": {{ "sources": {{ "<source id>": the new value }}, "zones": {{ "<part>.<zone>": strength }} }} }}]
}}

Rules:
- `facts`: only numbers the data below states (POB's stats, the engine's analyses, item, gem, tree and config text), copied as given, eight to twenty of the most telling. Never a number you computed or estimated.
- `inferences`: everything you conclude that the data does not state outright, each with its basis. Anything not engine-confirmed belongs here or in `limits`, never in `facts`.
- `limits`: what is not in the data (e.g. the engine's analyses when absent, node names, enemy setup) and what it limits.
- `dimensions`: all six, in this order, with these keys, scored together as the overall evaluation:
  - "offence": damage — DPS against bosses and for clearing, hit and damage over time, crit, how it scales, what the configuration assumes.
  - "defence": not dying to big hits — life/ES pool, maximum hit taken by type, resistances (and overcap), armour, evasion, block, suppression, damage taken as/reduction, layers missing.
  - "recovery": regeneration, leech, recoup, life/ES/mana on hit or kill, flasks, mana sustain.
  - "ailments": freeze, chill, shock, ignite, bleed, poison, stun, curses, corrupted blood, reflect — immune, avoided or exposed.
  - "utility": movement speed, clear speed, auras and reservation, quality of life.
  - "gear": the weakest slots, the upgrades that matter most, the jewels.
  Two to four metrics, and one to four of each list, per dimension.
- {focus}
- `actions`: three to eight, the most impactful first, each concrete (which gem, which slot and mod, which passive, which config). Their effects are candidates POB has not recalculated. Give `recalc` only when the change is exactly a change of the engine's multiplier sources listed below (a source's value set to another, by its [id]) or a zone scaled (`strength` 1 as built, 0 without it, 1.2 a fifth more), so that POB can recalculate it; leave it out otherwise.
- Base every judgement on the data; when something is not in it, say it is unknown rather than guess.
- Write every text value in {language}; keep the names of skills, items and mods as the game's {language} client names them if you know them, else in English. Keep the JSON keys and the focus keys in English.
{question}
=== BUILD ===
{digest}{engine}"#
    )
}

/// The plain analysis's question: the report's JSON (`title`, `summary`, `score`, `dimensions`, `priorities`), then
/// the build.
fn basic_prompt(digest: &str, language: &str, question: &str) -> String {
    let language = if language.trim().is_empty() { "English" } else { language.trim() };
    let question = if question.trim().is_empty() { String::new() } else { format!("\nThe player also asks, answer it in `summary` and the dimensions it concerns: {}\n", question.trim()) };
    format!(
        r#"You are an expert Path of Exile build analyst. Below is a character build from Path of Building (for Path of Exile, or Path of Exile 2 when its targetVersion says so): the stats POB computed for its main skill, its skills, items, tree and configuration. Analyse it for endgame play (red maps, pinnacle bosses) and answer with ONE JSON object only — no prose around it, no code fence — of this shape:

{{
  "title": "the build in a few words: main skill and ascendancy",
  "summary": "two or three sentences: what the build does well and what holds it back",
  "score": 0-100, how ready it is for the endgame,
  "dimensions": [
    {{
      "key": "offence",
      "score": 0-10,
      "verdict": "one sentence",
      "metrics": [{{ "label": "a short name", "value": "a number from the stats, formatted (e.g. 1.2M)" }}],
      "strengths": ["…"],
      "weaknesses": ["…"],
      "suggestions": ["a concrete change: a gem, an item mod, a passive cluster, a config"]
    }}
  ],
  "priorities": ["the most impactful changes, most important first, at most five"]
}}

Give all six dimensions, in this order, with these keys:
- "offence": damage — DPS against bosses and for clearing, hit and damage over time, crit, how it scales, what the configuration assumes.
- "defence": not dying to big hits — life/ES pool, maximum hit taken by type, resistances (and overcap), armour, evasion, block, suppression, damage taken as/reduction, layers missing.
- "recovery": regeneration, leech, recoup, life/ES/mana on hit or kill, flasks, mana sustain.
- "ailments": freeze, chill, shock, ignite, bleed, poison, stun, curses, corrupted blood, reflect — immune, avoided or exposed.
- "utility": movement speed, clear speed, auras and reservation, quality of life.
- "gear": the weakest slots, the upgrades that matter most, the jewels.
Two to four metrics, and one to four of each list, per dimension. Base every judgement on the numbers given; when something is not in the build, say it is unknown rather than guess. Write every text value in {language}; keep the names of skills, items and mods as the game's {language} client names them if you know them, else in English.
{question}
=== BUILD ===
{digest}"#
    )
}

/// What POB's engine worked out of the build (`facts`, as [`Request::facts`] has it), as text for the agent; "" when
/// the build editor sent none (the launcher's analyses), which the prompt's limits then name.
pub fn engine_facts(facts: &Value) -> String {
    let mut out = String::new();
    let mut line = |s: String| {
        out.push_str(&s);
        out.push('\n');
    };
    let num = |v: &Value| v.as_f64().map(|n| format!("{}", (n * 100.0).round() / 100.0)).unwrap_or_else(|| v.as_str().unwrap_or("").to_string());
    let text = |v: &Value, k: &str| v.get(k).map(|x| x.as_str().map(strip_colours).unwrap_or_else(|| num(x))).unwrap_or_default();
    let list = |v: &Value, k: &str| v.get(k).and_then(Value::as_array).cloned().unwrap_or_default();

    if let Some(tree) = facts.get("tree").filter(|t| t.is_object()) {
        line("\n# Passive tree, as the engine names it".into());
        for (k, title) in [("ascendancy", "Ascendancy notables"), ("keystones", "Keystones"), ("notables", "Notables"), ("masteries", "Masteries")] {
            let names: Vec<String> = list(tree, k).iter().filter_map(|n| n.as_str().map(str::to_string)).collect();
            if !names.is_empty() {
                line(format!("{title}: {}", names.join(", ")));
            }
        }
    }

    if let Some(m) = facts.get("multipliers").filter(|m| m.is_object()) {
        line("\n# The engine's damage multipliers (POB's own calculation of the analysed skill)".into());
        if let Some(skill) = m.get("skill").filter(|s| s.is_object()) {
            line(format!("Skill: {} — {} {}", text(skill, "name"), text(skill, "label"), text(skill, "dps")));
        }
        line("Each zone: what it multiplies the DPS by, POB calculating again without its modifiers. Each source: [its id] what the DPS loses without it. A source's id is what `recalc` names.".into());
        for part in list(m, "parts") {
            line(format!("## {} ({})", text(&part, "label"), text(&part, "dps")));
            for zone in list(&part, "zones") {
                let value = if text(&zone, "text").is_empty() { text(&zone, "value") } else { text(&zone, "text") };
                let gain = if text(&zone, "gainText").is_empty() { String::new() } else { format!(" ({})", text(&zone, "gainText")) };
                line(format!("- {} [{}.{}]: {value}{gain}", text(&zone, "label"), text(&part, "key"), text(&zone, "key")));
                let ranges: Vec<String> = list(&zone, "ranges").iter().map(|r| format!("{} {}", text(r, "type"), text(r, "text"))).collect();
                if !ranges.is_empty() {
                    line(format!("  base damage: {}", ranges.join(", ")));
                }
                // Its biggest sources (POB gives them biggest first), as POB names them
                for s in list(&zone, "sources").iter().take(8) {
                    let what = if text(s, "line").is_empty() { format!("{} {}{}", text(s, "stat"), text(s, "text"), text(s, "unit")) } else { text(s, "line") };
                    let from = if text(s, "name").is_empty() { text(s, "source") } else { text(s, "name") };
                    let diff = if text(s, "diffText").is_empty() { String::new() } else { format!(": without it {} DPS ({}%)", loss(&text(s, "diff")), text(s, "percent")) };
                    line(format!("  - [{}] {what} — {from}{diff}", text(s, "id")));
                }
            }
        }
    }

    if let Some(a) = facts.get("affixes").filter(|a| a.is_object()) {
        for (key, a) in a.as_object().into_iter().flatten() {
            let metric = a.get("metric").cloned().unwrap_or(Value::Null);
            line(format!(
                "\n# What each item and line is worth to {} ({} {}), as the engine recalculates without it ({key})",
                text(&metric, "label"),
                text(&metric, "stat"),
                text(&metric, "value")
            ));
            // The items that matter most, and their lines that matter most: the prompt stays bounded
            let groups = list(a, "groups");
            for group in groups.iter().filter(|g| g.get("computed").and_then(Value::as_bool) != Some(false)).take(14) {
                let item = group.get("item").cloned().unwrap_or(Value::Null);
                let total = group.get("total").cloned().unwrap_or(Value::Null);
                line(format!("## {}: {} — without it {} ({}%)", text(group, "label"), text(&item, "name"), loss(&text(&total, "diff")), text(&total, "percent")));
                let mods = list(group, "mods");
                let shown = mods.iter().filter(|m| m.get("affects").and_then(Value::as_bool) != Some(false) && m.get("computed").and_then(Value::as_bool) != Some(false));
                for m in shown.take(8) {
                    let mut extra = Vec::new();
                    for (k, label) in [("roll", "roll"), ("perPoint", "per +1"), ("toMax", "at max")] {
                        if m.get(k).is_some_and(|v| !v.is_null()) {
                            extra.push(format!("{label} {}", text(m, k)));
                        }
                    }
                    let extra = if extra.is_empty() { String::new() } else { format!("; {}", extra.join(", ")) };
                    line(format!("- {} ({}): without it {} ({}%){extra}", text(m, "line"), text(m, "kind"), loss(&text(m, "diff")), text(m, "percent")));
                }
            }
        }
    }

    if let Some(missing) = facts.get("missing").and_then(Value::as_object).filter(|m| !m.is_empty()) {
        line("\n# The engine's analyses not available (name them in `limits`)".into());
        for (k, why) in missing {
            line(format!("- {k}: {}", why.as_str().unwrap_or("unavailable")));
        }
    }
    if out.is_empty() {
        out.push_str("\n# The engine's analyses\nNot available for this build (analysed from its file): no multiplier breakdown, no per-line item values, no node names. Name this in `limits`.\n");
    }
    out
}

/// What removing a thing costs (`diff`, as the engine gives it), as a change: "-1234.5".
fn loss(diff: &str) -> String {
    diff.parse::<f64>().map(|d| format!("{}", -(d * 100.0).round() / 100.0)).unwrap_or_else(|_| diff.to_string())
}

/// What the agent is asked to translate a report: the same JSON, every text in `language`.
pub fn translate_prompt(report: &Value, language: &str) -> String {
    let language = if language.trim().is_empty() { "English" } else { language.trim() };
    format!(
        "Below is a Path of Exile build analysis as JSON. Translate every human-readable text value into {language} and answer with ONE JSON object only — no prose around it, no code fence — of exactly the same shape: the same keys, arrays, numbers and focus keys, in the same order. Keep numbers as they are; give the names of skills, items and mods as the game's {language} client names them if you know them, else in English.\n\n{}",
        serde_json::to_string_pretty(report).unwrap_or_default()
    )
}

/// The command line options that make the agent fast (a quicker model, little thinking) or deep (the most capable
/// model, thinking hard). Claude Code: `--model` (an alias) and `--effort`; Codex: its `model_reasoning_effort`
/// setting through `-c`, keeping the model the user set it to.
pub fn depth_args(agent: &str, depth: &str) -> Vec<&'static str> {
    match (agent, depth) {
        ("claude", "fast") => vec!["--model", "sonnet", "--effort", "low"],
        ("claude", "deep") => vec!["--model", "opus", "--effort", "high"],
        ("codex", "fast") => vec!["-c", "model_reasoning_effort=low"],
        ("codex", "deep") => vec!["-c", "model_reasoning_effort=high"],
        _ => Vec::new(),
    }
}

/// The agent's answer, `prompt` on its stdin; its last message. With no `folder` it has no tools and starts somewhere
/// of its own; with one, it starts there and may read it, and only read. At the agent's own model and effort.
pub fn run_agent(job: &'static Job, agent: &str, prompt: &str, folder: Option<&Path>) -> Result<String, String> {
    run_agent_at(job, agent, prompt, folder, "")
}

/// [`run_agent`] at `depth`: "fast", "deep" ([`depth_args`]), or "" for the agent's own settings.
pub fn run_agent_at(job: &'static Job, agent: &str, prompt: &str, folder: Option<&Path>, depth: &str) -> Result<String, String> {
    let program = find_program(agent).ok_or("noAgent")?;
    // Somewhere of its own: the agents read the folder they start in.
    let work = std::env::temp_dir().join("pobt-ai");
    let _ = std::fs::create_dir_all(&work);
    let tools = if folder.is_some() { "Read,Grep,Glob" } else { "" };
    let last = work.join(format!("last-{}.txt", std::process::id()));
    let _ = std::fs::remove_file(&last);
    let mut cmd = Command::new(&program);
    match agent {
        // Each streams its events as JSON lines, read as they come (`event`): what it does, and its answer.
        "claude" => {
            cmd.args(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--no-session-persistence", "--tools", tools]);
            if folder.is_some() {
                cmd.args(["--allowedTools", tools]);
            }
            cmd.args(depth_args(agent, depth));
        }
        "codex" => {
            cmd.args(["exec", "--skip-git-repo-check", "--sandbox", "read-only", "--ephemeral", "--color", "never", "--json"]).args(depth_args(agent, depth)).arg("-o").arg(&last).arg("-");
        }
        _ => return Err("noAgent".into()),
    }
    cmd.current_dir(folder.unwrap_or(&work)).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    job.update(|p| p.step = "starting".into());
    let mut child = cmd.spawn().map_err(|e| format!("agentFailed: {}: {e}", program.display()))?;
    let mut stdin = child.stdin.take().ok_or("agentFailed: no stdin")?;
    let stdout = child.stdout.take().ok_or("agentFailed: no stdout")?;
    let stderr = child.stderr.take().ok_or("agentFailed: no stderr")?;
    let child = Arc::new(Mutex::new(child));
    *job.child.lock().unwrap() = Some(child.clone());
    let prompt = prompt.to_string();
    std::thread::spawn(move || {
        let _ = stdin.write_all(prompt.as_bytes());
    });
    job.update(|p| p.step = "waiting".into());
    let out = std::thread::spawn(move || read_stream(job, stdout));
    let err = std::thread::spawn(move || read_lines(stderr));
    let began = std::time::Instant::now();
    let mut timed_out = false;
    let status = loop {
        if let Some(status) = child.lock().unwrap().try_wait().map_err(|e| format!("agentFailed: {e}"))? {
            break status;
        }
        if !timed_out && began.elapsed() > TIMEOUT {
            timed_out = true;
            kill(&mut child.lock().unwrap());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    *job.child.lock().unwrap() = None;
    let out = out.join().unwrap_or_default();
    let err = err.join().unwrap_or_default();
    if job.cancelled() {
        return Err("cancelled".into());
    }
    if timed_out {
        return Err("timedOut".into());
    }
    let text = std::fs::read_to_string(&last).ok().filter(|t| !t.trim().is_empty()).unwrap_or(out.answer);
    let _ = std::fs::remove_file(&last);
    // What it said went wrong (not signed in, out of usage…)
    if let Some(e) = out.error.filter(|e| !e.trim().is_empty()) {
        return Err(format!("agentFailed: {e}"));
    }
    if !status.success() || text.trim().is_empty() {
        let why = if err.trim().is_empty() { &text } else { &err };
        let tail: String = why.trim().lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
        return Err(format!("agentFailed: {tail}"));
    }
    Ok(text)
}

/// How long an agent may take before it is stopped.
const TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// All of `r` (the agent's stderr).
fn read_lines(mut r: impl Read) -> String {
    let mut all = String::new();
    let _ = r.read_to_string(&mut all);
    all
}

/// What the agent's stream has said: its answer (whole, once it has come), the answer's pieces as they came, and the
/// error it reported, if any.
#[derive(Debug, Default)]
struct Stream {
    answer: String,
    pieces: String,
    error: Option<String>,
}

/// Reads the agent's JSON lines as they come, saying what it does (`step`, `activity`, `received`).
fn read_stream(job: &Job, r: impl Read) -> Stream {
    use std::io::BufRead;
    let mut s = Stream::default();
    for line in std::io::BufReader::new(r).lines().map_while(Result::ok) {
        if let Some(e) = event(&mut s, &line) {
            let received = s.answer.chars().count().max(s.pieces.chars().count());
            job.update(|p| {
                if !e.step.is_empty() {
                    p.step = e.step.into();
                }
                if !e.activity.is_empty() {
                    p.activity = e.activity;
                }
                p.received = received;
            });
        }
    }
    if s.answer.is_empty() {
        s.answer = std::mem::take(&mut s.pieces);
    }
    s
}

/// What a line of the stream says the agent does: its step, and the last of its words.
#[derive(Debug, Default, PartialEq)]
struct Event {
    step: &'static str,
    activity: String,
}

/// A line of Claude Code's `stream-json` (with partial messages) or of Codex's `--json` events; a line that is no
/// JSON is taken as the answer's text.
fn event(s: &mut Stream, line: &str) -> Option<Event> {
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        s.pieces.push_str(line);
        s.pieces.push('\n');
        return Some(Event { step: "writing", activity: tail(&s.pieces) });
    };
    let text_of = |v: &Value, k: &str| v.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    match v.get("type").and_then(Value::as_str).unwrap_or_default() {
        // Claude Code: its thinking and its answer in pieces, then the result
        "stream_event" => {
            let delta = v.pointer("/event/delta")?;
            match delta.get("type").and_then(Value::as_str)? {
                "text_delta" => {
                    s.pieces.push_str(&text_of(delta, "text"));
                    Some(Event { step: "writing", activity: tail(&s.pieces) })
                }
                "thinking_delta" => Some(Event { step: "thinking", activity: tail(&text_of(delta, "thinking")) }),
                _ => None,
            }
        }
        "result" => {
            let text = text_of(&v, "result");
            if v.get("is_error").and_then(Value::as_bool).unwrap_or(false) {
                s.error = Some(if text.is_empty() { text_of(&v, "subtype") } else { text });
            } else {
                s.answer = text;
            }
            None
        }
        // Codex: its items as they start and end (its reasoning, its message), and its errors
        kind @ ("item.started" | "item.updated" | "item.completed") => {
            let item = v.get("item")?;
            let text = text_of(item, "text");
            match item.get("type").and_then(Value::as_str)? {
                "reasoning" => Some(Event { step: "thinking", activity: tail(&text) }),
                "agent_message" => {
                    if kind == "item.completed" {
                        s.answer = text.clone();
                    }
                    Some(Event { step: "writing", activity: tail(&text) })
                }
                _ => None,
            }
        }
        "error" => {
            s.error = Some(text_of(&v, "message"));
            None
        }
        "turn.failed" => {
            s.error = Some(v.pointer("/error/message").and_then(Value::as_str).unwrap_or("turn failed").to_string());
            None
        }
        _ => None,
    }
}

/// The last line of `text` with words in it: at most its last 160 characters.
fn tail(text: &str) -> String {
    let line = text.lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or_default();
    let n = line.chars().count();
    line.chars().skip(n.saturating_sub(160)).collect()
}

/// The report in the agent's answer: its JSON object, from its first `{` to its last `}` (any fence or words
/// around it left out), with `dimensions` an array.
pub fn report(text: &str) -> Option<Value> {
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    let value: Value = serde_json::from_str(text.get(start..=end)?).ok()?;
    value.get("dimensions")?.as_array()?;
    Some(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    const BUILD: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
	<Build level="93" className="Witch" ascendClassName="Elementalist" mainSocketGroup="2" bandit="None">
		<PlayerStat stat="TotalDPS" value="30440.360606061"/>
		<PlayerStat stat="Life" value="4512"/>
	</Build>
	<Skills activeSkillSet="1">
		<SkillSet id="1">
			<Skill slot="Helmet" enabled="true" label=""><Gem nameSpec="Hatred" level="20" quality="0" enabled="true"/></Skill>
			<Skill slot="Body Armour" enabled="true" label="Main"><Gem nameSpec="Fireball" level="21" quality="20" enabled="true"/><Gem nameSpec="Ignite Proliferation" skillId="SupportIgniteProliferation" level="20" quality="0" enabled="false"/></Skill>
		</SkillSet>
	</Skills>
	<Tree activeSpec="1">
		<Spec title="Lv 93" treeVersion="3_25" nodes="1,2,3" masteryEffects="{1,2}">
			<Sockets><Socket nodeId="26725" itemId="2"/></Sockets>
		</Spec>
	</Tree>
	<Items activeItemSet="1">
		<Item id="1">
			Rarity: RARE
			Doom Visor
			Hubris Circlet
			Unique ID: abc
			Item Level: 84
			Quality: 20
			Implicits: 1
			+12% to Chaos Resistance
			{range:0.5}+80 to maximum Life
			{crafted}+30% to Fire Resistance
		</Item>
		<Item id="2">
			Rarity: UNIQUE
			Watcher's Eye
			Prismatic Jewel
		</Item>
		<ItemSet id="1"><Slot name="Helmet" itemId="1"/><Slot name="Gloves" itemId="0"/></ItemSet>
	</Items>
	<Config><Input name="enemyIsBoss" string="Pinnacle"/><Input name="conditionStationary" boolean="true"/></Config>
	<Notes>^7Ignite ^x88FF00league starter</Notes>
</PathOfBuilding>"#;

    #[test]
    fn digests_a_build() {
        let d = digest(BUILD).unwrap();
        assert!(d.contains("Level 93 Witch / Elementalist"), "{d}");
        assert!(d.contains("TotalDPS: 30440.36"), "{d}");
        assert!(d.contains("* [Body Armour] Main: Fireball 21/20, Ignite Proliferation 20/0 (off)"), "{d}");
        assert!(d.contains("- [Helmet] Hatred 20/0"), "{d}");
        assert!(d.contains("## Helmet\nRarity: RARE\nDoom Visor\nHubris Circlet\nItem Level: 84\nQuality: 20\n+12% to Chaos Resistance (implicit)\n+80 to maximum Life\n+30% to Fire Resistance (crafted)\n"), "{d}");
        assert!(!d.contains("Unique ID"), "{d}");
        assert!(d.contains("## Tree jewel (node 26725)\nRarity: UNIQUE\nWatcher's Eye"), "{d}");
        assert!(d.contains("Lv 93 (3_25): 3 nodes allocated, 1 masteries"), "{d}");
        assert!(d.contains("enemyIsBoss: Pinnacle"), "{d}");
        assert!(d.contains("Ignite league starter"), "{d}");
        assert!(!d.contains("Gloves"), "{d}");
    }

    #[test]
    fn decodes_a_build_code() {
        use flate2::{Compression, write::ZlibEncoder};
        let mut z = ZlibEncoder::new(Vec::new(), Compression::default());
        z.write_all(BUILD.as_bytes()).unwrap();
        let code = base64::engine::general_purpose::URL_SAFE.encode(z.finish().unwrap());
        assert_eq!(decode_code(&format!("  {code}\n")).as_deref(), Some(BUILD));
        assert_eq!(decode_code("not a code"), None);
    }

    #[test]
    fn finds_the_report_in_an_answer() {
        let r = report("Here it is:\n```json\n{\"score\": 70, \"dimensions\": [{\"key\": \"offence\"}]}\n```").unwrap();
        assert_eq!(r["score"], 70);
        assert!(report("{\"score\": 70}").is_none());
        assert!(report("no json").is_none());
    }

    #[test]
    fn reads_the_build_path_of_pob_settings() {
        let xml = r#"<PathOfBuilding><Misc buildPath="C:\Users\x\Documents\My Games\POB\Builds/" /></PathOfBuilding>"#;
        assert_eq!(build_path(xml), Some(PathBuf::from(r"C:\Users\x\Documents\My Games\POB\Builds")));
        assert_eq!(build_path("<PathOfBuilding><Misc buildPath=\"\"/></PathOfBuilding>"), None);
    }

    /// A real analysis: `POBT_AI_BUILD` a build's file, `POBT_AI_AGENT` "claude" or "codex".
    /// `cargo test --lib ai::tests::analyses_a_build -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn analyses_a_build() {
        let path = std::env::var("POBT_AI_BUILD").expect("POBT_AI_BUILD");
        let agent = std::env::var("POBT_AI_AGENT").unwrap_or("claude".into());
        let req = Request { agent, path, language: "Simplified Chinese".into(), ..Default::default() };
        let (_, xml) = read_build(&req).unwrap();
        eprintln!("{}", digest(&xml).unwrap());
        let (report, raw) = analyse(&req).unwrap();
        eprintln!("{raw}");
        assert_eq!(report["dimensions"].as_array().map(Vec::len), Some(6), "{raw}");
    }

    #[test]
    fn reads_claude_codes_stream() {
        let mut s = Stream::default();
        assert_eq!(event(&mut s, r#"{"type":"system","subtype":"init"}"#), None);
        let e = event(&mut s, r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"Looking at the defences"}}}"#).unwrap();
        assert_eq!((e.step, e.activity.as_str()), ("thinking", "Looking at the defences"));
        event(&mut s, r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"{\"title\":"}}}"#);
        let e = event(&mut s, r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":" \"Fireball\""}}}"#).unwrap();
        assert_eq!((e.step, e.activity.as_str()), ("writing", r#"{"title": "Fireball""#));
        event(&mut s, r#"{"type":"result","subtype":"success","is_error":false,"result":"{\"dimensions\":[]}"}"#);
        assert_eq!(s.answer, r#"{"dimensions":[]}"#);
        assert_eq!(s.error, None);
        // Not signed in: the result says so
        let mut s = Stream::default();
        event(&mut s, r#"{"type":"result","subtype":"success","is_error":true,"result":"Invalid API key · Please run /login"}"#);
        assert_eq!(s.error.as_deref(), Some("Invalid API key · Please run /login"));
    }

    #[test]
    fn reads_codexs_events() {
        let mut s = Stream::default();
        assert_eq!(event(&mut s, r#"{"type":"thread.started","thread_id":"x"}"#), None);
        let e = event(&mut s, r#"{"type":"item.completed","item":{"id":"0","type":"reasoning","text":"**Weighing the resistances**"}}"#).unwrap();
        assert_eq!(e.step, "thinking");
        event(&mut s, r#"{"type":"item.completed","item":{"id":"1","type":"agent_message","text":"{\"dimensions\":[]}"}}"#);
        assert_eq!(s.answer, r#"{"dimensions":[]}"#);
        let mut s = Stream::default();
        event(&mut s, r#"{"type":"turn.failed","error":{"message":"You've hit your usage limit"}}"#);
        assert_eq!(s.error.as_deref(), Some("You've hit your usage limit"));
    }

    #[test]
    fn keeps_a_report_beside_its_build() {
        let dir = std::env::temp_dir().join(format!("pobt-ai-saved-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let build = dir.join("Fireball Witch.xml");
        assert_eq!(saved_path(&build), dir.join("Fireball Witch.ai.json"));
        assert!(saved(&build).is_none());
        let p = Progress {
            state: "done".into(),
            agent: "claude".into(),
            activity: "…".into(),
            finished: 42,
            report: serde_json::json!({ "score": 70, "dimensions": [] }),
            ..Default::default()
        };
        save(&build, &p).unwrap();
        let back = saved(&build).unwrap();
        assert_eq!((back.state.as_str(), back.finished, back.report["score"].as_i64()), ("done", 42, Some(70)));
        assert_eq!(back.save_to, build.display().to_string());
        assert!(back.activity.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn asks_the_plain_analysis_without_pros_options() {
        let req = Request { language: "Simplified Chinese".into(), question: "Can it do Uber Eater?".into(), ..Default::default() };
        assert!(!full_analysis(&req));
        let p = prompt("DIGEST", &req);
        for d in DIMENSIONS {
            assert!(p.contains(&format!("\"{d}\"")), "{d}");
        }
        assert!(p.contains("\"priorities\""));
        for key in ["\"facts\"", "\"inferences\"", "\"analyses\"", "\"actions\"", "engine"] {
            assert!(!p.contains(key), "{key}");
        }
        assert!(p.contains("in Simplified Chinese"));
        assert!(p.contains("Uber Eater"));
        assert!(p.ends_with("=== BUILD ===
DIGEST"), "{p}");
    }

    #[test]
    fn asks_for_every_dimension_in_the_language() {
        let req = Request { language: "Simplified Chinese".into(), question: "Can it do Uber Eater?".into(), depth: "fast".into(), ..Default::default() };
        assert!(full_analysis(&req));
        let p = prompt("DIGEST", &req);
        for d in DIMENSIONS {
            assert!(p.contains(&format!("\"{d}\"")), "{d}");
        }
        for key in ["\"facts\"", "\"inferences\"", "\"limits\"", "\"analyses\"", "\"evaluation\"", "\"actions\"", "\"difficulty\""] {
            assert!(p.contains(key), "{key}");
        }
        assert!(p.contains("in Simplified Chinese"));
        assert!(p.contains("Uber Eater"));
        assert!(p.contains("chose no focus"));
        assert!(p.contains("the build's main skill"));
        // No engine analyses (the launcher's): the limits say so
        assert!(p.contains("=== BUILD ===\nDIGEST\n# The engine's analyses\nNot available"), "{p}");
    }

    #[test]
    fn asks_for_the_focuses_and_skill_chosen() {
        let req = Request {
            skill: "Arc (Body Armour)".into(),
            focus: vec!["triggers".into(), "multipliers".into(), "nonsense".into()],
            ..Default::default()
        };
        let p = prompt("DIGEST", &req);
        assert!(p.contains("Analyse \"Arc (Body Armour)\""), "{p}");
        let (t, m) = (p.find("- \"triggers\": Trigger stability").unwrap(), p.find("- \"multipliers\": Balance").unwrap());
        assert!(t < m, "in the order chosen");
        assert!(!p.contains("nonsense"));
        assert!(p.contains("in English"));
        // Every focus has its words
        assert_eq!(FOCUSES.len(), 18);
        assert!(FOCUSES.iter().all(|(k, what)| !k.is_empty() && what.len() > 40));
    }

    #[test]
    fn gives_the_engine_facts() {
        let facts = serde_json::json!({
            "tree": { "keystones": ["Elemental Overload"], "notables": ["Heart of Thunder", "Stormweaver"], "ascendancy": ["Shaper of Storms"] },
            "multipliers": {
                "skill": { "name": "Arc", "group": 3, "dps": 6950.912, "stat": "CombinedDPS", "label": "Combined DPS" },
                "parts": [{ "key": "hit", "label": "Hit DPS", "dps": 6950.91, "zones": [
                    { "key": "inc", "label": "Increased and Reduced", "value": 2.84, "text": "2.8400×", "gainText": "+184%", "sources": [
                        { "id": "hit.inc.1", "source": "Tree:1", "name": "Heart of Thunder", "line": "40% increased Lightning Damage", "value": 40, "diff": 700.25, "diffText": "+700.3", "percent": 10.1 },
                        { "id": "hit.inc.2", "source": "Item:3:Spiral Spire", "name": "Spiral Spire", "line": "^x8888FF21% increased Cold Damage", "value": 21 }
                    ] },
                    { "key": "base", "label": "Base damage", "value": 1, "text": "1.0000×", "ranges": [{ "type": "Lightning", "text": "1 – 103" }], "sources": [] }
                ] }]
            },
            "affixes": { "dps": { "metric": { "stat": "CombinedDPS", "label": "Combined DPS", "value": 140904 }, "groups": [
                { "slot": "Weapon 1", "label": "Weapon 1", "item": { "name": "Nebuloch" }, "computed": true, "total": { "diff": 62624, "percent": 44.4 }, "mods": [
                    { "line": "^x8888FFAdds 10 to 20 Lightning Damage", "kind": "explicit", "computed": true, "affects": true, "diff": 1200.5, "percent": 0.85, "roll": 0.4, "perPoint": 12, "toMax": 300 },
                    { "line": "+10 to Strength", "kind": "explicit", "affects": false, "diff": 0, "percent": 0 }
                ] },
                { "slot": "Ring 1", "label": "Ring 1", "item": { "name": "Not yet" }, "computed": false, "mods": [] }
            ] } },
            "missing": { "affixes.ehp": "unknown op" }
        });
        let e = engine_facts(&facts);
        assert!(e.contains("Keystones: Elemental Overload"), "{e}");
        assert!(e.contains("Ascendancy notables: Shaper of Storms"), "{e}");
        assert!(e.contains("Skill: Arc — Combined DPS 6950.91"), "{e}");
        assert!(
            e.contains("- Increased and Reduced [hit.inc]: 2.8400× (+184%)\n  - [hit.inc.1] 40% increased Lightning Damage — Heart of Thunder: without it -700.25 DPS (10.1%)\n  - [hit.inc.2] 21% increased Cold Damage — Spiral Spire\n"),
            "{e}"
        );
        assert!(e.contains("  base damage: Lightning 1 – 103"), "{e}");
        assert!(e.contains("Combined DPS (CombinedDPS 140904)"), "{e}");
        assert!(e.contains("## Weapon 1: Nebuloch — without it -62624 (44.4%)"), "{e}");
        assert!(e.contains("- Adds 10 to 20 Lightning Damage (explicit): without it -1200.5 (0.85%); roll 0.4, per +1 12, at max 300"), "{e}");
        assert!(!e.contains("Strength"), "lines that change nothing are left out: {e}");
        assert!(!e.contains("Not yet"), "items not computed are left out: {e}");
        assert!(!e.contains("^x"), "no colour codes: {e}");
        assert!(e.contains("- affixes.ehp: unknown op"), "{e}");
        assert!(!e.contains("Not available for this build"));
        // Whatever shape the engine's analyses take, never a panic
        let odd = engine_facts(&serde_json::json!({ "multipliers": { "parts": "x", "skill": 3 }, "affixes": { "dps": 3 } }));
        assert!(odd.contains("damage multipliers"));
    }

    #[test]
    fn keeps_only_the_variant_chosen() {
        let xml = "<Item>\n Rarity: UNIQUE\n Watcher's Eye\n Prismatic Jewel\n Variant: Pre 3.8\n Variant: Current\n Selected Variant: 2\n Implicits: 0\n {variant:1}+5% to maximum Life\n {variant:2}+4% to maximum Life\n {fractured}+30% to Cold Resistance\n</Item>";
        let doc = roxmltree::Document::parse(xml).unwrap();
        assert_eq!(item_text(doc.root_element()), ["Rarity: UNIQUE", "Watcher's Eye", "Prismatic Jewel", "+4% to maximum Life", "+30% to Cold Resistance (fractured)"]);
    }

    #[test]
    fn lists_the_skills_as_pobs_sidebar() {
        assert_eq!(
            skills(BUILD),
            [SkillGroup { group: 1, label: "Hatred".into(), main: false }, SkillGroup { group: 2, label: "Main".into(), main: true }]
        );
        assert!(skills("not xml").is_empty());
    }

    #[test]
    fn chooses_the_depth_by_each_agents_own_flags() {
        assert_eq!(depth_args("claude", "fast"), ["--model", "sonnet", "--effort", "low"]);
        assert_eq!(depth_args("claude", "deep"), ["--model", "opus", "--effort", "high"]);
        assert_eq!(depth_args("codex", "deep"), ["-c", "model_reasoning_effort=high"]);
        assert!(depth_args("claude", "").is_empty());
    }

    #[test]
    fn reads_the_new_report() {
        let r = report(
            r#"{"title":"Arc","score":72,"facts":[{"label":"Hit DPS","value":"6950.91","source":"multipliers"}],"inferences":[{"text":"Shock is reliable","basis":"crit chance"}],"limits":["no enemy setup"],"dimensions":[{"key":"offence","score":7,"verdict":"ok"}],"analyses":[{"key":"triggers","verdict":"stable","findings":["…"]}],"evaluation":"Good","actions":[{"what":"Swap a support","why":"…","effect":"+10%","cost":"1c","difficulty":"easy"}]}"#,
        )
        .unwrap();
        assert_eq!(r["actions"][0]["difficulty"], "easy");
        assert_eq!(r["analyses"][0]["key"], "triggers");
        let t = translate_prompt(&r, "Simplified Chinese");
        assert!(t.contains("into Simplified Chinese") && t.contains("\"evaluation\": \"Good\""), "{t}");
    }

    #[test]
    fn keeps_a_history_of_reports() {
        let dir = std::env::temp_dir().join(format!("pobt-ai-history-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let entry = |id: &str, finished: u64, build: &str, save_to: &str| Progress {
            state: "done".into(),
            id: id.into(),
            finished,
            build: build.into(),
            save_to: save_to.into(),
            focus: vec!["tree".into()],
            depth: "deep".into(),
            activity: "…".into(),
            ..Default::default()
        };
        remember_in(&dir, &entry("1", 10, "Arc", "C:/b/Arc.xml")).unwrap();
        remember_in(&dir, &entry("2", 20, "Arc", "C:/b/Arc.xml")).unwrap();
        remember_in(&dir, &entry("3", 30, "Pasted", "")).unwrap();
        assert!(remember_in(&dir, &entry("../x", 1, "", "")).is_err());
        let list = |op: &str, build: &str, id: &str| -> Vec<String> {
            history_in(&dir, &HistoryRequest { op: op.into(), build: build.into(), id: id.into(), entry: None }).into_iter().map(|p| p.id).collect()
        };
        assert_eq!(list("list", "", ""), ["3", "2", "1"]);
        assert_eq!(list("list", "C:/b/Arc.xml", ""), ["2", "1"]);
        assert_eq!(list("list", "Pasted", ""), ["3"]);
        let back = history_in(&dir, &HistoryRequest::default());
        assert!(back[0].activity.is_empty() && back[0].depth == "deep" && back[0].focus == ["tree"]);
        assert_eq!(list("delete", "", "2"), ["3", "1"]);
        assert_eq!(list("clear", "C:/b/Arc.xml", ""), Vec::<String>::new());
        assert_eq!(list("list", "", ""), ["3"]);
        // Kept again once POB has recalculated its actions
        let mut again = entry("3", 30, "Pasted", "");
        again.report = serde_json::json!({ "dimensions": [], "actions": [{ "what": "x", "verified": { "dps": 2.0 } }] });
        let back = history_in(&dir, &HistoryRequest { op: "put".into(), entry: Some(again), ..Default::default() });
        assert_eq!(back[0].report["actions"][0]["verified"]["dps"], 2.0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
