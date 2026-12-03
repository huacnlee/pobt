//! Item names with and without a price: the label POBT adds (`混沌石 ‹1.5E›`), the labels other price patches add
//! (poe2_price's `混沌石=1.5E`, `[1.5E|贪婪之触]`, `名字[<<1.5E>>]`, `名字<<[1.5E]>>`, `名字\n[1.5E]`), and the keys
//! a price's name is matched to a row's by.

/// `name` with the price label POBT adds.
pub fn labeled(name: &str, label: &str) -> String {
    format!("{name} ‹{label}›")
}

/// Whether `s` is a price as the patches write one: `<1` or a number, then a unit (`1.5E`, `<1C`, `12d`).
fn is_price(s: &str) -> bool {
    let Some(unit) = s.chars().last() else { return false };
    if !matches!(unit.to_ascii_uppercase(), 'C' | 'D' | 'E') {
        return false;
    }
    let n = &s[..s.len() - 1];
    if n == "<1" {
        return true;
    }
    let mut parts = n.splitn(2, '.');
    let int = parts.next().unwrap_or("");
    let frac = parts.next();
    !int.is_empty() && int.bytes().all(|b| b.is_ascii_digit()) && frac.is_none_or(|f| !f.is_empty() && f.bytes().all(|b| b.is_ascii_digit()))
}

/// `name` without any price label a patch added (POBT's or another's), as the game shipped it.
pub fn strip(name: &str) -> String {
    let mut s = name.to_string();
    loop {
        let before = s.clone();
        if let (Some(open), true) = (s.rfind('‹'), s.ends_with('›')) {
            s.truncate(open);
            s.truncate(s.trim_end().len());
        }
        if let Some(eq) = s.rfind('=') {
            if is_price(&s[eq + 1..]) {
                s.truncate(eq);
            }
        }
        if s.starts_with('[') && s.ends_with(']') {
            if let Some(bar) = s.find('|') {
                if is_price(&s[1..bar]) || &s[1..bar] == "?" {
                    s = s[bar + 1..s.len() - 1].to_string();
                }
            }
        }
        for (open, close) in [("[<<", ">>]"), ("<<[", "]>>"), ("\n[", "]"), (" [", "]")] {
            if s.ends_with(close) {
                if let Some(at) = s.rfind(open) {
                    if is_price(&s[at + open.len()..s.len() - close.len()]) {
                        s.truncate(at);
                    }
                }
            }
        }
        if s == before {
            return s;
        }
    }
}

/// The key an English name is matched by: lowercase letters and digits only (`Hinekora's Lock`, `Hinekoras Lock`).
pub fn english_key(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect()
}

/// The key a name in the game's language is matched by: no label, no spaces, full-width brackets as ASCII ones.
pub fn local_key(name: &str) -> String {
    strip(name)
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|c| match c {
            '（' => '(',
            '）' => ')',
            '：' => ':',
            '，' => ',',
            '·' | '・' => '·',
            c => c,
        })
        .flat_map(|c| c.to_lowercase())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_every_patchs_label() {
        for (patched, name) in [
            ("磨刀石 ‹3.8E›", "磨刀石"),
            ("混沌石=1.5E", "混沌石"),
            ("混沌石=<1C", "混沌石"),
            ("[12D|贪婪之触]", "贪婪之触"),
            ("Headhunter[<<3.2D>>]", "Headhunter"),
            ("Headhunter<<[3.2D]>>", "Headhunter"),
            ("Headhunter\n[3.2D]", "Headhunter"),
            ("混沌石 ‹1C› ‹2C›", "混沌石"),
            ("Orb of Alchemy", "Orb of Alchemy"),
            ("1=2", "1=2"),
            ("[Sic|est]", "[Sic|est]"),
        ] {
            assert_eq!(strip(patched), name, "{patched}");
        }
        assert_eq!(strip(&labeled("神圣石", "447c")), "神圣石");
    }

    #[test]
    fn keys() {
        assert_eq!(english_key("Hinekora's Lock"), english_key("Hinekoras Lock"));
        assert_eq!(local_key("精炼乌尔尼多催化剂（测试） ‹1E›"), local_key("精炼乌尔尼多催化剂(测试)"));
    }
}
