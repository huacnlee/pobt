//! The game's tables (`*.datc64`): a row count, the rows (all the same size), then their variable data, which starts
//! with eight 0xBB bytes. A string column holds a u64 offset into that data; the string is UTF-16LE and ends with four
//! zero bytes.
//!
//! A name is changed without moving anything: the new name is added at the end of the data and the row's offset
//! pointed at it. The old string stays where it was, unused.

use std::collections::HashMap;
use std::io;

const MARKER: [u8; 8] = [0xBB; 8];

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("dat: {what}"))
}

pub struct Table {
    pub bytes: Vec<u8>,
    pub rows: usize,
    pub row_size: usize,
    /// Where the variable data starts (its eight 0xBB bytes).
    data: usize,
    added: HashMap<String, u64>,
}

impl Table {
    pub fn parse(bytes: Vec<u8>) -> io::Result<Table> {
        let rows = u32::from_le_bytes(bytes.get(0..4).ok_or_else(|| bad("empty"))?.try_into().unwrap()) as usize;
        // The data starts at the first marker the rows can end at (a row may hold 0xBB bytes too).
        let mut from = 4;
        let data = loop {
            let at = bytes[from..].windows(8).position(|w| w == MARKER).map(|p| p + from).ok_or_else(|| bad("no data marker"))?;
            if rows == 0 || (at - 4) % rows == 0 {
                break at;
            }
            from = at + 1;
        };
        let row_size = if rows == 0 { 0 } else { (data - 4) / rows };
        Ok(Table { bytes, rows, row_size, data, added: HashMap::new() })
    }

    fn u64_at(&self, at: usize) -> Option<u64> {
        self.bytes.get(at..at + 8).map(|s| u64::from_le_bytes(s.try_into().unwrap()))
    }

    pub fn u32(&self, row: usize, col: usize) -> Option<u32> {
        let at = 4 + row * self.row_size + col;
        self.bytes.get(at..at + 4).map(|s| u32::from_le_bytes(s.try_into().unwrap()))
    }

    /// The row of another table that `row` refers to at byte `col` (a key's first eight bytes); None for no row (the
    /// game writes 0xFEFE… there).
    pub fn key(&self, row: usize, col: usize) -> Option<usize> {
        if row >= self.rows || col + 8 > self.row_size {
            return None;
        }
        self.u64_at(4 + row * self.row_size + col).filter(|v| *v != 0xFEFE_FEFE_FEFE_FEFE).map(|v| v as usize)
    }

    /// An array of `row` at byte `col` (its count, then where its items start in the variable data), each item
    /// `size` bytes, read by `item` from its bytes.
    fn array<T>(&self, row: usize, col: usize, size: usize, item: impl Fn(&[u8]) -> T) -> Vec<T> {
        if row >= self.rows || col + 16 > self.row_size {
            return Vec::new();
        }
        let at = 4 + row * self.row_size + col;
        let (Some(n), Some(off)) = (self.u64_at(at), self.u64_at(at + 8)) else { return Vec::new() };
        let start = self.data.saturating_add(off as usize);
        match self.bytes.get(start..start.saturating_add((n as usize).saturating_mul(size))) {
            Some(b) if n < 1 << 20 => b.chunks_exact(size).map(item).collect(),
            _ => Vec::new(),
        }
    }

    /// The rows of another table an array of keys of `row` at byte `col` refers to.
    pub fn keys(&self, row: usize, col: usize) -> Vec<usize> {
        self.array(row, col, 16, |b| u64::from_le_bytes(b[..8].try_into().unwrap()) as usize)
    }

    /// An array of numbers of `row` at byte `col`.
    pub fn ints(&self, row: usize, col: usize) -> Vec<i32> {
        self.array(row, col, 4, |b| i32::from_le_bytes(b.try_into().unwrap()))
    }

    /// The string of `row` at byte `col` of the row, when that column holds one.
    pub fn string(&self, row: usize, col: usize) -> Option<String> {
        if row >= self.rows || col + 8 > self.row_size {
            return None;
        }
        let off = self.u64_at(4 + row * self.row_size + col)? as usize;
        let start = self.data.checked_add(off)?;
        if off < 8 || off % 2 != 0 || start >= self.bytes.len() {
            return None;
        }
        let mut units = Vec::new();
        for c in self.bytes[start..].chunks_exact(2) {
            let u = u16::from_le_bytes([c[0], c[1]]);
            if u == 0 {
                return String::from_utf16(&units).ok();
            }
            units.push(u);
        }
        None
    }

    /// Points `row`'s string at byte `col` at `text`, added at the end of the data (once for the same text).
    pub fn set_string(&mut self, row: usize, col: usize, text: &str) {
        let off = match self.added.get(text) {
            Some(off) => *off,
            None => {
                if self.bytes.len() % 2 != 0 {
                    self.bytes.push(0);
                }
                let off = (self.bytes.len() - self.data) as u64;
                for u in text.encode_utf16() {
                    self.bytes.extend_from_slice(&u.to_le_bytes());
                }
                self.bytes.extend_from_slice(&[0; 4]);
                self.added.insert(text.to_string(), off);
                off
            }
        };
        let at = 4 + row * self.row_size + col;
        self.bytes[at..at + 8].copy_from_slice(&off.to_le_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(names: &[&str]) -> Vec<u8> {
        let mut rows = Vec::new();
        let mut data = MARKER.to_vec();
        for n in names {
            rows.extend_from_slice(&7u32.to_le_bytes());
            rows.extend_from_slice(&(data.len() as u64).to_le_bytes());
            for u in n.encode_utf16() {
                data.extend_from_slice(&u.to_le_bytes());
            }
            data.extend_from_slice(&[0; 4]);
        }
        let mut out = (names.len() as u32).to_le_bytes().to_vec();
        out.extend(rows);
        out.extend(data);
        out
    }

    #[test]
    fn reads_and_points_strings() {
        let mut t = Table::parse(table(&["Divine Orb", "混沌石"])).unwrap();
        assert_eq!((t.rows, t.row_size), (2, 12));
        assert_eq!(t.string(1, 4).as_deref(), Some("混沌石"));
        assert_eq!(t.u32(0, 0), Some(7));
        t.set_string(1, 4, "混沌石 1c");
        t.set_string(0, 4, "混沌石 1c");
        let again = Table::parse(t.bytes.clone()).unwrap();
        assert_eq!(again.string(0, 4).as_deref(), Some("混沌石 1c"));
        assert_eq!(again.string(1, 4).as_deref(), Some("混沌石 1c"));
        assert_eq!(again.string(0, 0), None);
    }
}
