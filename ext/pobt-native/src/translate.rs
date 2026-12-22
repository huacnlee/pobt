//! The dictionary: `en,zh` CSV files in PoeCharm's format, matched exactly
//! or as templates whose `{0}` / `#` stand for the numbers of the text.

use std::{
    collections::HashMap,

    sync::{Arc, RwLock},
};

use crate::text::escape_len;

#[derive(Default)]
pub struct Dictionary {
    exact: HashMap<String, String>,
    /// `exact` by its English in lower case, for text whose case differs.
    folded: HashMap<String, String>,
    /// Key: the English with each placeholder as `\u{1}`; value: the
    /// translation and, per placeholder in the English, its number index.
    templates: HashMap<String, Template>,
    /// Entries with a `{name}` hole, for a name POB puts in ("{name} has no
    /// base cooldown"): the English before and after it, and the translation.
    named: Vec<(String, String, String)>,
    /// The words of rares' names (`stats_words_*.csv`), for `rare`: the first
    /// ones, and the second ones, which the files write after a space; a second
    /// one's translation as the game writes it, after a space of its own or not.
    words: [HashMap<String, String>; 2],
    /// What magic items' names are made of (`item_names.csv`, `scripts/magic-names.mjs`), for `magic`: their
    /// prefixes' and suffixes' names, and the game's formats of them by ClientStrings' id ("MagicNamePrefixSuffix").
    affixes: [HashMap<String, String>; 2],
    magic_formats: HashMap<String, String>,
    /// Its language, and its files' `trs::stamp` as they were read, for `watch`.
    pub(crate) language: String,
    stamp: u64,
    /// The Atlas passive tree's words (`trs/<language>/atlas`, `scripts/atlas-data.mjs`), apart: they are the
    /// realm's own words for the Atlas tree, which another screen's same English should not take.
    atlas: Option<Box<Dictionary>>,
}

const NAME: &str = "{name}";

#[derive(Clone)]
struct Template {
    text: String,
}

/// With `POBT_MISSES` set to a file: the text no rule translated, and how often
/// each was drawn, written to that file now and then (`dump_misses`).
static MISSES: std::sync::Mutex<Option<HashMap<String, u32>>> = std::sync::Mutex::new(None);

fn misses_on() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var_os("POBT_MISSES").is_some())
}

/// Writes the misses so far, most drawn first, when `POBT_MISSES` is set.
pub fn dump_misses() {
    let Some(path) = std::env::var_os("POBT_MISSES") else { return };
    let Some(misses) = MISSES.lock().unwrap().clone() else { return };
    let mut list: Vec<_> = misses.into_iter().collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let text: String = list.iter().map(|(s, n)| format!("{n}	{s}
")).collect();
    let _ = std::fs::write(path, text);
}

/// The dictionary in use; empty until one loads.
pub static DICT: RwLock<Option<Arc<Dictionary>>> = RwLock::new(None);

pub fn current() -> Option<Arc<Dictionary>> {
    DICT.read().ok()?.clone()
}

/// Keeps the dictionary in `slot` as its files are, while the program runs: once a second, a dictionary whose files
/// changed (`trs::stamp`) is read again and put in its place, and `reloaded` is called. Call it once per slot.
pub fn watch(slot: &'static RwLock<Option<Arc<Dictionary>>>, reloaded: impl Fn() + Send + 'static) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(1));
        let Some(dict) = slot.read().unwrap().clone() else { continue };
        if crate::trs::stamp(&dict.language) == dict.stamp {
            continue;
        }
        let fresh = Arc::new(Dictionary::load(&dict.language));
        // not when another language took its place while it was read
        let mut now = slot.write().unwrap();
        if now.as_ref().is_some_and(|d| Arc::ptr_eq(d, &dict)) {
            *now = Some(fresh);
            drop(now);
            log::info!("dictionary {}: its files changed, read again", dict.language);
            reloaded();
        }
    });
}

const HOLE: char = '\u{1}';

/// The English of a template made a key: `{N}` and `#` become holes.
fn template_key(en: &str) -> Option<String> {
    let mut out = String::with_capacity(en.len());
    let mut holes = 0;
    let mut chars = en.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        if c == '{' {
            let rest = &en[i + 1..];
            let digits = rest.chars().take_while(char::is_ascii_digit).count();
            if digits > 0 && rest[digits..].starts_with('}') {
                out.push(HOLE);
                holes += 1;
                for _ in 0..digits + 1 {
                    chars.next();
                }
                continue;
            }
        }
        if c == '#' && !en[i + 1..].starts_with('{') {
            out.push(HOLE);
            holes += 1;
            continue;
        }
        out.push(c);
    }
    (holes > 0).then_some(out)
}

impl Dictionary {
    /// The dictionary of `language`: the CSV files of `trs/<language>`, then, for what they have not, the game's own
    /// words of `trs/<language>/tencent/game.csv` (`scripts/tencent-game.mjs`: every mod, base, unique, gem and
    /// passive), then Path of Exile 2's trade-site mods (`tencent-poe2/stats.csv`), then Path of Exile 2's names
    /// (`tencent-poe2/game.csv`, `scripts/tencent-poe2-names.mjs`: its uniques, bases, gems, runes and soul cores, a
    /// third column their kind). `tencent/game.csv`'s rows whose one hole holds a
    /// name (a third column, "Allocates {0}") are `{name}` entries; those with numbers too are left to `supported`.
    /// `item_names.csv`'s affixes and formats are `magic`'s, not entries; its bases are.
    pub fn load(language: &str) -> Self {
        let mut dict = Dictionary { language: language.to_string(), stamp: crate::trs::stamp(language), ..Default::default() };
        let game = crate::trs::files(&format!("{language}/tencent")).into_iter().filter(|(name, _)| name == "game.csv");
        // PoE2 jewel/item mods the top-level CSVs and PoE1's game.csv lack (e.g. Time-Lost jewel notables).
        let poe2 = crate::trs::files(&format!("{language}/tencent-poe2")).into_iter().filter(|(name, _)| name == "stats.csv");
        let poe2_names = crate::trs::files(&format!("{language}/tencent-poe2")).into_iter().filter(|(name, _)| name == "game.csv");
        let files = crate::trs::files(language).into_iter().map(|(name, d)| (name, d, false));
        // only PoE1's game.csv has holes in its third column; PoE2's has a name's kind there, read as a plain row
        let extra = game.chain(poe2).map(|(name, d)| {
            let is_game = name == "game.csv";
            (name, d, is_game)
        });
        let extra = extra.chain(poe2_names.map(|(_, d)| ("poe2-names.csv".to_string(), d, false)));
        for (name, data, game) in files.chain(extra) {
            let words = !game && name.starts_with("stats_words_");
            let mut reader = csv::ReaderBuilder::new()
                .has_headers(false)
                .flexible(true)
                .from_reader(data.as_slice());
            for record in reader.byte_records().flatten() {
                if record.len() < 2 {
                    continue;
                }
                let mut en = String::from_utf8_lossy(&record[0]).trim_start_matches('\u{feff}').to_string();
                let mut zh = String::from_utf8_lossy(&record[1]).to_string();
                if game && record.len() > 2 {
                    let hole = format!("{{{}}}", String::from_utf8_lossy(&record[2]));
                    if en.matches('{').count() != 1 || !en.contains(&hole) {
                        continue;
                    }
                    (en, zh) = (en.replace(&hole, NAME), zh.replace(&hole, NAME));
                }
                if words {
                    let second = usize::from(en.starts_with(' '));
                    // " Gaze"," 凝视" and " Solace",抚慰: the game's rare names are "灾病 凝视" and "鲜明抚慰"
                    let zh = if second == 1 { zh.trim_end() } else { zh.trim() };
                    dict.words[second].entry(en.trim().to_string()).or_insert_with(|| zh.to_string());
                }
                if !game && name == "item_names.csv" && record.len() > 2 {
                    let (en, zh) = (en.trim().to_string(), zh.trim().to_string());
                    match &record[2] {
                        b"prefix" => drop(dict.affixes[0].entry(en).or_insert(zh)),
                        b"suffix" => drop(dict.affixes[1].entry(en).or_insert(zh)),
                        b"format" => drop(dict.magic_formats.entry(en).or_insert(zh)),
                        _ => dict.insert(en, zh),
                    }
                    continue;
                }
                dict.insert(en, zh);
            }
        }
        if !language.contains('/') {
            let atlas = Dictionary::load(&format!("{language}/atlas"));
            dict.atlas = (!atlas.exact.is_empty()).then(|| Box::new(atlas));
        }
        log::info!("dictionary {language}: {} entries, {} templates", dict.exact.len(), dict.templates.len());
        dict
    }

    /// A dictionary of only `rows` (English, translation), as a CSV of them would be read.
    pub fn of(rows: &[(String, String)]) -> Self {
        let mut dict = Dictionary::default();
        for (en, zh) in rows {
            dict.insert(en.clone(), zh.clone());
        }
        dict
    }

    fn insert(&mut self, en: String, zh: String) {
        let en_t = en.trim();
        if en_t.is_empty() || zh.trim().is_empty() || en_t.starts_with("##") {
            return;
        }
        // A mod of two lines is drawn a line at a time: each line by its own, when the translation has as many.
        if en_t.contains('\n') && en_t.lines().count() == zh.trim().lines().count() {
            for (e, z) in en_t.lines().zip(zh.trim().lines()) {
                self.insert(e.to_string(), z.to_string());
            }
        }
        if let Some((before, after)) = en_t.split_once(NAME) {
            if !after.contains(NAME) {
                self.named.push((before.to_string(), after.to_string(), zh.trim().to_string()));
            }
            return;
        }
        if let Some(key) = template_key(en_t) {
            let t = Template { text: zh.trim().to_string() };
            self.templates.entry(key.clone()).or_insert_with(|| t.clone());
            // Alias in lower case: jewel-granted lines may change word case
            // ("Critical Hit chance For Attacks") without losing distinct rows that only differ by case
            // ("Supported" vs Tencent's "supported") when the exact key is tried first.
            self.templates.entry(key.to_lowercase()).or_insert(t);
        }
        // Exact too: a `#` may be the text's own ("# of Power Charges:"), not a number's.
        self.exact.entry(en_t.to_string()).or_insert_with(|| zh.trim().to_string());
        self.folded.entry(en_t.to_lowercase()).or_insert_with(|| zh.trim().to_string());
    }

    fn lookup_template(&self, s: &str, signed: bool) -> Option<String> {
        let mut key = String::with_capacity(s.len());
        let mut nums: Vec<&str> = Vec::new();
        let b = s.as_bytes();
        let mut i = 0;
        while i < b.len() {
            let start = i;
            let mut j = i;
            // A value range, "(1-2)" or "+(-10-10)": one number to the template.
            let sign = usize::from(signed && b[j] == b'+');
            if let Some(n) = range_len(&b[j + sign..]) {
                nums.push(&s[start..j + sign + n]);
                key.push(HOLE);
                i = j + sign + n;
                continue;
            }
            if signed && (b[j] == b'+' || b[j] == b'-') && j + 1 < b.len() && b[j + 1].is_ascii_digit() {
                j += 1;
            }
            if j < b.len() && b[j].is_ascii_digit() {
                while j < b.len() && b[j].is_ascii_digit() {
                    j += 1;
                }
                // "23,059": POB's thousands separators, a comma before exactly three digits.
                while j + 3 < b.len() && b[j] == b',' && b[j + 1..j + 4].iter().all(u8::is_ascii_digit) && !b.get(j + 4).is_some_and(u8::is_ascii_digit) {
                    j += 4;
                }
                if j + 1 < b.len() && b[j] == b'.' && b[j + 1].is_ascii_digit() {
                    j += 1;
                    while j < b.len() && b[j].is_ascii_digit() {
                        j += 1;
                    }
                }
                nums.push(&s[start..j]);
                key.push(HOLE);
                i = j;
                continue;
            }
            let ch = s[i..].chars().next().unwrap();
            key.push(ch);
            i += ch.len_utf8();
        }
        if nums.is_empty() {
            return None;
        }
        let t = self.templates.get(&key).or_else(|| self.templates.get(&key.to_lowercase()))?;
        Some(fill(&t.text, &nums))
    }

    /// The translation of one plain segment (no escapes), whitespace kept.
    fn segment(&self, seg: &str) -> Option<String> {
        let found = self.lookup(seg);
        let t = seg.trim();
        if found.is_none() && misses_on() && t.bytes().any(|c| c.is_ascii_alphabetic()) {
            *MISSES.lock().unwrap().get_or_insert_default().entry(t.to_string()).or_default() += 1;
        }
        found
    }

    /// `segment`'s lookup, which notes no miss.
    fn lookup(&self, seg: &str) -> Option<String> {
        let t = seg.trim();
        if t.is_empty() || !t.bytes().any(|c| c.is_ascii_alphabetic()) {
            return None;
        }
        let lead = &seg[..seg.len() - seg.trim_start().len()];
        let trail = &seg[seg.trim_end().len()..];
        self.inner(t).map(|f| format!("{lead}{f}{trail}"))
    }

    /// The translation of trimmed text: the dictionary's rules, then text POB
    /// builds around them.
    fn inner(&self, t: &str) -> Option<String> {
        if t.is_empty() || !t.bytes().any(|c| c.is_ascii_alphabetic()) {
            return None;
        }
        self.exact
            .get(t)
            .cloned()
            .or_else(|| self.lookup_template(t, true))
            .or_else(|| self.lookup_template(t, false))
            .or_else(|| {
                // "Label:" when only "Label" is known, or its template ("Flask 1:" by "Flask {0}").
                let base = t.strip_suffix(':')?.trim_end();
                let known = self.exact.get(base).cloned().or_else(|| self.lookup_template(base, false))?;
                Some(format!("{known}:"))
            })
            .or_else(|| {
                // "Label" when only "Label:" is known (POB adds the colon as it draws some).
                let known = self.exact.get(&format!("{t}:"))?;
                Some(known.trim_end_matches([':', '：']).trim_end().to_string())
            })
            .or_else(|| self.folded.get(&t.to_lowercase()).cloned())
            // a support gem as POB names it, which the game's words name with "Support"
            .or_else(|| self.exact.get(&format!("{t} Support")).cloned())
            .or_else(|| self.named(t))
            .or_else(|| self.supported(t))
            .or_else(|| self.phrase(t))
            .or_else(|| self.wrapped(t))
            .or_else(|| self.labelled(t))
            .or_else(|| self.joined(t))
            .or_else(|| self.listed(t))
            .or_else(|| self.noted(t))
            .or_else(|| Some(format!("- {}", self.inner(t.strip_prefix("- ")?)?)))
            .or_else(|| self.delta(t))
            .or_else(|| self.rare(t))
            .or_else(|| self.magic(t))
    }

    /// "Apocalypse Glisten": a rare's name, two words of the game's list, put together as the game does: the second
    /// word's translation after the first, with the space it has of its own ("灾病 凝视") or none ("天启色泽").
    fn rare(&self, t: &str) -> Option<String> {
        let (a, b) = t.split_once(' ')?;
        if b.contains(' ') {
            return None;
        }
        Some(format!("{}{}", self.words[0].get(a)?, self.words[1].get(b)?))
    }

    /// "Alchemist's Diamond Flask of Incision": a magic item's name, a known base with the name of a prefix before it,
    /// of a suffix ("of ...") after it, or both, put together by the game's format for them ("{1} {2} {0}":
    /// "炼金的 手术之 宝钻药剂").
    fn magic(&self, t: &str) -> Option<String> {
        if self.magic_formats.is_empty() {
            return None;
        }
        let base = |s: &str| self.exact.get(s).or_else(|| self.folded.get(&s.to_lowercase())).cloned();
        let format = |id: &str, parts: &[&str]| Some(fill(self.magic_formats.get(id)?, parts));
        // the suffix: from an " of " on, the last one first ("Flask of the Order")
        let suffixes = t.match_indices(" of ").map(|(i, _)| i).filter_map(|i| Some((&t[..i], self.affixes[1].get(&t[i + 1..])?)));
        let prefixed = |s: &str| -> Option<(String, String)> {
            s.match_indices(' ').find_map(|(i, _)| Some((self.affixes[0].get(&s[..i])?.clone(), base(&s[i + 1..])?)))
        };
        for (rest, suffix) in suffixes {
            if let Some((prefix, b)) = prefixed(rest) {
                return format("MagicNamePrefixSuffix", &[&b, &prefix, suffix]);
            }
            if let Some(b) = base(rest) {
                return format("MagicNameSuffix", &[&b, suffix]);
            }
        }
        let (prefix, b) = prefixed(t)?;
        format("MagicNamePrefix", &[&b, &prefix])
    }

    /// "Tornado Shot has no base cooldown or cooldown override": an entry's
    /// `{name}` filled with the name POB put there, translated when known.
    fn named(&self, t: &str) -> Option<String> {
        self.named.iter().find_map(|(before, after, zh)| {
            let name = t.strip_prefix(before.as_str())?.strip_suffix(after.as_str())?.trim();
            if name.is_empty() {
                return None;
            }
            let name = self.inner(name).unwrap_or_else(|| name.to_string());
            Some(zh.replace(NAME, &name))
        })
    }

    /// "Tornado Shot (Disabled)" and "10,383 (Guard)": a known text, or a number, and a known note in brackets
    /// after it, the note known with its brackets or without.
    fn noted(&self, t: &str) -> Option<String> {
        let (text, note) = t.strip_suffix(')')?.rsplit_once(" (")?;
        let text = match text.bytes().any(|c| c.is_ascii_alphabetic()) {
            true => self.inner(text)?,
            false if !text.trim().is_empty() => text.to_string(),
            false => return None,
        };
        let note = self.inner(&format!("({note})")).or_else(|| Some(format!("({})", self.inner(note)?)))?;
        Some(format!("{text} {note}"))
    }

    /// "Hyrri's Truth, Jade Amulet" and "Arctic Armour, Grace, Precision": a
    /// list whose every part is known, but its first, which may be a name the
    /// user gave (a rare item's), kept as it is.
    fn listed(&self, t: &str) -> Option<String> {
        let parts: Vec<&str> = t.split(", ").collect();
        if parts.len() < 2 {
            return None;
        }
        let mut out = vec![self.inner(parts[0]).unwrap_or_else(|| parts[0].to_string())];
        for part in &parts[1..] {
            out.push(self.inner(part)?);
        }
        Some(out.join(", "))
    }

    /// "+0.01 Attack Rate (+0.5%)" and "-4,733.7 Average Damage": a change of
    /// a known stat, as POB lists them in its comparison tooltips.
    fn delta(&self, t: &str) -> Option<String> {
        let num = t.find(' ')?;
        let (value, rest) = (&t[..num], &t[num + 1..]);
        // a length or a time keeps its unit ("-0.5m AoE Radius", "+1.2s ...")
        let digits = value.get(1..).unwrap_or("");
        let digits = digits.strip_suffix(['m', 's']).unwrap_or(digits);
        if !value.starts_with(['+', '-'])
            || !digits.starts_with(|c: char| c.is_ascii_digit())
            || !digits.bytes().all(|c| c.is_ascii_digit() || b".,%".contains(&c))
        {
            return None;
        }
        let (stat, tail) = match rest.rfind(" (") {
            Some(i) if rest.ends_with(')') => (&rest[..i], &rest[i..]),
            _ => (rest, ""),
        };
        let stat = self
            .exact
            .get(stat)
            .cloned()
            .or_else(|| Some(self.exact.get(&format!("{stat}:"))?.trim_end_matches([':', '：']).trim_end().to_string()))?;
        Some(format!("{value} {stat}{tail}"))
    }

    /// "(Guard)" and "[3.27] Default": a known word in brackets, or after them.
    fn wrapped(&self, t: &str) -> Option<String> {
        if let Some(word) = t.strip_prefix('(').and_then(|w| w.strip_suffix(')')) {
            return Some(format!("({})", self.inner(word)?));
        }
        let (tag, rest) = t.strip_prefix('[')?.split_once("] ")?;
        Some(format!("[{tag}] {}", self.inner(rest)?))
    }

    /// "Current build:  Name" and "Version: 2.68.1": a known label and the
    /// value POB put after it, which is translated when known.
    fn labelled(&self, t: &str) -> Option<String> {
        let (label, value) = t.split_once(':')?;
        let gap = &value[..value.len() - value.trim_start().len()];
        let value = value.trim_start();
        if gap.is_empty() || value.is_empty() {
            return None;
        }
        let label = self.inner(&format!("{}:", label.trim_end()))?;
        let value = self.inner(value).unwrap_or_else(|| value.to_string());
        Some(format!("{label}{gap}{value}"))
    }

    /// "1 Mirage Archers using Tornado Shot": both sides known, joined by the
    /// dictionary's `{0} using {1}`.
    fn joined(&self, t: &str) -> Option<String> {
        let (a, b) = t.split_once(" using ")?;
        let join = self.templates.get(&format!("{HOLE} using {HOLE}"))?;
        Some(fill(&join.text, &[&self.inner(a)?, &self.inner(b)?]))
    }

    /// "Socketed Gems are Supported by Level 12 Fortify Support": the
    /// dictionary's line for that gem, which leaves out "Support", or else the
    /// gem's own name put in `... Level {0} {1} Support`.
    fn supported(&self, t: &str) -> Option<String> {
        const LINE: &str = "Socketed Gems are Supported by Level {0} {1} Support";
        let name = t.strip_suffix(" Support")?;
        let (level, gem) = name.strip_prefix("Socketed Gems are Supported by Level ")?.split_once(' ')?;
        if !(level.bytes().all(|c| c.is_ascii_digit()) || range_len(level.as_bytes()) == Some(level.len())) {
            return None;
        }
        if let Some(known) = self.lookup_template(name, false) {
            return Some(known);
        }
        let gem = self
            .exact
            .get(gem)
            .or_else(|| self.exact.get(&format!("{gem} Support")))
            .or_else(|| self.folded.get(&gem.to_lowercase()))?;
        let gem = ["（辅）", "(辅)", "（辅助）", "(辅助)", "辅助"].iter().fold(gem.trim(), |g, s| g.strip_suffix(s).unwrap_or(g)).trim();
        Some(fill(self.exact.get(LINE)?, &[level, gem]))
    }

    /// "Drops from Aul, the Crystal King" and "Current (4 variants)": text POB
    /// builds around names, by the dictionary's line for each shape here, the
    /// names translated when known.
    fn phrase(&self, t: &str) -> Option<String> {
        const PHRASES: &[&str] = &["{0} ({1} variants)", "Drops from {0} in {1}", "Drops from {0}", "Drops in {0}"];
        'shapes: for shape in PHRASES {
            let shape_lits = shape.replace("{1}", "{0}");
            let lits: Vec<&str> = shape_lits.split("{0}").collect();
            let Some(mut rest) = t.strip_prefix(lits[0]).and_then(|r| r.strip_suffix(lits[lits.len() - 1])) else {
                continue;
            };
            let mut names = Vec::new();
            for lit in &lits[1..lits.len() - 1] {
                let Some((name, after)) = rest.split_once(lit) else { continue 'shapes };
                names.push(name);
                rest = after;
            }
            names.push(rest);
            if names.iter().any(|n| n.trim().is_empty()) {
                continue;
            }
            let Some(line) = self.exact.get(*shape) else { continue };
            let names: Vec<String> = names.iter().map(|n| self.inner(n).unwrap_or_else(|| n.to_string())).collect();
            return Some(fill(line, &names.iter().map(String::as_str).collect::<Vec<_>>()));
        }
        None
    }

    /// `s` translated as one, its colour escapes left out, when it has some
    /// inside it: the translation keeps the colour `s` starts with.
    fn whole(&self, s: &str) -> Option<String> {
        let b = s.as_bytes();
        let mut plain = String::with_capacity(s.len());
        let mut lead = "";
        let mut inner = false;
        let mut i = 0;
        while i < b.len() {
            let e = escape_len(&b[i..]);
            if e > 0 {
                if plain.trim().is_empty() {
                    lead = &s[i..i + e];
                } else {
                    inner = true;
                }
                i += e;
            } else {
                let ch = s[i..].chars().next().unwrap();
                plain.push(ch);
                i += ch.len_utf8();
            }
        }
        if !inner || plain.contains('\n') {
            return None;
        }
        let t = self.lookup(&plain)?;
        Some(if t.trim_start().starts_with('^') { t } else { format!("{lead}{t}") })
    }

    /// Of `texts` (as POB draws them, colours kept), those this dictionary has no translation for, each once: what the
    /// translation check offers to translate. Only text with a word outside its colour codes ("^xFFFF77" has letters;
    /// "x 1.8" and "0 /s" have a unit's letter, no word), and none already in the language (a rare's own name a
    /// Tencent character brought, "灾病 凝视": CJK, kana or Hangul).
    pub fn missing<'a>(&self, texts: &'a [String]) -> Vec<&'a String> {
        let mut seen = std::collections::HashSet::new();
        texts
            .iter()
            .filter(|t| {
                let plain = String::from_utf8_lossy(&crate::text::strip_escapes(t.as_bytes())).into_owned();
                plain.as_bytes().windows(2).any(|w| w.iter().all(u8::is_ascii_alphabetic))
                    && !plain.chars().any(|c| c as u32 >= 0x2e80)
                    && seen.insert(plain.trim().to_string())
                    && self.translate(t).is_none()
            })
            .collect()
    }

    /// Translates `s`, a text of the Atlas passive tree: by the Atlas tree's own words, then as `translate` does.
    pub fn translate_atlas(&self, s: &str) -> Option<String> {
        self.atlas.as_ref().and_then(|a| a.translate(s)).or_else(|| self.translate(s))
    }

    /// Translates `s`, keeping its colour escapes; `None` if nothing changed.
    pub fn translate(&self, s: &str) -> Option<String> {
        // Part by part, its colours kept, when every part is known.
        let (out, changed, missed) = self.parts(s, false);
        if changed && !missed {
            return Some(out);
        }
        // A sentence coloured in parts ("Are you always on Full ^xE05030Life?") is known whole, without its
        // colours: its translation brings its own.
        if let Some(whole) = self.whole(s) {
            return Some(whole);
        }
        let (out, changed, _) = self.parts(s, true);
        changed.then_some(out)
    }

    /// `s` translated between its colour escapes and lines: the text, whether
    /// a part changed, and whether a part with letters stayed as it was
    /// (`note` notes those misses).
    fn parts(&self, s: &str, note: bool) -> (String, bool, bool) {
        let b = s.as_bytes();
        let mut out = String::with_capacity(s.len());
        let (mut changed, mut missed) = (false, false);
        let mut seg_start = 0;
        let mut i = 0;
        let mut flush = |out: &mut String, seg: &str| {
            for (n, line) in seg.split('\n').enumerate() {
                if n > 0 {
                    out.push('\n');
                }
                match if note { self.segment(line) } else { self.lookup(line) } {
                    Some(t) => {
                        changed = true;
                        out.push_str(&t);
                    }
                    None => {
                        missed |= line.bytes().any(|c| c.is_ascii_alphabetic());
                        out.push_str(line);
                    }
                }
            }
        };
        while i < b.len() {
            let e = escape_len(&b[i..]);
            if e > 0 {
                flush(&mut out, &s[seg_start..i]);
                out.push_str(&s[i..i + e]);
                i += e;
                seg_start = i;
            } else {
                i += 1;
            }
        }
        flush(&mut out, &s[seg_start..]);
        (out, changed, missed)
    }
}

/// The length of the value range `b` starts with, as POB's unique items
/// write them: "(1-2)", "(0.4-0.5)", "(-10-10)".
fn range_len(b: &[u8]) -> Option<usize> {
    fn number(b: &[u8], mut i: usize) -> Option<usize> {
        if b.get(i) == Some(&b'-') {
            i += 1;
        }
        let digits = b[i.min(b.len())..].iter().take_while(|c| c.is_ascii_digit()).count();
        if digits == 0 {
            return None;
        }
        i += digits;
        if b.get(i) == Some(&b'.') && b.get(i + 1).is_some_and(u8::is_ascii_digit) {
            i += 1 + b[i + 1..].iter().take_while(|c| c.is_ascii_digit()).count();
        }
        Some(i)
    }
    if b.first() != Some(&b'(') {
        return None;
    }
    let i = number(b, 1)?;
    if b.get(i) != Some(&b'-') {
        return None;
    }
    let i = number(b, i + 1)?;
    (b.get(i) == Some(&b')')).then_some(i + 1)
}

/// The translation with its `{N}` (or `#`, in order) replaced by `nums`.
fn fill(text: &str, nums: &[&str]) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    let mut next = 0;
    let mut chars = text.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        if c == '{' {
            let rest = &text[i + 1..];
            let digits = rest.chars().take_while(char::is_ascii_digit).count();
            if digits > 0 && rest[digits..].starts_with('}') {
                let n: usize = rest[..digits].parse().unwrap_or(0);
                out.push_str(nums.get(n).copied().unwrap_or(""));
                for _ in 0..digits + 1 {
                    chars.next();
                }
                continue;
            }
        }
        if c == '#' && !text[i + 1..].starts_with('{') {
            out.push_str(nums.get(next).copied().unwrap_or("#"));
            next += 1;
            continue;
        }
        out.push(c);
    }
    out
}

/// A per-thread cache in front of the dictionary: POB draws the same
/// strings every frame.
pub struct Cache {
    dict: Option<Arc<Dictionary>>,
    map: HashMap<Box<str>, Option<Arc<str>>>,
}

impl Cache {
    pub fn new() -> Self {
        Self { dict: None, map: HashMap::new() }
    }

    /// The text to show for `s`: its translation, or `s` itself.
    pub fn get(&mut self, s: &str) -> Option<Arc<str>> {
        let dict = current();
        if !same(&dict, &self.dict) {
            self.dict = dict;
            self.map.clear();
        }
        let dict = self.dict.as_ref()?;
        if let Some(hit) = self.map.get(s) {
            return hit.clone();
        }
        if self.map.len() > 200_000 {
            self.map.clear();
        }
        let t = dict.translate(s).map(Arc::from);
        self.map.insert(s.into(), t.clone());
        t
    }
}

fn same(a: &Option<Arc<Dictionary>>, b: &Option<Arc<Dictionary>>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => Arc::ptr_eq(a, b),
        (None, None) => true,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The real dictionary on POB's own labels.
    #[test]
    fn labels_with_colours_and_hashes() {
        let d = Dictionary::load("zh-rCN");
        assert_eq!(d.translate("# of Power Charges (if not maximum):").as_deref(), Some("【暴击球】数量 (如果不是最大值):"));
        assert_eq!(d.translate("^7# of Gale Force:").as_deref(), Some("^7【飓风之力】个数"));
        assert_eq!(d.translate("Are you always on Full ^xE05030Life?").as_deref(), Some("^xFFFFFF是否处于满^xE05030血^7状态?"));
        assert_eq!(d.translate("Current build:").as_deref(), Some("当前 BD:"));
    }

    /// The Atlas tree's words (`trs/zh-rCN/atlas`): its own first, a stat of two lines by its lines, and the
    /// rest of the dictionary for what it has not.
    #[test]
    fn atlas_words() {
        let d = Dictionary::load("zh-rCN");
        assert_eq!(d.translate_atlas("Thorough Exploration").as_deref(), Some("全面探险"));
        assert_eq!(d.translate_atlas("2% increased effect of Explicit Modifiers on your Maps").as_deref(), Some("你地图上外延词缀的效果提高 2%"));
        assert_eq!(
            d.translate_atlas("If there are fewer than 50 monsters remaining in your Maps, Final Map Bosses\nare Empowered by Wildwood Wisps").as_deref(),
            Some("若你的地图中的剩余怪物少于 50 个，\n地图最终首领被荒林鬼灵强化")
        );
        assert_eq!(d.translate_atlas("Level:").as_deref(), Some("等级:"));
    }

    /// Text POB builds around known words, as the screens show it.
    #[test]
    fn built_text() {
        let d = Dictionary::load("zh-rCN");
        assert_eq!(d.translate("Current build:  My Build").as_deref(), Some("当前 BD:  My Build"));
        assert_eq!(d.translate("^7Version: 2.68.1").as_deref(), Some("^7版本: 2.68.1"));
        assert_eq!(d.translate("[3.27] Default").as_deref(), Some("[3.27] 默认"));
        assert_eq!(d.translate("1 Mirage Archers using Tornado Shot").as_deref(), Some("1 个幻影射手使用龙卷射击"));
        assert_eq!(d.translate("Convert all trees to 3.30").as_deref(), Some("全部转换为 3.30"));
        assert_eq!(d.translate("Level:").as_deref(), Some("等级:"));
    }

    /// The Items and Calcs tabs and the tree's tooltips: item names, lists, slots and stat changes.
    #[test]
    fn items_lists_and_changes() {
        let d = Dictionary::load("zh-rCN");
        assert_eq!(d.translate("^xAF6025Hyrri's Truth, Jade Amulet").as_deref(), Some("^xAF6025西里的真相, 翠玉护身符"));
        assert_eq!(d.translate("My Rare, Imperial Bow").as_deref(), Some("My Rare, 帝国之弓"));
        assert_eq!(d.translate("Arctic Armour, Grace, Precision, Steelskin").as_deref(), Some("极地装甲, 优雅, 精准, 钢铁之肤"));
        assert_eq!(d.translate("Flask 1:").as_deref(), Some("药剂 1:"));
        assert_eq!(d.translate("Socket #1:").as_deref(), Some("插槽 #1:"));
        assert_eq!(d.translate("+0.01 Attack Rate (+0.5%)").as_deref(), Some("+0.01 攻击速率 (+0.5%)"));
        assert_eq!(d.translate("-4,733.7 Average Damage (-6.2%)").as_deref(), Some("-4,733.7 平均伤害 (-6.2%)"));
        assert_eq!(d.translate("+1% Phys. Damage Reduction").as_deref(), Some("+1% 物理伤害减免"));
        assert_eq!(d.translate("Double click an item, or copy one from the game"), None);
        // A bullet of a list of tips, known without its "- ".
        assert_eq!(d.translate("- Ctrl + Click to enable/disable socket groups.").as_deref(), Some("- Ctrl+单击以启用/禁用插槽组。"));
        assert_eq!(d.translate("- Frenzy"), Some("- 狂怒".into()));
        // A disabled socket group's label.
        assert_eq!(d.translate("Tornado Shot, Frenzy (Disabled)").as_deref(), Some("龙卷射击, 狂怒 ^9(禁用)"));
        assert_eq!(d.translate("-Frenzy"), None);
    }

    #[test]
    fn wrapped_labelled_joined() {
        let mut d = dict();
        d.insert("Guard".into(), "护卫".into());
        d.insert("{0} using {1}".into(), "{0}使用{1}".into());
        assert_eq!(d.translate(" (Guard)").as_deref(), Some(" (护卫)"));
        assert_eq!(d.translate("Life:  Guard").as_deref(), Some("生命:  护卫"));
        assert_eq!(d.translate("Life:  Someone").as_deref(), Some("生命:  Someone"));
        assert_eq!(d.translate("Life using Guard").as_deref(), Some("生命使用护卫"));
        assert_eq!(d.translate("Life using Mana"), None);
        assert_eq!(d.translate("Mana:  Guard"), None);
    }

    /// How much of POB's mod text the dictionary translates, and the shapes it
    /// misses most: `POB_DIR=<folder> cargo test --lib coverage -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn coverage() {
        let pob = std::path::PathBuf::from(std::env::var("POB_DIR").expect("POB_DIR"));
        let d = Dictionary::load(&std::env::var("POB_LANG").unwrap_or("zh-rCN".into()));
        let cache = std::fs::read_to_string(pob.join("Data/ModCache.lua")).unwrap();
        let lines: Vec<String> = cache
            .lines()
            .filter_map(|l| l.strip_prefix("c[\"")?.split_once("\"]=").map(|(k, _)| k.replace("\n", "
")))
            .filter(|k| !k.trim().is_empty())
            .collect();
        let mut missed: HashMap<String, (u32, String)> = HashMap::new();
        let mut hit = 0;
        for l in &lines {
            if d.translate(l).is_some() {
                hit += 1;
            } else {
                let shape: String = l.chars().map(|c| if c.is_ascii_digit() { '#' } else { c }).collect();
                let e = missed.entry(shape).or_insert((0, l.clone()));
                e.0 += 1;
            }
        }
        println!("mods: {} of {} translated ({:.1}%)", hit, lines.len(), hit as f64 * 100.0 / lines.len() as f64);

        // The labels of POB's controls and options.
        let mut labels: Vec<String> = Vec::new();
        for dir in ["Classes", "Modules"] {
            for e in std::fs::read_dir(pob.join(dir)).unwrap().flatten() {
                let src = std::fs::read_to_string(e.path()).unwrap_or_default();
                for part in src.split("label = \"").skip(1) {
                    if let Some((l, _)) = part.split_once('"') {
                        labels.push(l.to_string());
                    }
                }
            }
        }
        labels.sort();
        labels.dedup();
        let missed_labels: Vec<_> = labels.iter().filter(|l| l.bytes().any(|c| c.is_ascii_alphabetic()) && d.translate(l).is_none()).collect();
        println!("labels: {} of {} missed", missed_labels.len(), labels.len());
        for l in missed_labels.iter().take(80) {
            println!("   {l}");
        }
        let mut list: Vec<_> = missed.into_iter().collect();
        list.sort_by(|a, b| b.1.0.cmp(&a.1.0));
        for (shape, (n, example)) in list.iter().take(60) {
            println!("{n:5}  {shape}    e.g. {example}");
        }
    }

    fn dict() -> Dictionary {
        let mut d = Dictionary::default();
        d.insert("Life".into(), "生命".into());
        d.insert("{0}% less Effect of your Curses".into(), "你的诅咒效果总降 {0}%".into());
        d.insert("+# to maximum Mana".into(), "# 最大魔力".into());
        d.insert("Required Level: {0}".into(), "需求的等级: {0}".into());
        d
    }

    #[test]
    fn exact_and_templates() {
        let d = dict();
        assert_eq!(d.translate("Life").as_deref(), Some("生命"));
        assert_eq!(d.translate("  Life ").as_deref(), Some("  生命 "));
        assert_eq!(d.translate("12% less Effect of your Curses").as_deref(), Some("你的诅咒效果总降 12%"));
        assert_eq!(d.translate("+30 to maximum Mana").as_deref(), Some("30 最大魔力"));
        assert_eq!(d.translate("Required Level: 64").as_deref(), Some("需求的等级: 64"));
        assert_eq!(d.translate("Life:").as_deref(), Some("生命:"));
        assert_eq!(d.translate("^7Life^x33FF77 12% less Effect of your Curses").as_deref(), Some("^7生命^x33FF77 你的诅咒效果总降 12%"));
        assert_eq!(d.translate("Mana"), None);
    }

    /// The Calcs tab's breakdowns: trigger rates, ignite and the mod table.
    #[test]
    fn calcs_breakdowns() {
        let d = Dictionary::load("zh-rCN");
        let t = |s: &str| d.translate(s);
        assert_eq!(t("Tornado Shot has no base cooldown or cooldown override").as_deref(), Some("龙卷射击没有基础冷却时间或冷却时间覆盖值"));
        assert_eq!(t("0.50 ^8(base cooldown of Manaforged Arrows)").as_deref(), Some("0.50 ^8(法铸箭矢（辅）的基础冷却时间)"));
        assert_eq!(t("0.50 ^8(base cooldown of My Skill)").as_deref(), Some("0.50 ^8(My Skill的基础冷却时间)"));
        assert_eq!(t("= 0.4762 ^8(final cooldown of trigger)").as_deref(), Some("= 0.4762 ^8(触发技能的最终冷却时间)"));
        assert_eq!(t("0.495 ^8(adjusted for server tick rate)").as_deref(), Some("0.495 ^8(按服务器 tick 率调整)"));
        assert_eq!(t("^8(extra ICDR of 3% would reach next breakpoint)").as_deref(), Some("^8(再提高 3% 冷却回复速度可达下一档)"));
        assert_eq!(t("Trigger rate:").as_deref(), Some("触发速率:"));
        assert_eq!(t("Guard Absorb Rate").as_deref(), Some("护卫吸收比例"));
        assert_eq!(t("Freeze Immune").as_deref(), Some("免疫冰冻"));
        assert_eq!(t("Avoid Bleed").as_deref(), Some("避免流血"));
        assert_eq!(t("True").as_deref(), Some("是"));
        assert_eq!(
            t("^8min combined sources + (max combined sources - min combined sources) * average ignite roll").as_deref(),
            Some("^8最小合计来源 + (最大合计来源 - 最小合计来源) * 平均点燃掷骰")
        );
        assert_eq!(t("Average Ignite DPS:").as_deref(), Some("平均点燃 DPS:"));
        assert_eq!(t("98.71% of Maximum Ignite DPS").as_deref(), Some("最大点燃 DPS 的 98.71%"));
        assert_eq!(t("DPS Range:").as_deref(), Some("DPS 范围:"));
        assert_eq!(t("0 to 616 ^8(Ignite DPS Range)").as_deref(), Some("0 至 616 ^8(点燃 DPS 范围)"));
        // Numbers with POB's thousands separators.
        assert_eq!(t("^75,566 to 23,059").as_deref(), Some("^75,566 至 23,059"));
        assert_eq!(t("532 to 1,654").as_deref(), Some("532 至 1,654"));
        assert_eq!(t("1,2 to 3"), None);
        // a whole line of the dictionary (trs/*/POBT.csv)
        assert_eq!(t("has no base cooldown").as_deref(), Some("没有基础冷却时间"));
    }

    #[test]
    fn named() {
        let mut d = dict();
        d.insert("{name} has no base cooldown".into(), "{name}没有基础冷却时间".into());
        assert_eq!(d.translate("Life has no base cooldown").as_deref(), Some("生命没有基础冷却时间"));
        assert_eq!(d.translate("Foo Bar has no base cooldown").as_deref(), Some("Foo Bar没有基础冷却时间"));
        assert_eq!(d.translate(" has no base cooldown"), None);
    }

    #[test]
    fn deltas_with_units() {
        let mut d = dict();
        d.insert("AoE Radius:".into(), "范围效果半径:".into());
        assert_eq!(d.translate("-0.5m AoE Radius").as_deref(), Some("-0.5m 范围效果半径"));
        assert_eq!(d.translate("-0.5x AoE Radius"), None);
    }

    /// The Items tab's tooltips: unique mods with value ranges, supports
    /// granted by items, and the lines POB writes around an item.
    #[test]
    fn item_tooltips() {
        let d = Dictionary::load("zh-rCN");
        let t = |s: &str| d.translate(s);
        assert_eq!(t("Adds (1-2) to (3-4) Fire Damage to Spells and Attacks").as_deref(), Some("攻击和法术附加 (1-2) - (3-4) 基础火焰伤害"));
        assert_eq!(t("Adds 1 to 3 Fire Damage to Spells and Attacks").as_deref(), Some("攻击和法术附加 1 - 3 基础火焰伤害"));
        assert_eq!(t("(100-120)% increased Physical Damage").as_deref(), Some("物理伤害提高 (100-120)%"));
        assert_eq!(t("+(30-50) to maximum Life").as_deref(), Some("+(30-50) 最大生命"));
        assert_eq!(t("+(20-30)% to Fire Resistance").as_deref(), Some("火焰抗性 +(20-30)%"));
        assert_eq!(t("Reflects (71-90) Physical Damage to Melee Attackers").as_deref(), Some("反射 (71-90) 物理伤害给近战攻击者"));
        assert_eq!(t("(-10-10)% increased Attack Speed").as_deref(), Some("攻击速度提高 (-10-10)%"));
        assert_eq!(t("(0.4-0.5)% of Physical Attack Damage Leeched as Life").as_deref(), Some("物理攻击伤害的 (0.4-0.5)% 会转化为生命偷取"));
        assert_eq!(t("Socketed Gems are Supported by Level 12 Fortify Support").as_deref(), Some("插入的宝石被 12 级的护体辅助"));
        assert_eq!(t("Socketed Gems are Supported by Level (10-15) Blind Support").as_deref(), Some("此物品上的技能石受到 (10-15) 级的 盲目 辅助"));
        assert_eq!(t("Socketed Gems are Supported by Level 12 Nonsense Support"), None);
        assert_eq!(t("^xFFFF30Variant: Current (4 variants)").as_deref(), Some("^xFFFF30变种: 当前 (共 4 个变种)"));
        assert_eq!(t("^x8888FFSource: Drops from ^xAF6025Aul, the Crystal King^x8888FF").as_deref(), Some("^x8888FF来源: 由 Aul, the Crystal King 掉落"));
        assert_eq!(t("(replacing ").as_deref(), Some("(替换 "));
        assert_eq!(t("^x7F7F7FWeapon Range: ^x33FF771.1 ^x7F7F7Fmetres").as_deref(), Some("^x7F7F7F武器范围: ^x33FF771.1 ^x7F7F7F米"));
        assert_eq!(t("^x7F7F7FLimited to: ^71 Historic").as_deref(), Some("^x7F7F7F仅限: ^71 史实"));
        assert_eq!(t("My Quiver, Primal Arrow Quiver").as_deref(), Some("My Quiver, 原始箭袋"));
        // A range only in brackets of its own, and only in a known line.
        assert_eq!(t("We met (1-2) people"), None);
        assert_eq!(t("Drops from"), None);
    }

    /// Time-Lost jewel tooltip lines: PoE2 mods from `tencent-poe2`, radius size, and tree distance.
    #[test]
    fn time_lost_jewel_tooltip() {
        let d = Dictionary::load("zh-rCN");
        let t = |s: &str| d.translate(s);
        assert_eq!(
            t("Notable Passive Skills in Radius also grant 7% increased Critical Hit Chance for Attacks").as_deref(),
            Some("范围内的核心天赋还会使攻击暴击率提高 7%")
        );
        assert_eq!(
            t("Notable Passive Skills in Radius also grant 2% increased Projectile Speed").as_deref(),
            Some("范围内的核心天赋还会使投射物速度提高 2%")
        );
        assert_eq!(
            t("Notable Passive Skills in Radius also grant 10% increased Critical Damage Bonus for Attack Damage").as_deref(),
            Some("范围内的核心天赋还会使攻击伤害的暴击伤害加成 10%")
        );
        assert_eq!(
            t("Notable Passive Skills in Radius also grant 8% increased Critical Damage Bonus with Spears").as_deref(),
            Some("范围内的核心天赋还会使战矛的暴击伤害加成提高 8%")
        );
        assert_eq!(t("Upgrades Radius to Very Large").as_deref(), Some("将范围升级为极大型"));
        assert_eq!(t("Radius: Very Large").as_deref(), Some("半径: 极大型"));
        assert_eq!(t("Distance to start: 22").as_deref(), Some("距起点: 22"));
        // A PoE2 mod only in tencent-poe2/stats.csv (not the few lines in statDescriptions).
        assert_eq!(
            t("Notable Passive Skills in Radius also grant 5% increased Attack Speed with Spears").as_deref(),
            Some("范围内的核心天赋同时提供 战矛的攻击速度提高 5%")
        );
        // Jewel-granted line on a notable: POB changes word case ("chance For" vs "Chance for").
        assert_eq!(t("7% increased Critical Hit chance For Attacks").as_deref(), Some("攻击暴击率提高 7%"));
    }

    /// Skills tab: PoE2 gem/ascendancy names and the gem-group limit warning.
    #[test]
    fn skills_tab_poe2_names_and_warning() {
        let d = Dictionary::load("zh-rCN");
        let t = |s: &str| d.translate(s);
        assert_eq!(t("Virtuous Barrier").as_deref(), Some("美德壁垒"));
        assert_eq!(t("Essence of Virtue").as_deref(), Some("美德精华"));
        assert_eq!(t("Gemling Legionnaire").as_deref(), Some("古灵使徒斗士"));
        assert_eq!(t("Active Skill #1").as_deref(), Some("主动技能 #1"));
        assert_eq!(t("You have too many gem groups allocated.").as_deref(), Some("你配置了过多的宝石组。"));
        assert_eq!(
            t("Max allowed is 11. You have 16 non-item/non-granted gem groups allocated.").as_deref(),
            Some("最多允许 11 个。你当前有 16 个非物品/非授予的宝石组。")
        );
    }

    /// What PoeCharm's files have not, by the game's own words (`tencent/game.csv`), and the names POB writes.
    #[test]
    fn game_words_and_names() {
        let d = Dictionary::load("zh-rCN");
        let t = |s: &str| d.translate(s);
        assert_eq!(t("Blind you inflict is permanent").as_deref(), Some("你施加的致盲为永久效果"));
        // a name in the game's line, translated
        assert_eq!(t("Allocates Longshot").as_deref(), Some("配置 远射"));
        // a mod of two lines, drawn a line at a time
        assert!(t("Gain a random Shrine Buff for 15 seconds when you Blind a").is_some());
        assert!(t("non-Blinded Rare or Unique Enemy").is_some());
        // a support gem as POB names it
        assert_eq!(t("Invert the Rules").as_deref(), Some("逆转规则（辅）"));
        // a rare's name, its words in their places ("Hollow" first is not " Hollow" second), the second with the space
        // the game gives it or none, as Tencent's characters' rares are named ("灾病 凝视", "鲜明抚慰")
        assert_eq!(t("Apocalypse Glisten").as_deref(), Some("天启色泽"));
        assert_eq!(t("Hollow Sphere").as_deref(), Some("魔域 天体"));
        assert_eq!(t("Glisten Apocalypse"), None);
        assert_eq!(t("Foulborn The Gull").as_deref(), Some("秽生鸥喙"));
    }

    /// A magic item's name, its affixes' names around a known base as the game's format puts them (`item_names.csv`,
    /// `scripts/magic-names.mjs`): Tencent's "{1} {2} {0}", the official Traditional Chinese client's "{1}{2}{0}".
    #[test]
    fn magic_names() {
        let cn = Dictionary::load("zh-rCN");
        assert_eq!(cn.translate("Alchemist's Diamond Flask of Incision").as_deref(), Some("炼金的 手术之 宝钻药剂"));
        assert_eq!(cn.translate("Alchemist's Diamond Flask").as_deref(), Some("炼金的 宝钻药剂"));
        assert_eq!(cn.translate("Diamond Flask of Incision").as_deref(), Some("手术之 宝钻药剂"));
        assert_eq!(cn.translate("^x8888FFAbecedarian's Quicksilver Flask of the Cheetah").as_deref(), Some("^x8888FF启蒙师的 猎豹之 水银药剂"));
        // a word that is no affix's, or a base that is none
        assert_eq!(cn.translate("Alchemist's Nothing Flask of Incision"), None);
        // Path of Exile 2's: its affixes from Tencent's client, its bases and socketables from tencent-poe2/game.csv
        assert_eq!(cn.translate("Concentrated Ultimate Life Flask of the Sylvan").as_deref(), Some("浓缩的 林荫之 终极生命药剂"));
        assert_eq!(cn.translate("Perfect Iron Rune").as_deref(), Some("完美钢铁符文"));
        assert_eq!(cn.translate("Soul Core of Tacati").as_deref(), Some("塔卡提的灵核"));
        let tw = Dictionary::load("zh-rTW");
        assert_eq!(tw.translate("Alchemist's Diamond Flask of Incision").as_deref(), Some("鍊金的手術之寶鑽藥劑"));
        // a league's new base, by the official client's name
        assert_eq!(tw.translate("Nightmarish Core of the Unbreakable").as_deref(), Some("夢魘．不滅之核"));
    }

    /// The translation check's misses: not a name already in Chinese, whatever colour it is drawn in, nor a known text,
    /// nor a number with a unit ("x 1.8"); a number and a known note are known.
    #[test]
    fn missing_lines() {
        let d = Dictionary::load("zh-rCN");
        let texts: Vec<String> = [
            "^xFFFF77灾病 凝视",
            "鲜明抚慰",
            "^7Arcane Conservation",
            "^xAF6025Some Untranslatable Phrase Here",
            "Some Untranslatable Phrase Here",
            "^7123",
            "x 1.8",
            "0 /s",
            "10,383 (Guard)",
        ]
        .map(String::from)
        .into();
        assert_eq!(d.missing(&texts), [&texts[3]]);
        assert_eq!(d.translate("10,383 (Guard)").as_deref(), Some("10,383 (护卫)"));
    }

    /// Every passive's name of POB's newest tree (`POB_DIR`'s TreeData; skipped without it) is translated.
    #[test]
    fn tree_name_coverage() {
        let Some(pob) = std::env::var_os("POB_DIR").map(std::path::PathBuf::from) else { return };
        let Some(newest) = std::fs::read_dir(pob.join("TreeData"))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().into_owned();
                let (major, minor) = name.split_once('_')?;
                Some(((major.parse::<u32>().ok()?, minor.parse::<u32>().ok()?), e.path()))
            })
            .max()
        else {
            return;
        };
        let lua = std::fs::read_to_string(newest.1.join("tree.lua")).expect("tree.lua");
        let names: std::collections::BTreeSet<&str> =
            lua.split("[\"name\"]").skip(1).filter_map(|p| p.trim_start_matches([' ', '=']).strip_prefix('"')?.split_once('"')).map(|(n, _)| n.trim()).filter(|n| !n.is_empty()).collect();
        for language in ["zh-rCN", "zh-rTW"] {
            let d = Dictionary::load(language);
            let missed: Vec<_> = names.iter().filter(|n| d.translate(n).is_none()).collect();
            println!("{language}: {} of {} passive names of {} translated", names.len() - missed.len(), names.len(), newest.1.display());
            assert!(missed.is_empty(), "{language}: {missed:?}");
        }
    }

    /// The passive tree's new passives, by the realm's own passive tree page (`tree_official.csv`,
    /// `scripts/tree-names.mjs`).
    #[test]
    fn tree_official_names() {
        let cn = Dictionary::load("zh-rCN");
        assert_eq!(cn.translate("Arcane Conservation").as_deref(), Some("奥术节约"));
        assert_eq!(cn.translate("Abyssal Bloodline").as_deref(), Some("深渊血脉"));
        let tw = Dictionary::load("zh-rTW");
        assert_eq!(tw.translate("Arcane Conservation").as_deref(), Some("奧法封存"));
    }

    /// Path of Exile 2's new passives (1.0's tree), by the game clients' own words through poe2db (`tree_poe2.csv`,
    /// `scripts/tree-names-poe2.mjs`): Traditional Chinese and Korean; Simplified Chinese once Tencent's client has it.
    #[test]
    fn tree_poe2_names() {
        let tw = Dictionary::load("zh-rTW");
        assert_eq!(tw.translate("Arcane Archery").as_deref(), Some("秘能箭術"));
        let ko = Dictionary::load("ko-KR");
        assert!(ko.translate("Arcane Archery").is_some_and(|k| !k.is_ascii()));
        // Simplified Chinese: the Traditional made Simplified until Tencent's client has 1.0
        let cn = Dictionary::load("zh-rCN");
        assert_eq!(cn.translate("Arcane Archery").as_deref(), Some("秘能箭术"));
    }

    /// The timeless jewels' passives, by the game's own names (`tree_legion.csv`, `scripts/legion-names.mjs`).
    #[test]
    fn timeless_passive_names() {
        let cn = Dictionary::load("zh-rCN");
        assert_eq!(cn.translate("Gemling Inquisition").as_deref(), Some("璀璨审判"));
        assert_eq!(cn.translate("With Eyes Open").as_deref(), Some("天眼开"));
        // Tencent's client's word, not the official client's ("天道数学")
        assert_eq!(cn.translate("Celestial Mathematics").as_deref(), Some("星体算术"));
        let tw = Dictionary::load("zh-rTW");
        assert_eq!(tw.translate("Gemling Inquisition").as_deref(), Some("古靈審判所"));
        assert_eq!(tw.translate("With Eyes Open").as_deref(), Some("睜大雙眼"));
    }

    /// Every timeless passive's name in POB's `LegionPassives.lua` (`POB_DIR`, whose CI copy has no timeless jewel
    /// data: skipped without it) is translated; the names of what a jewel adds to a notable ("Add Strength") are not
    /// the game's, which names them nowhere, so they are only counted.
    #[test]
    fn timeless_passive_coverage() {
        let Some(pob) = std::env::var_os("POB_DIR").map(std::path::PathBuf::from) else { return };
        let Ok(lua) = std::fs::read_to_string(pob.join("Data/TimelessJewelData/LegionPassives.lua")) else { return };
        let nodes = lua.find("\t[\"nodes\"]").expect("nodes");
        let names = |s: &str| -> std::collections::BTreeSet<String> {
            s.split("[\"dn\"] = \"").skip(1).filter_map(|p| p.split_once('"')).map(|(n, _)| n.to_string()).collect()
        };
        let (passives, all) = (names(&lua[nodes..]), names(&lua));
        for language in ["zh-rCN", "zh-rTW"] {
            let d = Dictionary::load(language);
            let missed: Vec<_> = passives.iter().filter(|n| d.translate(n).is_none()).collect();
            let named = all.iter().filter(|n| d.translate(n).is_some()).count();
            println!("{language}: {} of {} timeless names translated, {} of {} passives", named, all.len(), passives.len() - missed.len(), passives.len());
            assert!(missed.is_empty(), "{language}: {missed:?}");
        }
    }

    /// A dictionary whose files changed since it was read is read again in its place, and says so.
    #[test]
    fn watch_reads_again() {
        static SLOT: RwLock<Option<Arc<Dictionary>>> = RwLock::new(None);
        // as if its files were edited after it was read
        let old = Arc::new(Dictionary { language: "zh-rCN".into(), stamp: 0, ..Default::default() });
        *SLOT.write().unwrap() = Some(old.clone());
        let (tx, rx) = std::sync::mpsc::channel();
        watch(&SLOT, move || tx.send(()).unwrap());
        rx.recv_timeout(std::time::Duration::from_secs(30)).expect("read again");
        let now = SLOT.read().unwrap().clone().unwrap();
        assert!(!Arc::ptr_eq(&now, &old));
        assert_eq!(now.stamp, crate::trs::stamp("zh-rCN"));
        assert_eq!(now.translate("Leather Belt").as_deref(), Some("皮革腰带"));
    }
}
