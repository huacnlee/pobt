//! POB's colour escapes in a text (`^7`, `^xRRGGBB`): their length, and the text without them. On its own for what
//! needs no fonts (`translate`, the web's `web/words`).

/// Length of the colour escape at the start of `s` (`^7`, `^xRRGGBB`), or 0.
pub fn escape_len(s: &[u8]) -> usize {
    if s.len() < 2 || s[0] != b'^' {
        return 0;
    }
    if s[1].is_ascii_digit() {
        return 2;
    }
    if (s[1] == b'x' || s[1] == b'X') && s.len() >= 8 && s[2..8].iter().all(u8::is_ascii_hexdigit) {
        return 8;
    }
    0
}

/// `s` without its colour escapes.
pub fn strip_escapes(s: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(s.len());
    let mut i = 0;
    while i < s.len() {
        let n = escape_len(&s[i..]);
        if n > 0 {
            i += n;
        } else {
            out.push(s[i]);
            i += 1;
        }
    }
    out
}
