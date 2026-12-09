//! The mod patch: the texts of mods (`desc.rs`) in colours the player chose, a mark before them (`★`), and an
//! equipment mod's prefix or suffix and tier before its value (`[P T1] +120 to maximum Life`), written with the price
//! patch into POBT's bundle.
//!
//! A text is coloured with the game's own markup, `<rgb(r,g,b)>{{…}}`, as the game's strings colour theirs
//! (ClientStrings' `<rgb(0,255,0)>{{Completed}}`) and other patches colour mods. Each language's text is changed, so
//! the client shows it in whichever it is set to.
//!
//! What the player configures is a description: the stats it describes (`base_maximum_life`), in a group by where it
//! shows. Equipment's are the descriptions in `stat_descriptions` of the stats of items' prefixes and suffixes (Mods:
//! domain item, generation type prefix or suffix); maps' those of the map files and of areas' prefixes and suffixes;
//! Eldritch altars' those of `primordial_altar_stat_descriptions` (their rewards) and of the altars' own mods (Path
//! of Exile's: their downsides, worded with the common stats).
//!
//! A description is shared by every mod of its stats, so a tier is told by the value: the mods of a description's
//! stats that roll as prefixes or suffixes on items make a ladder (those whose ids differ by their number alone,
//! `IncreasedLife0` to `IncreasedLife12`: of several, the longest), each its range of the description's first stat; a description with a ladder of ranges apart gets a variant
//! for each range, which says the tier, before its own variants. Path of Exile counts tiers from the best (T1, as its
//! own advanced description does on a base that rolls the best), Path of Exile 2 from the least (its own way). A value
//! no tier rolls (a unique's, an implicit's) gets no tier; a value of two mods added together (a prefix and a hybrid
//! of the same stat) is told by what it adds up to, as with any patch of descriptions.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io;

use serde::{Deserialize, Serialize};

use super::dat::Table;
use super::desc::{self, Block, Cond};
use super::Files;

/// Where a mod shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Group {
    Equip,
    Map,
    Altar,
}

impl Group {
    fn name(self) -> &'static str {
        match self {
            Group::Equip => "equip",
            Group::Map => "map",
            Group::Altar => "altar",
        }
    }
}

/// A game's descriptions and the domains of its mods (Mods.Domain: `ModDomains`' row, as the game's tables number
/// them).
struct Layout {
    dir: &'static str,
    tables: &'static str,
    /// Of each group: the mods' domains, whether only their prefixes and suffixes count, and the files that are all
    /// the group's.
    groups: [(Group, &'static [u32], bool, &'static [&'static str]); 3],
    /// Tiers counted from the best (Path of Exile) or from the least (Path of Exile 2).
    from_best: bool,
}

const POE1: Layout = Layout {
    dir: "metadata/statdescriptions/",
    tables: "data/",
    groups: [
        (Group::Equip, &[1], true, &[]),
        (Group::Map, &[5], true, &["map_stat_descriptions"]),
        (Group::Altar, &[29], false, &["primordial_altar_stat_descriptions"]),
    ],
    from_best: true,
};

const POE2: Layout = Layout {
    dir: "data/statdescriptions/",
    tables: "data/balance/",
    groups: [
        (Group::Equip, &[1], true, &[]),
        (Group::Map, &[6], true, &["map_stat_descriptions", "endgame_map_stat_descriptions"]),
        (Group::Altar, &[], false, &["primordial_altar_stat_descriptions"]),
    ],
    from_best: false,
};

fn layout(game: &str) -> &'static Layout {
    if game == "poe2" { &POE2 } else { &POE1 }
}

/// The file the common descriptions are in.
const MAIN: &str = "stat_descriptions";

/// Mods' columns (the same in both games, after its id): its stats, domain, generation type, and each stat's range.
const MOD_STATS: [usize; 4] = [30, 46, 62, 78];
const MOD_DOMAIN: usize = 94;
const MOD_GENERATION: usize = 106;
const MOD_RANGES: usize = 126;
const PREFIX: u32 = 1;
const SUFFIX: u32 = 2;

/// How a description is shown: its colour (`#rrggbb`) and its mark.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Style {
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub mark: Option<String>,
}

/// The player's mod patch: the styles by `<group>/<stats>` (`equip/base_maximum_life`), and whether equipment's mods
/// say their prefix or suffix and their tier.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub affix: bool,
    #[serde(default)]
    pub tier: bool,
    #[serde(default)]
    pub mods: HashMap<String, Style>,
}

fn rgb(color: &str) -> Option<(u8, u8, u8)> {
    let hex = color.strip_prefix('#')?;
    if hex.len() != 6 {
        return None;
    }
    let n = u32::from_str_radix(hex, 16).ok()?;
    Some(((n >> 16) as u8, (n >> 8) as u8, n as u8))
}

/// A mark as it can stand in a text: what would end the text or start markup or a value taken out.
fn clean_mark(mark: &str) -> String {
    mark.chars().filter(|c| !matches!(c, '"' | '{' | '}' | '<' | '>' | '\\' | '\r' | '\n')).take(4).collect()
}

/// `text` as the patch shows it: the mark and the tag before it, all in the colour.
pub fn dress(text: &str, style: Option<&Style>, tag: &str) -> String {
    let mark = style.and_then(|s| s.mark.as_deref()).map(clean_mark).filter(|m| !m.is_empty()).map(|m| format!("{m} ")).unwrap_or_default();
    let inner = format!("{mark}{tag}{text}");
    match style.and_then(|s| s.color.as_deref()).and_then(rgb) {
        Some((r, g, b)) => format!("<rgb({r},{g},{b})>{{{{{inner}}}}}"),
        None => inner,
    }
}

/// The mods of a description's stats that roll as one kind of affix: each its ranges by stat.
#[derive(Debug, Clone)]
pub struct Ladder {
    pub affix: char,
    pub rungs: Vec<BTreeMap<String, (i64, i64)>>,
}

impl Ladder {
    /// The ranges of the stat `lead`, least first, each with its tier; None when two of them meet (the value would not
    /// tell them apart).
    pub fn tiers(&self, lead: &str, from_best: bool) -> Option<Vec<(i64, i64, usize)>> {
        let mut ranges: Vec<(i64, i64)> = self.rungs.iter().map(|r| r.get(lead).copied()).collect::<Option<_>>()?;
        ranges.sort();
        ranges.dedup();
        if ranges.windows(2).any(|w| w[0].1 >= w[1].0) || ranges.iter().any(|r| r.0 > r.1) {
            return None;
        }
        let n = ranges.len();
        Some(ranges.into_iter().enumerate().map(|(i, (a, b))| (a, b, if from_best { n - i } else { i + 1 })).collect())
    }
}

/// What the game's mods say of its descriptions: each group's stats, and the ladders of equipment's.
#[derive(Debug, Default)]
pub struct Mods {
    pub stats: HashMap<Group, HashSet<String>>,
    /// By the stats, sorted and joined by a space.
    pub ladders: HashMap<String, Ladder>,
}

fn stats_key(stats: &[String]) -> String {
    let mut s = stats.to_vec();
    s.sort();
    s.join(" ")
}

impl Mods {
    /// Read from the game's Mods and Stats.
    pub fn read(files: &mut Files, game: &str) -> io::Result<Mods> {
        let lay = layout(game);
        let stats = Table::parse(files.read(&format!("{}stats.datc64", lay.tables))?)?;
        let mods = Table::parse(files.read(&format!("{}mods.datc64", lay.tables))?)?;
        let stat_ids: Vec<String> = (0..stats.rows).map(|r| stats.string(r, 0).unwrap_or_default()).collect();
        let mut out = Mods::default();
        // Equipment's prefixes and suffixes by their stats, then by their ladder: the mod's id without its number
        // (`IncreasedLife0` to `IncreasedLife12`; an essence's, `IncreasedLifeEssence1`, is another ladder).
        let mut kinds: HashMap<String, HashMap<String, Vec<(u32, BTreeMap<String, (i64, i64)>)>>> = HashMap::new();
        for r in 0..mods.rows {
            let ids: Vec<(usize, String)> = MOD_STATS
                .iter()
                .enumerate()
                .filter_map(|(k, col)| mods.key(r, *col).and_then(|s| stat_ids.get(s)).filter(|s| !s.is_empty()).map(|s| (k, s.clone())))
                .collect();
            if ids.is_empty() {
                continue;
            }
            let (domain, generation) = (mods.u32(r, MOD_DOMAIN).unwrap_or(0), mods.u32(r, MOD_GENERATION).unwrap_or(0));
            let affix = generation == PREFIX || generation == SUFFIX;
            for (group, domains, affixes, _) in &lay.groups {
                if domains.contains(&domain) && (affix || !affixes) {
                    out.stats.entry(*group).or_default().extend(ids.iter().map(|(_, s)| s.clone()));
                }
            }
            if !(affix && lay.groups[0].1.contains(&domain)) {
                continue;
            }
            let ranges: BTreeMap<String, (i64, i64)> = ids
                .iter()
                .map(|(k, s)| {
                    let at = MOD_RANGES + 8 * k;
                    (s.clone(), (mods.u32(r, at).unwrap_or(0) as i32 as i64, mods.u32(r, at + 4).unwrap_or(0) as i32 as i64))
                })
                .collect();
            let names: Vec<String> = ids.into_iter().map(|(_, s)| s).collect();
            let id = mods.string(r, 0).unwrap_or_default();
            let stem = id.trim_end_matches(|c: char| c.is_ascii_digit() || c == '_').to_string();
            kinds.entry(stats_key(&names)).or_default().entry(stem).or_default().push((generation, ranges));
        }
        for (key, by_stem) in kinds {
            // The ladder with the most mods (of the same count, the first by name).
            let Some((_, rungs)) = by_stem.into_iter().max_by(|(a, x), (b, y)| x.len().cmp(&y.len()).then(b.cmp(a))) else { continue };
            let generation = rungs[0].0;
            if rungs.iter().any(|(g, _)| *g != generation) {
                continue;
            }
            let affix = if generation == PREFIX { 'P' } else { 'S' };
            out.ladders.insert(key, Ladder { affix, rungs: rungs.into_iter().map(|(_, r)| r).collect() });
        }
        Ok(out)
    }

    /// The group of a block of the common file, by its stats: the first whose mods have all of them.
    fn group_of(&self, block: &Block) -> Option<Group> {
        [Group::Equip, Group::Map, Group::Altar].into_iter().find(|g| self.stats.get(g).is_some_and(|s| block.stats.iter().all(|x| s.contains(x))))
    }

    /// An equipment description's tiers: each range of its first stat, and the tag before a value in it (`[P T1] `).
    pub fn tags(&self, block: &Block, game: &str, affix: bool, tier: bool) -> Vec<(i64, i64, String)> {
        if !(affix || tier) {
            return Vec::new();
        }
        let Some(ladder) = self.ladders.get(&stats_key(&block.stats)) else { return Vec::new() };
        let Some(tiers) = ladder.tiers(&block.stats[0], layout(game).from_best) else { return Vec::new() };
        tiers
            .into_iter()
            .map(|(a, b, t)| {
                let tag = match (affix, tier) {
                    (true, true) => format!("[{} T{t}] ", ladder.affix),
                    (true, false) => format!("[{}] ", ladder.affix),
                    _ => format!("[T{t}] "),
                };
                (a, b, tag)
            })
            .collect()
    }
}

/// The description files of a game that the groups are in, each with the group all its blocks are (None: the common
/// file, whose blocks' groups their stats say), as the index has them (`.csd`, or an older client's `.txt`).
fn description_files(files: &Files, game: &str) -> Vec<(String, Option<Group>)> {
    let lay = layout(game);
    let mut names: Vec<(&str, Option<Group>)> = vec![(MAIN, None)];
    for (group, _, _, own) in &lay.groups {
        names.extend(own.iter().map(|n| (*n, Some(*group))));
    }
    names
        .into_iter()
        .filter_map(|(name, group)| ["csd", "txt"].iter().map(|ext| format!("{}{name}.{ext}", lay.dir)).find(|p| files.has(p)).map(|p| (p, group)))
        .collect()
}

/// The `lang` of a language's section (`LANGUAGES`' code): `Simplified Chinese`, `English`.
pub fn section_of(language: &str) -> String {
    match super::apply::folder_of(language) {
        Some("") | None => "English".into(),
        Some(folder) => folder.split(' ').map(|w| w[..1].to_uppercase() + &w[1..]).collect::<Vec<_>>().join(" "),
    }
}

/// A text as the page lists it: values as `#`, the game's links and markup as what they show.
pub fn plain(text: &str) -> String {
    let mut out = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            // `{0}`, `{0:+d}`: a value. `{{`, `}}`: a brace of markup.
            '{' if chars.peek() == Some(&'{') => {
                chars.next();
            }
            '}' if chars.peek() == Some(&'}') => {
                chars.next();
            }
            '{' => {
                let spec: String = chars.by_ref().take_while(|c| *c != '}').collect();
                out.push_str(if spec.contains('+') { "+#" } else { "#" });
            }
            // `<rgb(…)>`, `<enchanted>`: markup.
            '<' => {
                let _: String = chars.by_ref().take_while(|c| *c != '>').collect();
            }
            // `[Thread|丝线]`: a link, as what it shows.
            '[' => {
                let inner: String = chars.by_ref().take_while(|c| *c != ']').collect();
                out.push_str(inner.rsplit('|').next().unwrap_or(""));
            }
            '\\' if chars.peek() == Some(&'n') => {
                chars.next();
                out.push_str(" / ");
            }
            c => out.push(c),
        }
    }
    out.trim().to_string()
}

/// A description the player may style.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    pub group: Group,
    /// Its stats, by a space.
    pub key: String,
    /// Its text in the client's language, and in English.
    pub text: String,
    pub en: String,
    /// An equipment mod's affix (`P`, `S`) and how many tiers the patch tells apart; none when it tells none.
    pub affix: Option<char>,
    pub tiers: usize,
}

/// The descriptions of each group of the game in `files`, in the client's `language`.
pub fn list(files: &mut Files, game: &str, language: &str) -> io::Result<Vec<Unit>> {
    let mods = Mods::read(files, game)?;
    let lang = section_of(language);
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (path, own) in description_files(files, game) {
        let (text, _) = desc::decode(&files.read(&path)?)?;
        for block in desc::parse(&text) {
            let Some(group) = own.or_else(|| mods.group_of(&block)) else { continue };
            let key = block.key();
            if !seen.insert((group, key.clone())) {
                continue;
            }
            let first = |lang: &str| block.section(lang).and_then(|s| s.variants.first()).map(|v| plain(&v.text)).unwrap_or_default();
            let en = first("English");
            let shown = first(&lang);
            let text = if shown.is_empty() { en.clone() } else { shown };
            if text.is_empty() || en.starts_with("[DNT]") {
                continue;
            }
            let tiers = if group == Group::Equip { mods.tags(&block, game, true, true) } else { Vec::new() };
            let affix = (!tiers.is_empty()).then(|| mods.ladders[&stats_key(&block.stats)].affix);
            out.push(Unit { group, key, text, en, affix, tiers: tiers.len() });
        }
    }
    Ok(out)
}

/// The description files `config` changes, as the game will read them, and how many descriptions it changed.
pub fn patch(files: &mut Files, game: &str, config: &Config) -> io::Result<(Vec<(String, Vec<u8>)>, usize)> {
    let tags_wanted = config.affix || config.tier;
    if config.mods.is_empty() && !tags_wanted {
        return Ok((Vec::new(), 0));
    }
    let mods = Mods::read(files, game)?;
    let mut out = Vec::new();
    let mut changed = 0;
    for (path, own) in description_files(files, game) {
        let (text, bom) = desc::decode(&files.read(&path)?)?;
        let blocks = desc::parse(&text);
        let mut edits = HashMap::new();
        for block in &blocks {
            let Some(group) = own.or_else(|| mods.group_of(block)) else { continue };
            let style = config.mods.get(&format!("{}/{}", group.name(), block.key()));
            let tags = if group == Group::Equip { mods.tags(block, game, config.affix, config.tier) } else { Vec::new() };
            if style.is_none() && tags.is_empty() {
                continue;
            }
            changed += 1;
            for section in &block.sections {
                for v in section.variants.iter().filter(|v| !v.conds.is_empty()) {
                    let mut lines: desc::Replace = Vec::new();
                    for (a, b, tag) in &tags {
                        if let Some((lo, hi)) = v.conds[0].within(*a, *b) {
                            let mut conds = v.conds.clone();
                            conds[0] = Cond::Range(Some(lo), Some(hi));
                            lines.push((conds, dress(&v.text, style, tag)));
                        }
                    }
                    if lines.is_empty() && style.is_none() {
                        continue;
                    }
                    lines.push((v.conds.clone(), dress(&v.text, style, "")));
                    edits.insert(v.line, lines);
                }
            }
        }
        if !edits.is_empty() {
            out.push((path, desc::encode(&desc::rewrite(&text, &blocks, &edits), bom)));
        }
    }
    Ok((out, changed))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn style(color: &str, mark: &str) -> Style {
        Style { color: Some(color.into()), mark: Some(mark.into()) }
    }

    #[test]
    fn dresses_a_text_in_the_games_markup() {
        assert_eq!(dress("{0:+d} 生命上限", Some(&style("#22c55e", "★")), "[P T1] "), "<rgb(34,197,94)>{{★ [P T1] {0:+d} 生命上限}}");
        assert_eq!(dress("Monsters reflect {0}% of Elemental Damage", None, ""), "Monsters reflect {0}% of Elemental Damage");
        // A mark cannot end the text or open markup; a colour not `#rrggbb` is none.
        assert_eq!(dress("x", Some(&style("red", "\"{★<")), ""), "★ x");
    }

    #[test]
    fn plain_texts() {
        assert_eq!(plain("{0:+d} to maximum Life"), "+# to maximum Life");
        assert_eq!(plain("最终首领掉落 {0} 个额外[Thread|丝线]"), "最终首领掉落 # 个额外丝线");
        assert_eq!(plain("<rgb(250,204,21)>{{★ }}Area contains [IgnitedGround]\\nline"), "★ Area contains IgnitedGround / line");
        assert_eq!(section_of("zh-CN"), "Simplified Chinese");
        assert_eq!(section_of("en"), "English");
    }

    #[test]
    fn ladders_tell_tiers_apart_by_value() {
        let rung = |a, b| BTreeMap::from([("base_maximum_life".to_string(), (a, b))]);
        let ladder = Ladder { affix: 'P', rungs: vec![rung(10, 19), rung(30, 39), rung(20, 29), rung(20, 29)] };
        assert_eq!(ladder.tiers("base_maximum_life", true).unwrap(), vec![(10, 19, 3), (20, 29, 2), (30, 39, 1)]);
        assert_eq!(ladder.tiers("base_maximum_life", false).unwrap()[2], (30, 39, 3));
        let overlapping = Ladder { affix: 'P', rungs: vec![rung(10, 25), rung(20, 29)] };
        assert!(overlapping.tiers("base_maximum_life", true).is_none());
        assert!(ladder.tiers("another_stat", true).is_none());
    }
}
