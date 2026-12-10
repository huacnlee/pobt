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
//! of Exile's: their downsides, worded with the common stats). The game shows a stat with the one description of the
//! common file wherever it is (the altar's file has none of those downsides, and includes nothing), so a description
//! that equipment shares with maps or altars (an altar's "-#% to Cold Resistance") is left as it is: a colour, a mark
//! or a tier written for one would show on the other. The page lists it with its map's or altar's, as shared.
//!
//! A description is shared by every mod of its stats, on every base, so a tier is told by the value, and said only
//! where the value tells it. The mods of a description's stats that roll as prefixes or suffixes on items (gear,
//! flasks, jewels, abyss jewels…) make ladders: those of a domain whose ids differ by their number alone
//! (`IncreasedLife0` to `IncreasedLife12`, `AbyssJewelAddedLife1` to `4`), each mod its range of the description's
//! first stat. Path of Exile 2 counts a mod's tier up from its ladder's least, the same on every base. Path of Exile
//! counts down from the best the item's base rolls, so one range is another tier on another base (+25 to 39 life:
//! T11 on body armour, T6 on rings); the bases are told apart by the mods' spawn tags (`ring`, `body_armour`, the
//! others `default`), and a range gets a tier only when every base that rolls it gives it the same one. A value in
//! the ranges of several ladders (a gear's and a jewel's) gets what they all agree on: the affix, the tier, or none.
//! Each range with something to say gets a variant before the description's own, which says it (`[P T1] `). A value
//! no ladder rolls (a unique's, an implicit's) gets nothing; a value of two mods added together (a prefix and a
//! hybrid of the same stat) is told by what it adds up to, as with any patch of descriptions. The game's advanced
//! description (Alt) says each mod's own tier on its base.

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
    /// Tiers counted from the best a base rolls, told by the mods' spawn tags (Path of Exile), or from the least
    /// (Path of Exile 2).
    from_best: bool,
}

/// Path of Exile's item domains: gear, flasks, jewels, abyss jewels, cluster jewels, tinctures, charms.
const POE1: Layout = Layout {
    dir: "metadata/statdescriptions/",
    tables: "data/",
    groups: [
        (Group::Equip, &[1, 2, 10, 13, 21, 34, 35], true, &[]),
        (Group::Map, &[5], true, &["map_stat_descriptions"]),
        (Group::Altar, &[29], false, &["primordial_altar_stat_descriptions"]),
    ],
    from_best: true,
};

/// Path of Exile 2's item domains: gear, flasks and charms, jewels.
const POE2: Layout = Layout {
    dir: "data/statdescriptions/",
    tables: "data/balance/",
    groups: [
        (Group::Equip, &[1, 2, 11], true, &[]),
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
/// Path of Exile's: the tags of the bases a mod spawns on and its weight on each, in order (dat-schema's
/// `SpawnWeight_TagsKeys` and `SpawnWeight_Values`, whose rows are the size of the game's).
const MOD_SPAWN_TAGS: usize = 158;
const MOD_SPAWN_WEIGHTS: usize = 174;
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

/// A mod of a ladder: its ranges by stat, and the bases it spawns on (Path of Exile's: tags and weights, in order).
#[derive(Debug, Clone)]
pub struct Rung {
    pub ranges: BTreeMap<String, (i64, i64)>,
    pub spawn: Vec<(String, i32)>,
}

impl Rung {
    /// Whether it rolls on a base of `kind` (a spawn tag; `default`, a base of none of the ladder's): by the weight of
    /// its first tag such a base has.
    fn rolls(&self, kind: &str) -> bool {
        self.spawn.iter().find(|(t, _)| t == kind || t == "default").is_some_and(|(_, w)| *w > 0)
    }
}

/// The mods of a description's stats in one domain that differ by their number alone, all prefixes or all suffixes.
#[derive(Debug, Clone)]
pub struct Ladder {
    pub affix: char,
    pub rungs: Vec<Rung>,
}

impl Ladder {
    /// The ranges of the stat `lead`, each with its tier where every base that rolls it gives the same; None when two
    /// ranges meet (the value would not tell them apart).
    pub fn tiers(&self, lead: &str, from_best: bool) -> Option<Vec<(i64, i64, Option<usize>)>> {
        let mut rungs: Vec<((i64, i64), &Rung)> = self.rungs.iter().map(|r| r.ranges.get(lead).map(|x| (*x, r))).collect::<Option<_>>()?;
        rungs.sort_by_key(|(x, _)| *x);
        rungs.dedup_by_key(|(x, _)| *x);
        if rungs.windows(2).any(|w| w[0].0 .1 >= w[1].0 .0) || rungs.iter().any(|((a, b), _)| a > b) {
            return None;
        }
        if !from_best {
            return Some(rungs.iter().enumerate().map(|(i, ((a, b), _))| (*a, *b, Some(i + 1))).collect());
        }
        // Each kind of base a rung names (a ring, named to roll none of the best), the rungs it rolls, counted down
        // from its best.
        let mut kinds: Vec<&str> = rungs.iter().flat_map(|(_, r)| r.spawn.iter().map(|(t, _)| t.as_str())).collect();
        kinds.push("default");
        kinds.sort();
        kinds.dedup();
        let mut seen: Vec<HashSet<usize>> = vec![HashSet::new(); rungs.len()];
        for kind in kinds {
            let rolled: Vec<usize> = (0..rungs.len()).filter(|i| rungs[*i].1.rolls(kind)).collect();
            for (k, i) in rolled.iter().enumerate() {
                seen[*i].insert(rolled.len() - k);
            }
        }
        Some(
            rungs
                .iter()
                .zip(seen)
                .filter(|(_, tiers)| !tiers.is_empty())
                .map(|(((a, b), _), tiers)| (*a, *b, (tiers.len() == 1).then(|| *tiers.iter().next().unwrap())))
                .collect(),
        )
    }
}

/// What the game's mods say of its descriptions: each group's stats, and the ladders of equipment's.
#[derive(Debug, Default)]
pub struct Mods {
    pub stats: HashMap<Group, HashSet<String>>,
    /// By the stats, sorted and joined by a space.
    pub ladders: HashMap<String, Vec<Ladder>>,
    from_best: bool,
}

fn stats_key(stats: &[String]) -> String {
    let mut s = stats.to_vec();
    s.sort();
    s.join(" ")
}

impl Mods {
    /// Read from the game's Mods, Stats (and Path of Exile's Tags).
    pub fn read(files: &mut Files, game: &str) -> io::Result<Mods> {
        let lay = layout(game);
        let stats = Table::parse(files.read(&format!("{}stats.datc64", lay.tables))?)?;
        let mods = Table::parse(files.read(&format!("{}mods.datc64", lay.tables))?)?;
        let tags = if lay.from_best { Some(Table::parse(files.read(&format!("{}tags.datc64", lay.tables))?)?) } else { None };
        let stat_ids: Vec<String> = (0..stats.rows).map(|r| stats.string(r, 0).unwrap_or_default()).collect();
        let mut out = Mods { from_best: lay.from_best, ..Mods::default() };
        // Equipment's prefixes and suffixes by their stats, then by their ladder: their domain and their id without its
        // number (`IncreasedLife0` to `IncreasedLife12`; an essence's, `IncreasedLifeEssence1`, is another).
        let mut ladders: HashMap<String, HashMap<(u32, String), Vec<(u32, Rung)>>> = HashMap::new();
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
            let spawn: Vec<(String, i32)> = match &tags {
                Some(tags) => mods.keys(r, MOD_SPAWN_TAGS).iter().map(|k| tags.string(*k, 0).unwrap_or_default()).zip(mods.ints(r, MOD_SPAWN_WEIGHTS)).collect(),
                None => Vec::new(),
            };
            // A mod of Path of Exile that spawns on no base (an essence's, a league's of old) is no tier.
            if lay.from_best && !spawn.iter().any(|(_, w)| *w > 0) {
                continue;
            }
            let names: Vec<String> = ids.into_iter().map(|(_, s)| s).collect();
            let id = mods.string(r, 0).unwrap_or_default();
            let stem = id.trim_end_matches(|c: char| c.is_ascii_digit() || c == '_').to_string();
            ladders.entry(stats_key(&names)).or_default().entry((domain, stem)).or_default().push((generation, Rung { ranges, spawn }));
        }
        for (key, by_stem) in ladders {
            let mut kept: Vec<((u32, String), Vec<(u32, Rung)>)> = by_stem.into_iter().collect();
            kept.sort_by(|a, b| a.0.cmp(&b.0));
            if !lay.from_best {
                // Path of Exile 2's mods say not where they spawn: of a domain's ladders, the longest (of the same
                // length, the first by name), the others (an essence's) being no tier.
                let mut longest: HashMap<u32, ((u32, String), Vec<(u32, Rung)>)> = HashMap::new();
                for (k, v) in kept {
                    if longest.get(&k.0).is_none_or(|l| v.len() > l.1.len()) {
                        longest.insert(k.0, (k, v));
                    }
                }
                kept = longest.into_values().collect();
            }
            let list: Vec<Ladder> = kept
                .into_iter()
                .filter(|(_, rungs)| rungs.iter().all(|(g, _)| *g == rungs[0].0))
                .map(|(_, rungs)| Ladder { affix: if rungs[0].0 == PREFIX { 'P' } else { 'S' }, rungs: rungs.into_iter().map(|(_, r)| r).collect() })
                .collect();
            if !list.is_empty() {
                out.ladders.insert(key, list);
            }
        }
        Ok(out)
    }

    /// The group of a block of the common file, by its stats: the first whose mods have all of them.
    fn group_of(&self, block: &Block) -> Option<Group> {
        if self.shared(block) {
            return [Group::Map, Group::Altar].into_iter().find(|g| self.stats.get(g).is_some_and(|s| block.stats.iter().any(|x| s.contains(x))));
        }
        [Group::Equip, Group::Map, Group::Altar].into_iter().find(|g| self.stats.get(g).is_some_and(|s| block.stats.iter().all(|x| s.contains(x))))
    }

    /// Whether a block of the common file is an equipment mod's that maps' or altars' mods also show (an altar's
    /// "-#% to Cold Resistance"): the game shows them all with it, so the patch changes it for none of them.
    pub fn shared(&self, block: &Block) -> bool {
        let has = |g: Group, all: bool| {
            self.stats.get(&g).is_some_and(|s| if all { block.stats.iter().all(|x| s.contains(x)) } else { block.stats.iter().any(|x| s.contains(x)) })
        };
        has(Group::Equip, true) && (has(Group::Map, false) || has(Group::Altar, false))
    }

    /// An equipment description's ranges of its first stat with what all its ladders agree a value there is: the
    /// affix and the tier (either None where they differ).
    pub fn ranges(&self, block: &Block) -> Vec<(i64, i64, Option<char>, Option<usize>)> {
        let Some(ladders) = self.ladders.get(&stats_key(&block.stats)) else { return Vec::new() };
        let pieces: Vec<(i64, i64, char, Option<usize>)> = ladders
            .iter()
            .filter_map(|l| l.tiers(&block.stats[0], self.from_best).map(|t| t.into_iter().map(|(a, b, n)| (a, b, l.affix, n)).collect::<Vec<_>>()))
            .flatten()
            .collect();
        let mut points: Vec<i64> = pieces.iter().flat_map(|(a, b, _, _)| [*a, b + 1]).collect();
        points.sort();
        points.dedup();
        let mut out: Vec<(i64, i64, Option<char>, Option<usize>)> = Vec::new();
        for w in points.windows(2) {
            let (lo, hi) = (w[0], w[1] - 1);
            let over: Vec<_> = pieces.iter().filter(|(a, b, _, _)| *a <= lo && hi <= *b).collect();
            let Some(first) = over.first() else { continue };
            let affix = over.iter().all(|p| p.2 == first.2).then_some(first.2);
            let tier = first.3.filter(|t| over.iter().all(|p| p.3 == Some(*t)));
            match out.last_mut() {
                Some(last) if last.1 + 1 == lo && last.2 == affix && last.3 == tier => last.1 = hi,
                _ => out.push((lo, hi, affix, tier)),
            }
        }
        out
    }

    /// An equipment description's ranges with the tag before a value in them (`[P T1] `, `[P] `), those with one.
    pub fn tags(&self, block: &Block, affix: bool, tier: bool) -> Vec<(i64, i64, String)> {
        let mut out: Vec<(i64, i64, String)> = Vec::new();
        for (a, b, p, t) in self.ranges(block) {
            let p = p.filter(|_| affix);
            let t = t.filter(|_| tier);
            let tag = match (p, t) {
                (Some(p), Some(t)) => format!("[{p} T{t}] "),
                (Some(p), None) => format!("[{p}] "),
                (None, Some(t)) => format!("[T{t}] "),
                (None, None) => continue,
            };
            match out.last_mut() {
                Some(last) if last.1 + 1 == a && last.2 == tag => last.1 = b,
                _ => out.push((a, b, tag)),
            }
        }
        out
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
    /// An equipment mod's affix (`P`, `S`), when every value the patch tags says the same, and how many of its ranges
    /// the patch says the tier of (0: none, the bases telling it differently).
    pub affix: Option<char>,
    pub tiers: usize,
    /// Shown on equipment and on maps or altars alike (the game's one description of them all), so not styled.
    pub shared: bool,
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
            let ranges = if group == Group::Equip { mods.ranges(&block) } else { Vec::new() };
            let affix = ranges.first().and_then(|r| r.2).filter(|p| ranges.iter().all(|r| r.2 == Some(*p)));
            let tiers = ranges.iter().filter(|r| r.3.is_some()).count();
            let shared = own.is_none() && mods.shared(&block);
            out.push(Unit { group, key, text, en, affix, tiers, shared });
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
            // A description equipment shares with maps or altars stays as the game ships it: a style of either would
            // show on the other.
            if own.is_none() && mods.shared(block) {
                continue;
            }
            let style = config.mods.get(&format!("{}/{}", group.name(), block.key()));
            let tags = if group == Group::Equip { mods.tags(block, config.affix, config.tier) } else { Vec::new() };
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
            let rewritten = desc::rewrite(&text, &blocks, &edits);
            // written only when the game reads it as it reads the file shipped: else the file is left as shipped
            if desc::walk(&rewritten).is_none() || desc::walk(&rewritten) != desc::walk(&text) {
                log::warn!("the mod patch leaves {path} as shipped: its rewrite does not read as the game reads it");
                continue;
            }
            out.push((path, desc::encode(&rewritten, bom)));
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

    fn rung(a: i64, b: i64, spawn: &[(&str, i32)]) -> Rung {
        Rung { ranges: BTreeMap::from([("base_maximum_life".to_string(), (a, b))]), spawn: spawn.iter().map(|(t, w)| (t.to_string(), *w)).collect() }
    }

    /// Path of Exile's life prefixes as the game spawns them (Mods `IncreasedLife0` to `12`, their ranges by tens).
    fn life() -> Ladder {
        let mut rungs: Vec<Rung> = (0..8).map(|i| rung(i * 10, i * 10 + 9, &[("weapon", 0), ("default", 1000)])).collect();
        rungs.push(rung(80, 89, &[("weapon", 0), ("ring", 0), ("default", 1000)]));
        rungs.push(rung(90, 99, &[("boots", 0), ("ring", 0), ("default", 1000)]));
        rungs.push(rung(100, 109, &[("shield", 1000), ("body_armour", 1000), ("default", 0)]));
        rungs.push(rung(110, 119, &[("body_armour", 1000), ("default", 0)]));
        rungs.push(rung(120, 129, &[("body_armour", 1000), ("default", 0)]));
        Ladder { affix: 'P', rungs }
    }

    #[test]
    fn a_tier_is_said_where_every_base_gives_the_same() {
        let tiers = life().tiers("base_maximum_life", true).unwrap();
        // The two best roll on body armours alone; the others are other tiers on shields, rings, boots, helmets.
        assert_eq!(tiers[12], (120, 129, Some(1)));
        assert_eq!(tiers[11], (110, 119, Some(2)));
        assert!(tiers[..11].iter().all(|t| t.2.is_none()));
        // Path of Exile 2 counts up, the same on every base.
        assert_eq!(life().tiers("base_maximum_life", false).unwrap()[2], (20, 29, Some(3)));
        let overlapping = Ladder { affix: 'P', rungs: vec![rung(10, 25, &[]), rung(20, 29, &[])] };
        assert!(overlapping.tiers("base_maximum_life", true).is_none());
        assert!(life().tiers("another_stat", true).is_none());
    }

    #[test]
    fn ladders_of_several_items_tell_what_they_agree_on() {
        let block = desc::parse("description\n\t1 base_maximum_life\n\t1\n\t\t# \"{0:+d} to maximum Life\"\n").remove(0);
        let jewel = Ladder { affix: 'P', rungs: vec![rung(115, 135, &[("default", 1000)])] };
        let suffix = Ladder { affix: 'S', rungs: vec![rung(0, 4, &[("default", 1000)])] };
        let mods = Mods { ladders: HashMap::from([("base_maximum_life".to_string(), vec![life(), jewel, suffix])]), from_best: true, ..Mods::default() };
        let ranges = mods.ranges(&block);
        assert_eq!(ranges[0], (0, 4, None, None));
        assert_eq!(ranges[1], (5, 109, Some('P'), None));
        // 115 to 119: a body armour's T2, a jewel's T1; 120 on: the best of both.
        assert_eq!(&ranges[2..], &[(110, 114, Some('P'), Some(2)), (115, 119, Some('P'), None), (120, 135, Some('P'), Some(1))]);
        assert_eq!(
            mods.tags(&block, true, true),
            vec![(5, 109, "[P] ".to_string()), (110, 114, "[P T2] ".to_string()), (115, 119, "[P] ".to_string()), (120, 135, "[P T1] ".to_string())]
        );
        assert_eq!(mods.tags(&block, false, true), vec![(110, 114, "[T2] ".to_string()), (120, 135, "[T1] ".to_string())]);
    }
}
