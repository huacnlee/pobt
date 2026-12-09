//! The game's stat descriptions (`Metadata/StatDescriptions/*.csd` in Path of Exile, `Data/StatDescriptions/*.csd` in
//! Path of Exile 2; `.txt` in older clients): the texts of mods, UTF-16LE text with a byte order mark.
//!
//! ```text
//! description
//! 	1 base_maximum_life                      the stats it describes, after their count
//! 	2                                        the English variants, then each language's
//! 		1|# "{0:+d} to maximum Life"           a condition on each stat's value, the text, its handlers
//! 		#|-1 "{0} to maximum Life" negate 1
//! 	lang "Simplified Chinese"
//! 	1
//! 		# "{0:+d} 生命上限"
//! ```
//!
//! A condition is `#` (any value), `N`, `N|M`, `#|M`, `N|#` (a range) or `!N` (any but N); the game shows the first
//! variant whose conditions the values meet. A text's `{0}` is a value, and `{{`, `}}` are braces: the game's markup
//! (`<rgb(250,204,21)>{{★ }}`, `<enchanted>{{…}}`) is written with them. The rest of a file (`include`,
//! `no_description`, `handed_description` blocks) is kept as it is.

use std::io;

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("stat descriptions: {what}"))
}

/// A file's text, and whether it started with a byte order mark.
pub fn decode(bytes: &[u8]) -> io::Result<(String, bool)> {
    if bytes.len() % 2 != 0 {
        return Err(bad("odd length"));
    }
    let units: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    let bom = units.first() == Some(&0xFEFF);
    let text = String::from_utf16(&units[bom as usize..]).map_err(|_| bad("not UTF-16"))?;
    Ok((text, bom))
}

/// A file of `text`, with a byte order mark when `bom`.
pub fn encode(text: &str, bom: bool) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() * 2 + 2);
    if bom {
        out.extend_from_slice(&0xFEFFu16.to_le_bytes());
    }
    for u in text.encode_utf16() {
        out.extend_from_slice(&u.to_le_bytes());
    }
    out
}

/// A condition of a variant on a stat's value.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Cond {
    /// From, to (None: no bound).
    Range(Option<i64>, Option<i64>),
    Not(i64),
}

impl Cond {
    pub fn parse(s: &str) -> Option<Cond> {
        let num = |t: &str| if t == "#" { Some(None) } else { t.parse::<i64>().ok().map(Some) };
        if let Some(n) = s.strip_prefix('!') {
            return n.parse().ok().map(Cond::Not);
        }
        match s.split_once('|') {
            Some((a, b)) => Some(Cond::Range(num(a)?, num(b)?)),
            None => {
                let n = num(s)?;
                Some(Cond::Range(n, n))
            }
        }
    }

    /// The condition as a file writes it.
    pub fn text(&self) -> String {
        let bound = |b: Option<i64>| b.map(|n| n.to_string()).unwrap_or_else(|| "#".into());
        match self {
            Cond::Not(n) => format!("!{n}"),
            Cond::Range(a, b) if a == b => bound(*a),
            Cond::Range(a, b) => format!("{}|{}", bound(*a), bound(*b)),
        }
    }

    /// The values `from..=to` that also meet this condition, as a range; None when there are none, or this is a `!N`.
    pub fn within(&self, from: i64, to: i64) -> Option<(i64, i64)> {
        let Cond::Range(a, b) = self else { return None };
        let lo = a.map_or(from, |a| a.max(from));
        let hi = b.map_or(to, |b| b.min(to));
        (lo <= hi).then_some((lo, hi))
    }
}

/// A variant: a line of conditions, its text and its handlers.
#[derive(Debug, Clone)]
pub struct Variant {
    /// Its line in the file (from 0).
    pub line: usize,
    pub conds: Vec<Cond>,
    pub text: String,
}

/// A language's variants of a description: English's first (`lang` "English"), then each `lang "…"`.
#[derive(Debug, Clone)]
pub struct Section {
    pub lang: String,
    /// The line holding the count of its variants.
    pub count_line: usize,
    pub variants: Vec<Variant>,
}

/// A `description` block: the stats it describes, and its variants in each language.
#[derive(Debug, Clone)]
pub struct Block {
    pub stats: Vec<String>,
    pub sections: Vec<Section>,
}

impl Block {
    /// The key a block is configured by: its stats, by a space.
    pub fn key(&self) -> String {
        self.stats.join(" ")
    }

    pub fn section(&self, lang: &str) -> Option<&Section> {
        self.sections.iter().find(|s| s.lang == lang)
    }
}

/// A variant's line split: what is before its text (indentation and conditions), its text, what comes after.
fn split_variant(line: &str) -> Option<(&str, &str, &str)> {
    let open = line.find('"')?;
    let close = open + 1 + line[open + 1..].find('"')?;
    Some((&line[..open], &line[open + 1..close], &line[close + 1..]))
}

/// The `description` blocks of a file's text (its other lines are skipped).
pub fn parse(text: &str) -> Vec<Block> {
    let lines: Vec<&str> = text.split('\n').map(|l| l.trim_end_matches('\r')).collect();
    let mut blocks = Vec::new();
    let mut i = 0;
    while i < lines.len() {
        let head = lines[i].trim_start_matches('\u{feff}');
        if head.split_whitespace().next() != Some("description") || head.starts_with(char::is_whitespace) {
            i += 1;
            continue;
        }
        i += 1;
        let Some(stats) = lines.get(i).and_then(|l| {
            let mut words = l.split_whitespace();
            let n: usize = words.next()?.parse().ok()?;
            let stats: Vec<String> = words.map(String::from).collect();
            (stats.len() == n && n > 0).then_some(stats)
        }) else {
            continue;
        };
        i += 1;
        let mut block = Block { stats, sections: Vec::new() };
        let mut lang = "English".to_string();
        loop {
            let Some(count) = lines.get(i).and_then(|l| l.trim().parse::<usize>().ok()) else { break };
            let count_line = i;
            i += 1;
            let mut variants = Vec::with_capacity(count);
            while variants.len() < count && i < lines.len() {
                if let Some((before, text, _)) = split_variant(lines[i]) {
                    let conds: Option<Vec<Cond>> = before.split_whitespace().map(Cond::parse).collect();
                    if let Some(conds) = conds {
                        variants.push(Variant { line: i, conds, text: text.to_string() });
                    }
                }
                i += 1;
            }
            block.sections.push(Section { lang: std::mem::take(&mut lang), count_line, variants });
            match lines.get(i).map(|l| l.trim()).and_then(|l| l.strip_prefix("lang ")) {
                Some(name) => {
                    lang = name.trim().trim_matches('"').to_string();
                    i += 1;
                }
                None => break,
            }
        }
        blocks.push(block);
    }
    blocks
}

/// A change to a variant: the variants written in its place, each its conditions and its text (an empty list keeps
/// it as it is).
pub type Replace = Vec<(Vec<Cond>, String)>;

/// `text` with variants replaced: `edits` by the variant's line; each section's count follows.
pub fn rewrite(text: &str, blocks: &[Block], edits: &std::collections::HashMap<usize, Replace>) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut counts = std::collections::HashMap::new();
    for b in blocks {
        for s in &b.sections {
            let added: usize = s.variants.iter().filter_map(|v| edits.get(&v.line)).filter(|r| !r.is_empty()).map(|r| r.len() - 1).sum();
            if added > 0 {
                counts.insert(s.count_line, s.variants.len() + added);
            }
        }
    }
    let mut out = String::with_capacity(text.len() + text.len() / 8);
    for (i, line) in lines.iter().enumerate() {
        if i > 0 {
            out.push('\n');
        }
        let cr = if line.ends_with('\r') { "\r" } else { "" };
        let bare = line.trim_end_matches('\r');
        if let Some(n) = counts.get(&i) {
            let indent = &bare[..bare.len() - bare.trim_start().len()];
            out.push_str(&format!("{indent}{n}{cr}"));
            continue;
        }
        match (edits.get(&i).filter(|r| !r.is_empty()), split_variant(bare)) {
            (Some(replace), Some((before, _, after))) => {
                let indent = &before[..before.len() - before.trim_start().len()];
                for (k, (conds, text)) in replace.iter().enumerate() {
                    if k > 0 {
                        out.push('\n');
                    }
                    let conds: Vec<String> = conds.iter().map(Cond::text).collect();
                    out.push_str(&format!("{indent}{} \"{text}\"{after}{cr}", conds.join(" ")));
                }
            }
            _ => out.push_str(line),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    pub const SAMPLE: &str = "\u{feff}no_description dummy_stat\r\ninclude \"Metadata/StatDescriptions/stat_descriptions.csd\"\r\n\r\ndescription\r\n\t1 base_maximum_life\r\n\t2\r\n\t\t1|# \"{0:+d} to maximum Life\"\r\n\t\t#|-1 \"{0} to maximum Life\" negate 1\r\n\tlang \"Simplified Chinese\"\r\n\t1\r\n\t\t# \"{0:+d} 生命上限\"\r\n\r\ndescription\r\n\t2 local_minimum_added_fire_damage local_maximum_added_fire_damage\r\n\t1\r\n\t\t# # \"Adds {0} to {1} Fire Damage\"\r\n\r\nhanded_description\r\n\t1 main_hand_x\r\n";

    #[test]
    fn reads_blocks_and_languages() {
        let blocks = parse(SAMPLE);
        assert_eq!(blocks.len(), 2);
        let life = &blocks[0];
        assert_eq!(life.key(), "base_maximum_life");
        assert_eq!(life.sections.iter().map(|s| s.lang.as_str()).collect::<Vec<_>>(), ["English", "Simplified Chinese"]);
        assert_eq!(life.sections[0].variants[1].conds, vec![Cond::Range(None, Some(-1))]);
        assert_eq!(life.section("Simplified Chinese").unwrap().variants[0].text, "{0:+d} 生命上限");
        assert_eq!(blocks[1].sections[0].variants[0].conds.len(), 2);
    }

    #[test]
    fn conditions_round_trip_and_narrow() {
        for s in ["#", "5", "1|#", "#|-1", "10|19", "!0"] {
            assert_eq!(Cond::parse(s).unwrap().text(), s);
        }
        assert_eq!(Cond::parse("1|#").unwrap().within(10, 19), Some((10, 19)));
        assert_eq!(Cond::parse("15|#").unwrap().within(10, 19), Some((15, 19)));
        assert_eq!(Cond::parse("#|-1").unwrap().within(10, 19), None);
        assert_eq!(Cond::parse("!0").unwrap().within(10, 19), None);
    }

    #[test]
    fn utf16_round_trips() {
        let bytes = encode(SAMPLE.trim_start_matches('\u{feff}'), true);
        assert_eq!(&bytes[..2], &[0xFF, 0xFE]);
        let (text, bom) = decode(&bytes).unwrap();
        assert!(bom);
        assert_eq!(encode(&text, bom), bytes);
        // Unchanged, a file is written back byte for byte.
        let blocks = parse(&text);
        assert_eq!(encode(&rewrite(&text, &blocks, &HashMap::new()), bom), bytes);
    }

    #[test]
    fn rewrites_variants_and_their_counts() {
        let blocks = parse(SAMPLE);
        let v = &blocks[0].sections[0].variants[0];
        let mut edits = HashMap::new();
        edits.insert(v.line, vec![(vec![Cond::Range(Some(10), Some(19))], "T1 {0:+d}".to_string()), (v.conds.clone(), "x {0:+d}".to_string())]);
        let out = rewrite(SAMPLE, &blocks, &edits);
        assert!(out.contains("\t3\r\n\t\t10|19 \"T1 {0:+d}\"\r\n\t\t1|# \"x {0:+d}\"\r\n\t\t#|-1 \"{0} to maximum Life\" negate 1\r\n"));
        let again = parse(&out);
        assert_eq!(again[0].sections[0].variants.len(), 3);
        assert_eq!(again[0].sections[1].variants[0].text, "{0:+d} 生命上限");
        assert_eq!(again[1].key(), "local_minimum_added_fire_damage local_maximum_added_fire_damage");
    }
}
