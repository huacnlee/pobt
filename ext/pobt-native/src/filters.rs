//! The Filters page's item filters. A `Source` is one author's: its variants (NeverSink's strictness levels, another's
//! presets) are installed together, for the player to switch among in the game, and each file records its update
//! preferences. Several sources can be installed side by side. The player's own files are `own.rs`'s. To add a source,
//! describe it in `SOURCES`, and what it is like in src/Filters.tsx.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeSet, HashMap, HashSet},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    time::Duration,
};

mod own;

/// Where a source's filters come from, and what the Filters page says of it.
struct Source {
    id: &'static str,
    name: &'static str,
    author: &'static str,
    licence: &'static str,
    /// Its page for each game it covers: a game without one is not offered.
    homes: &'static [(&'static str, &'static str)],
    /// What a file POBT made of it starts with, its `Installed` after it.
    header: &'static str,
    /// Its variants, as its author names them.
    variants: &'static [&'static str],
    /// Its variants' files in a language, without ".filter".
    names: fn(&Source, &str) -> Vec<String>,
    /// The files POBT named otherwise before (or in another language), and the variant each is.
    renamed: fn() -> Vec<(usize, String)>,
    /// The looks its variants come in for a game, besides its own ("").
    styles: fn(&str) -> &'static [&'static str],
    /// A variant's filter for a game in a style, as its author publishes it.
    fetch: fn(&str, &str, usize) -> Result<String, String>,
}

const SOURCES: &[Source] = &[NEVERSINK];

const NEVERSINK: Source = Source {
    id: "neversink",
    name: "NeverSink",
    author: "NeverSink",
    licence: "MIT",
    homes: &[
        ("poe1", "https://github.com/NeverSinkDev/NeverSink-Filter"),
        ("poe2", "https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2"),
    ],
    header: "# POBT-NeverSink ",
    variants: &LEVELS,
    names: |_, language| {
        let list = NAMES.iter().find(|(lang, _)| *lang == language).unwrap_or(&NAMES[0]).1;
        list.iter().enumerate().map(|(level, name)| format!("POBT-{level}-{name}")).collect()
    },
    renamed: || {
        let mut out = Vec::new();
        for (level, label) in LEVELS.iter().enumerate() {
            out.extend(NAMES.iter().map(|(_, list)| (level, format!("POBT-{level}-{}.filter", list[level]))));
            out.extend(OLD_NAMES.iter().map(|list| (level, format!("POBT-{}.filter", list[level]))));
            out.push((level, format!("POBT-NeverSink-{level}-{label}.filter")));
        }
        out.push((2, "POBT-NeverSink.filter".into()));
        out
    },
    styles: |game| if game == "poe2" { &STYLES_POE2 } else { &STYLES },
    fetch,
};

/// NeverSink's styles, as its repositories' "(STYLE) …" folders are named. Not "customsounds": its sound files are not
/// in the filter.
#[rustfmt::skip]
const STYLES: [&str; 15] = [
    "abyss", "alloy", "azurite", "cobalt", "crimson", "elder", "gaia", "krangled", "lunaris", "necros", "purple",
    "tabula rasa", "vaal", "velvet", "wow",
];
const STYLES_POE2: [&str; 8] = ["aura", "cobalt", "darkmode", "mythic", "nebula", "sunprism", "vaal", "zen"];

/// The sources of `game`, as the Filters page shows them.
fn sources(game: &str) -> Value {
    let list: Vec<Value> = SOURCES
        .iter()
        .filter_map(|s| {
            let home = s.homes.iter().find(|(g, _)| *g == game)?.1;
            Some(json!({ "id": s.id, "name": s.name, "author": s.author, "licence": s.licence, "home": home, "styles": (s.styles)(game) }))
        })
        .collect();
    json!({ "sources": list })
}

/// The folder a game reads its filters from.
fn game_dir(root: &Path, game: &str) -> Result<PathBuf, String> {
    Ok(root.join(match game {
        "poe1" => "Path of Exile",
        "poe2" => "Path of Exile 2",
        _ => return Err("Invalid game".into()),
    }))
}

const LEVELS: [&str; 7] = [
    "SOFT",
    "REGULAR",
    "SEMI-STRICT",
    "STRICT",
    "VERY-STRICT",
    "UBER-STRICT",
    "UBER-PLUS-STRICT",
];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Options {
    custom: bool,
    auto: bool,
    /// The source's style ("" its own look).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    style: String,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
struct Installed {
    options: Options,
    hash: String,
    sounds: BTreeSet<String>,
}

// The release URL is stable even when its contents change. HEAD also works
// with GitHub's asset redirects, where conditional GET can still return 200.
fn version(response: &ureq::Response) -> Option<String> {
    response
        .header("ETag")
        .or_else(|| response.header("Last-Modified"))
        .map(str::to_owned)
}

fn cached_download(path: &Path, url: &str, limit: u64) -> Result<Vec<u8>, String> {
    let agent = crate::proxy::agent(url)
        .timeout(Duration::from_secs(60))
        .build();
    if let Ok(mut cached) = fs::read(path)
        && let Some(i) = cached.iter().position(|b| *b == b'\n')
        && let Ok(tag) = std::str::from_utf8(&cached[..i])
        && let Ok(head) = agent.head(url).call()
        && version(&head).as_deref() == Some(tag)
    {
        return Ok(cached.split_off(i + 1));
    }
    let response = agent.get(url).call().map_err(|e| e.to_string())?;
    let tag = version(&response);
    let mut bytes = Vec::new();
    response
        .into_reader()
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > limit {
        return Err("Download too large".into());
    }
    if let Some(tag) = tag {
        let mut data = tag.into_bytes();
        data.push(b'\n');
        data.extend_from_slice(&bytes);
        if let Err(e) = replace(path, &data) {
            log::warn!("Caching {}: {e}", path.display());
        }
    }
    Ok(bytes)
}

fn fetch(game: &str, style: &str, level: usize) -> Result<String, String> {
    let label = LEVELS.get(level).ok_or("Invalid strictness")?;
    let (suffix, number) = if game == "poe2" {
        ("-for-PoE2", "%202")
    } else {
        ("", "")
    };
    // "(STYLE) ZEN/… (zen) .filter", the space before the extension theirs
    let (folder, mark, kept) = if style.is_empty() {
        Default::default()
    } else {
        let word = |s: String| s.replace(' ', "%20");
        (
            format!("(STYLE)%20{}/", word(style.to_uppercase())),
            format!("%20({})%20", word(style.into())),
            format!("{}-", style.replace(' ', "-")),
        )
    };
    let url = crate::settings::github_url(&format!(
        "https://raw.githubusercontent.com/NeverSinkDev/NeverSink-Filter{suffix}/HEAD/{folder}NeverSink%27s%20filter{number}%20-%20{level}-{label}{mark}.filter"
    ));
    let path = crate::images::cache_dir()
        .join("filters")
        .join(format!("{game}-{kept}{level}.cache"));
    let data = String::from_utf8(cached_download(&path, &url, 16 * 1024 * 1024)?)
        .map_err(|e| e.to_string())?;
    if data.len() < 10000
        || !data.contains("\nShow")
        || !data.contains("PlayAlertSound")
        || !data.contains("NeverSink")
    {
        return Err("Invalid NeverSink download".into());
    }
    Ok(data.trim_start_matches('\u{feff}').to_owned())
}

/// The base items of each installed client of `game` (their names in lower case). A client's tables are read once
/// after each update of the game (its index alone is 100 MB) and kept beside the downloaded filters.
fn client_bases(game: &str) -> Vec<Vec<String>> {
    #[derive(Serialize, Deserialize)]
    struct Bases {
        stamp: String,
        game: String,
        names: Vec<String>,
    }
    let read = |root: &str| -> Option<Bases> {
        use crate::patch::apply;
        let stamp = apply::stamp(Path::new(root))?;
        let kept = crate::images::cache_dir()
            .join("filters")
            .join(format!("bases-{}.json", &digest(root)[..16]));
        if let Some(bases) = fs::read(&kept)
            .ok()
            .and_then(|b| serde_json::from_slice::<Bases>(&b).ok())
            .filter(|b| b.stamp == stamp)
        {
            return Some(bases);
        }
        match apply::base_names(Path::new(root)) {
            Ok((game, names)) => {
                let bases = Bases {
                    stamp,
                    game: game.into(),
                    names: names.iter().map(|n| n.to_lowercase()).collect(),
                };
                if let Err(e) = replace(&kept, &serde_json::to_vec(&bases).unwrap_or_default()) {
                    log::warn!("Caching {}: {e}", kept.display());
                }
                Some(bases)
            }
            Err(e) => {
                log::warn!("filters: the base items of {root}: {e}");
                None
            }
        }
    };
    crate::patch::apply::find_installs()
        .iter()
        .filter_map(|root| read(root))
        .filter(|b| b.game == game && !b.names.is_empty())
        .map(|b| b.names)
        .collect()
}

/// `source` as every one of `clients` loads it. The game refuses a whole filter for one base type it does not have,
/// and NeverSink's follows the newest version of the game, which Tencent's client gets later: the names a client lacks
/// are left out, and a rule with none left (it could match nothing there) with them.
fn compatible(source: &str, clients: &[Vec<String>]) -> String {
    let exactly: Vec<HashSet<&str>> = clients
        .iter()
        .map(|bases| bases.iter().map(String::as_str).collect())
        .collect();
    let known = |name: &str, exact: bool| {
        let name = name.to_lowercase();
        clients.iter().zip(&exactly).all(|(bases, exactly)| {
            if exact {
                exactly.contains(name.as_str())
            } else {
                bases.iter().any(|b| b.contains(&name))
            }
        })
    };
    let mut output = String::with_capacity(source.len());
    let mut left_out: BTreeSet<&str> = BTreeSet::new();
    let mut block: Vec<String> = Vec::new();
    let mut dead = false;
    let mut flush = |block: &mut Vec<String>, dead: &mut bool| {
        for line in block.drain(..) {
            // The comments after a rule are the next section's.
            if !*dead || tokens(&line).next().is_none() {
                output.push_str(&line);
                output.push('\n');
            }
        }
        *dead = false;
    };
    for line in source.lines() {
        if matches!(tokens(line).next(), Some("Show" | "Hide" | "Minimal")) {
            flush(&mut block, &mut dead);
        }
        let mut kept = line.to_owned();
        if tokens(line).next() == Some("BaseType") {
            let code = line.split('#').next().unwrap_or("");
            let (condition, list) = code.split_at(code.find('"').unwrap_or(code.len()));
            let operator = condition.trim().trim_start_matches("BaseType").trim();
            if matches!(operator, "" | "=" | "==") && !list.is_empty() {
                let (have, lack): (Vec<&str>, Vec<&str>) = list
                    .split('"')
                    .skip(1)
                    .step_by(2)
                    .partition(|n| known(n, operator == "=="));
                if !lack.is_empty() {
                    left_out.extend(lack);
                    dead |= have.is_empty();
                    kept = format!("{condition}\"{}\"", have.join("\" \""));
                }
            }
        }
        block.push(kept);
    }
    flush(&mut block, &mut dead);
    if !left_out.is_empty() {
        log::info!("filters: not in the installed game, left out: {left_out:?}");
    }
    output
}

const MANIFEST: &str = include_str!("mapping.json");
#[derive(Deserialize)]
struct Pack {
    folder: String,
    files: HashMap<String, String>,
    items: HashMap<String, String>,
}
static PACK: std::sync::LazyLock<Pack> = std::sync::LazyLock::new(|| {
    let mut pack: Pack = serde_json::from_str(MANIFEST).expect("embedded sound mapping");
    // The two games differ in the capitalization of e.g. An Audience with the King.
    pack.items = pack
        .items
        .into_iter()
        .map(|(name, file)| (name.to_ascii_lowercase(), file))
        .collect();
    pack
});

const SOUND_URL: &str = "https://github.com/huacnlee/pobt/releases/download/v0.13.0/sounds.zip";

// The release asset may be replaced in place. Fetch once per batch.
fn download_sounds() -> Result<Vec<u8>, String> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let path = crate::images::cache_dir().join("filters/sounds.cache");
    cached_download(
        &path,
        &crate::settings::github_url(SOUND_URL),
        64 * 1024 * 1024,
    )
}

fn install_sounds(dir: &Path, data: Vec<u8>) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(data)).map_err(|e| e.to_string())?;
    // Read only the expected paths. Finish extraction before replacing any existing sound.
    let mut files = Vec::new();
    for name in PACK.files.values() {
        let mut entry = zip.by_name(name).map_err(|e| format!("{name}: {e}"))?;
        if entry.size() > 8 * 1024 * 1024 {
            return Err(format!("{name} is too large"));
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        files.push((dir.join(name), bytes));
    }
    files.push((dir.join("mapping.json"), MANIFEST.as_bytes().to_vec()));
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    for (path, bytes) in files {
        if fs::read(&path).ok().as_ref() != Some(&bytes) {
            replace(&path, &bytes).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn category(block: &[&str]) -> Option<&'static str> {
    let has = |key: &str| block.iter().any(|l| l.trim().starts_with(key));
    let class = block
        .iter()
        .find_map(|l| l.trim().strip_prefix("Class "))?
        .trim_start_matches("==")
        .trim()
        .trim_matches('"');
    let unique = has("Rarity Unique") || has("Rarity == Unique");
    Some(match class {
        "Maps" | "Waystones" if has("AnyEnchantment True") => "附魔地图",
        "Maps" | "Waystones" if has("WaystoneTier >= 15") || has("MapTier >= 15") => "高级地图",
        "Maps" | "Waystones" => "地图",
        "Map Fragments" => "地图碎片",
        "Jewels" | "Abyss Jewels" => {
            if unique {
                "传奇珠宝"
            } else {
                "珠宝"
            }
        }
        "Relics" | "Sanctum Relics" => {
            if unique {
                "传奇遗物"
            } else {
                "遗物"
            }
        }
        "Flasks" | "Life Flasks" | "Mana Flasks" | r#"Life Flasks" "Mana Flasks"# => {
            if unique {
                "传奇药剂"
            } else {
                "药剂"
            }
        }
        "Quest Items" | r#"Instance Local Items" "Quest Items"# => "任务物品",
        "Skill Gems"
        | "Support Gems"
        | "Active Skill Gems"
        | "Uncut Skill Gems"
        | r#"Skill Gems" "Support Gems"# => "宝石",
        "Expedition Logbooks" => "探险日志",
        "Tablets" | "Precursor Tablets" => "墓碑",
        _ if unique => "传奇装备",
        _ => return None,
    })
}

fn family(name: &str, high: bool) -> Option<&'static str> {
    Some(match name {
        n if n.contains("Essence of ") => {
            if high || n.starts_with("Greater ") || n.starts_with("Perfect ") {
                "高级精华"
            } else {
                "精华"
            }
        }
        n if n.starts_with("Omen of ") => {
            if high {
                "高级预兆"
            } else {
                "预兆"
            }
        }
        n if n.ends_with(" Catalyst") => "催化剂",
        n if n.ends_with(" Artifact") => "文物",
        n if n.contains("Soul Core of ") => "核心",
        n if n.ends_with(" Rune") => "符文",
        n if n.ends_with(" Shard") => "通货碎片",
        n if n.ends_with(" Breachstone") => "裂隙石",
        n if n.ends_with(" Precursor Tablet") => "墓碑",
        n if n.starts_with("Uncut ") && n.contains("Gem") => "宝石",
        _ => return None,
    })
}

fn tokens(line: &str) -> impl Iterator<Item = &str> {
    line.split('#').next().unwrap_or("").split_whitespace()
}

// Split only exact, quoted alternatives, preserving all other conditions and
// Continue semantics. Each item can still match at most one copy of the rule.
fn render(source: &str) -> (String, BTreeSet<String>) {
    let folder = &PACK.folder;
    let mut used = BTreeSet::new();
    let mut output = String::with_capacity(source.len());
    let lines: Vec<_> = source.lines().collect();
    let mut starts: Vec<_> = lines
        .iter()
        .enumerate()
        .filter_map(|(i, l)| {
            matches!(tokens(l).next(), Some("Show" | "Hide" | "Minimal")).then_some(i)
        })
        .collect();
    starts.push(lines.len());
    for line in &lines[..starts[0]] {
        output.push_str(line);
        output.push('\n')
    }
    for pair in starts.windows(2) {
        let block = &lines[pair[0]..pair[1]];
        let find = |key: &str| block.iter().position(|l| tokens(l).next() == Some(key));
        let alert = block.iter().position(|l| {
            matches!(
                tokens(l).next(),
                Some("PlayAlertSound" | "PlayAlertSoundPositional")
            )
        });
        if tokens(block[0]).next() != Some("Show")
            || alert.is_none()
            || find("CustomAlertSound").is_some()
            || find("CustomAlertSoundOptional").is_some()
        {
            for line in block {
                output.push_str(line);
                output.push('\n')
            }
            continue;
        }
        let alert = alert.unwrap();
        let base = find("BaseType");
        let header = block[0];
        let high = header.contains("!apex_") || header.contains("!currency_a");
        let tag = if header.contains("$type->gems") {
            Some("宝石")
        } else if header.contains("$type->exoticbases") {
            Some("高阶装备底子")
        } else if header.contains("$type->uniques") {
            Some("传奇装备")
        } else {
            None
        };
        let fallback = category(block).or(tag).and_then(|s| PACK.files.get(s));
        let mut groups: std::collections::BTreeMap<Option<&String>, Vec<&str>> = Default::default();
        if let Some(i) = base {
            let code = block[i].split('#').next().unwrap().trim();
            if let Some(list) = code
                .strip_prefix("BaseType")
                .and_then(|s| s.trim_start().strip_prefix("=="))
            {
                let parts: Vec<_> = list.split('"').collect();
                if parts.len() >= 3
                    && parts.len() % 2 == 1
                    && parts.iter().step_by(2).all(|s| s.trim().is_empty())
                {
                    for &name in parts.iter().skip(1).step_by(2) {
                        let sound = PACK
                            .items
                            .get(&name.to_ascii_lowercase())
                            .or_else(|| family(name, high).and_then(|s| PACK.files.get(s)))
                            .or(fallback);
                        groups.entry(sound).or_default().push(name);
                    }
                }
            }
        }
        if groups.is_empty() {
            groups.insert(fallback, vec![]);
        }
        let split = groups.len() > 1;
        for (sound, names) in groups {
            for (i, line) in block.iter().enumerate() {
                if Some(i) == base && split {
                    output.push_str(&format!("\tBaseType == \"{}\"", names.join("\" \"")));
                } else if let Some(file) = sound.filter(|_| i == alert) {
                    used.insert(file.clone());
                    let volume = tokens(line).nth(2).unwrap_or("300");
                    output.push_str(&format!("\tCustomAlertSound \"{folder}\\{file}\" {volume}"));
                } else {
                    output.push_str(line)
                }
                output.push('\n');
            }
        }
    }
    (output, used)
}

fn digest(s: &str) -> String {
    format!("{:x}", Sha256::digest(s.as_bytes()))
}

fn installed(source: &Source, path: &Path) -> Result<Option<Installed>, String> {
    let data = match fs::read_to_string(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        other => other.map_err(|e| e.to_string())?,
    };
    let conflict = format!(
        "{} has local changes. Rename it before installing.",
        path.display()
    );
    let (header, body) = data.split_once('\n').ok_or_else(|| conflict.clone())?;
    let info: Installed = serde_json::from_str(
        header
            .strip_prefix(source.header)
            .ok_or_else(|| conflict.clone())?,
    )
    .map_err(|_| conflict.clone())?;
    if digest(body) != info.hash {
        return Err(conflict);
    }
    Ok(Some(info))
}

fn replace(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    fs::create_dir_all(path.parent().unwrap())?;
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut file = fs::File::create_new(&temp)?;
    let result = (|| {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

#[rustfmt::skip]
const NAMES: [(&str, [&str; 7]); 4] = [
    ("en", ["Start", "Campaign", "League Start", "Atlas", "Atlas Gear", "Atlas Speed", "Treasure"]),
    ("zh-rCN", ["起步", "剧情", "开荒通用", "异界", "异界成型", "异界速刷", "打宝"]),
    ("zh-rTW", ["起步", "劇情", "拓荒通用", "異界", "異界成形", "異界速刷", "打寶"]),
    ("ko-KR", ["시작", "캠페인", "리그 시작", "아틀라스", "장비 완성", "아틀라스 속도전", "득템"]),
];

#[rustfmt::skip]
const OLD_NAMES: [[&str; 7]; 4] = [
    ["Soft","Regular","Semi-Strict","Strict","Very-Strict","Uber-Strict","Uber-Plus"],
    ["宽松","常规","半严格","严格","非常严格","超严格","极严格"],
    ["寬鬆","一般","半嚴格","嚴格","非常嚴格","超嚴格","極嚴格"],
    ["느슨함","일반","약간 엄격","엄격","매우 엄격","초엄격","최고 엄격"],
];

fn run(
    source: &Source,
    language: &str,
    root: &Path,
    game: &str,
    action: &str,
    download: impl Fn(&str, usize) -> Result<String, String>,
    audio: impl FnOnce() -> Result<Vec<u8>, String>,
) -> Result<Value, String> {
    let dir = game_dir(root, game)?;
    if !source.homes.iter().any(|(g, _)| *g == game) {
        return Err(format!("{} has no filter for this game", source.name));
    }
    if action == "directory" {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        return Ok(json!({"path":dir}));
    }
    let names = (source.names)(source, language);
    let paths: Vec<PathBuf> = names
        .iter()
        .map(|name| dir.join(format!("{name}.filter")))
        .collect();
    // A language switch must not lose the subscription. Only migrate intact managed files.
    let mut obsolete = Vec::new();
    for (level, file) in (source.renamed)().into_iter().collect::<BTreeSet<_>>() {
        let path = dir.join(file);
        if path != paths[level]
            && let Ok(Some(info)) = installed(source, &path)
        {
            obsolete.push((level, path, info));
        }
    }
    let mut current = paths
        .iter()
        .map(|path| installed(source, path))
        .collect::<Result<Vec<_>, _>>()?;
    if action == "remove" {
        // Its own files only: one the player changed stopped above. The sounds stay, for the player's filters may
        // play them.
        for path in paths.iter().chain(obsolete.iter().map(|(_, path, _)| path)) {
            match fs::remove_file(path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
                _ => {}
            }
        }
        obsolete.clear();
        current.iter_mut().for_each(|c| *c = None);
    }
    let previous = current
        .iter()
        .flatten()
        .next()
        .or_else(|| obsolete.first().map(|(_, _, info)| info))
        .map(|i| i.options.clone());
    let options = match action {
        "status" | "remove" => None,
        "check" => previous,
        "startup" => previous.filter(|o| o.auto),
        _ => Some(serde_json::from_str::<Options>(action).map_err(|e| e.to_string())?),
    };
    // The Chinese drop sounds are offered in a Chinese interface only: in another language, the filters (updates at
    // the start too) keep NeverSink's own sounds.
    let chinese = language.starts_with("zh");
    let options = options.map(|o| Options {
        custom: o.custom && chinese,
        ..o
    });
    let shared = dir.join(&PACK.folder);
    if let Some(options) = options {
        if !options.style.is_empty() && !(source.styles)(game).contains(&options.style.as_str()) {
            return Err(format!("{} has no style {}", source.name, options.style));
        }
        // No partial install on network failure, even if the last level fails.
        let mut pending = Vec::new();
        for (level, path) in paths.iter().enumerate() {
            let text = download(&options.style, level).map_err(|e| format!("{}: {e}", source.variants[level]))?;
            let (body, sounds) = if options.custom {
                render(&text)
            } else {
                (text, BTreeSet::new())
            };
            let next = Installed {
                options: options.clone(),
                hash: digest(&body),
                sounds,
            };
            if current[level].as_ref() != Some(&next) {
                let header = serde_json::to_string(&next).map_err(|e| e.to_string())?;
                pending.push((level, path, next, format!("{}{header}\n{body}", source.header)));
            }
        }
        if action == "check" {
            let updates: Vec<_> = pending
                .iter()
                .map(|(level, _, _, _)| &names[*level])
                .collect();
            return Ok(json!({"updates":updates}));
        }
        let pack = if options.custom { Some(audio()?) } else { None };
        for (level, path, _, _) in &pending {
            if installed(source, path)? != current[*level] {
                return Err(format!("{} changed during download", path.display()));
            }
        }
        if let Some(data) = pack {
            install_sounds(&shared, data)?;
        }
        for (level, path, next, data) in pending {
            replace(path, data.as_bytes()).map_err(|e| e.to_string())?;
            current[level] = Some(next);
        }
        for (_, path, info) in obsolete {
            if installed(source, &path)?.as_ref() == Some(&info) {
                fs::remove_file(path).map_err(|e| e.to_string())?;
            }
        }
    } else {
        for (level, _, info) in obsolete {
            current[level].get_or_insert(info);
        }
    }
    let count = current.iter().flatten().count();
    let options = current.iter().flatten().next().map(|i| &i.options);
    Ok(
        json!({"names":names,"options":options,"count":count,"total":names.len(),"path":dir,"shared":shared}),
    )
}

/// One at a time for each game; reads can use the last installed files while a startup download is in progress.
fn lock(game: &str) -> std::sync::MutexGuard<'static, ()> {
    static LOCKS: [std::sync::Mutex<()>; 2] =
        [std::sync::Mutex::new(()), std::sync::Mutex::new(())];
    LOCKS[usize::from(game == "poe2")]
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn said(result: Result<Value, String>) -> String {
    result
        .unwrap_or_else(|error| json!({"error":error}))
        .to_string()
}

/// `action` on `source`'s filters of `game`: "status", "directory", "check", "remove", or its options to install or
/// update it. "own" is the player's own files ("status", "remove:<name>"); "" is all of them: "sources" lists those of
/// the game, "startup" updates what is installed.
pub fn api(game: &str, source: &str, action: &str, language: &str) -> String {
    let _guard = (!matches!(action, "status" | "directory" | "sources")).then(|| lock(game));
    // Read only when a filter is downloaded, once for all its levels.
    let bases = std::cell::LazyCell::new(|| client_bases(game));
    let of = |source: &Source| {
        let root = dirs::document_dir().ok_or("Documents unavailable")?.join("My Games");
        run(
            source,
            language,
            &root,
            game,
            action,
            |style, level| (source.fetch)(game, style, level).map(|text| compatible(&text, &bases)),
            download_sounds,
        )
    };
    said(match (source, action) {
        ("", "sources") => Ok(sources(game)),
        ("", "startup") => {
            // One source that fails keeps no other from its update.
            let covers = |s: &&Source| s.homes.iter().any(|(g, _)| *g == game);
            let mut failed: Vec<String> = SOURCES
                .iter()
                .filter(covers)
                .filter_map(|s| of(s).err().map(|e| format!("{}: {e}", s.name)))
                .collect();
            failed.extend(own::on(game, |own| own.refresh()).err());
            if failed.is_empty() { Ok(json!({})) } else { Err(failed.join(" · ")) }
        }
        ("own", "status") => own::on(game, |own| Ok(own.status())),
        ("own", _) => match action.strip_prefix("remove:") {
            Some(name) => own::on(game, |own| own.remove(name)),
            None => Err("Invalid action".into()),
        },
        _ => match SOURCES.iter().find(|s| s.id == source) {
            Some(s) => of(s),
            None => Err("Invalid source".into()),
        },
    })
}

/// Adds the player's own filter at `path` to `game`'s, with POBT's drop sounds when `custom`.
pub fn add(game: &str, path: &Path, custom: bool) -> String {
    let _guard = lock(game);
    said(own::on(game, |own| own.add(path, custom)))
}

#[cfg(test)]
mod tests;
