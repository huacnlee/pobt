//! `Content.ggpk`, the standalone client's one file holding the game's: a tree of records.
//!
//! ```text
//! record: u32 length (all of it), 4-byte tag, then
//! GGPK  u32 version (3), u64 root folder, u64 first free record
//! PDIR  u32 name length (characters, with the 0), u32 entries, 32-byte SHA-256, name (UTF-16LE),
//!       entries: u32 name hash, u64 offset
//! FILE  u32 name length, 32-byte SHA-256, name (UTF-16LE), the file's bytes
//! FREE  u64 next free record (0: the last)
//! ```
//!
//! A file is replaced as Path of Exile's own patcher and LibGGPK3 do: the new record is written where a free record
//! has room (else at the end), then its folder's entry is pointed at it (one 8-byte write), then the old record is
//! freed. Until that one write the file is the old one; after it, the new one: a failure in between loses nothing.
//! A file a folder does not have yet is added by writing that folder again with one more entry, the same way.

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

use sha2::{Digest, Sha256};

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("ggpk: {what}"))
}

/// A folder record as read.
#[derive(Debug, Clone)]
struct Dir {
    offset: u64,
    name: String,
    hash: [u8; 32],
    /// Name hash and record offset of each child.
    entries: Vec<(u32, u64)>,
}

impl Dir {
    fn header_len(&self) -> u64 {
        8 + 4 + 4 + 32 + (self.name.encode_utf16().count() as u64 + 1) * 2
    }

    fn to_bytes(&self) -> Vec<u8> {
        let len = self.header_len() + 12 * self.entries.len() as u64;
        let mut out = Vec::with_capacity(len as usize);
        out.extend_from_slice(&(len as u32).to_le_bytes());
        out.extend_from_slice(b"PDIR");
        out.extend_from_slice(&(self.name.encode_utf16().count() as u32 + 1).to_le_bytes());
        out.extend_from_slice(&(self.entries.len() as u32).to_le_bytes());
        out.extend_from_slice(&self.hash);
        out.extend_from_slice(&utf16z(&self.name));
        for (h, off) in &self.entries {
            out.extend_from_slice(&h.to_le_bytes());
            out.extend_from_slice(&off.to_le_bytes());
        }
        out
    }
}

fn utf16z(s: &str) -> Vec<u8> {
    s.encode_utf16().chain([0]).flat_map(|c| c.to_le_bytes()).collect()
}

/// The hash a folder finds a child by: MurmurHash2 (seed 0) of its lowercase name in UTF-16LE.
pub fn name_hash(name: &str) -> u32 {
    let bytes: Vec<u8> = name.to_lowercase().encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
    murmur2(&bytes, 0)
}

fn murmur2(key: &[u8], seed: u32) -> u32 {
    const M: u32 = 0x5bd1e995;
    let mut h = seed ^ key.len() as u32;
    let mut chunks = key.chunks_exact(4);
    for c in &mut chunks {
        let mut k = u32::from_le_bytes(c.try_into().unwrap());
        k = k.wrapping_mul(M);
        k ^= k >> 24;
        k = k.wrapping_mul(M);
        h = h.wrapping_mul(M) ^ k;
    }
    let tail = chunks.remainder();
    if !tail.is_empty() {
        for (i, b) in tail.iter().enumerate() {
            h ^= (*b as u32) << (8 * i);
        }
        h = h.wrapping_mul(M);
    }
    h ^= h >> 13;
    h = h.wrapping_mul(M);
    h ^= h >> 15;
    h
}

pub struct Ggpk {
    file: File,
    /// Its bytes: a record of a damaged file may tell more, which is not asked memory for.
    size: u64,
    root: u64,
}

/// Where a file is: its folders from the root (the last is the one holding it), and its record.
struct Found {
    dirs: Vec<Dir>,
    entry: Option<usize>,
}

impl Ggpk {
    pub fn open(path: &Path, write: bool) -> io::Result<Ggpk> {
        let mut file = OpenOptions::new().read(true).write(write).open(path)?;
        let mut head = [0u8; 28];
        file.read_exact(&mut head)?;
        if &head[4..8] != b"GGPK" {
            return Err(bad("not a GGPK file"));
        }
        let version = u32::from_le_bytes(head[8..12].try_into().unwrap());
        if version != 3 {
            return Err(bad(&format!("version {version}")));
        }
        let size = file.metadata()?.len();
        Ok(Ggpk { file, size, root: u64::from_le_bytes(head[12..20].try_into().unwrap()) })
    }

    fn read_at(&mut self, offset: u64, n: usize) -> io::Result<Vec<u8>> {
        if offset.checked_add(n as u64).is_none_or(|end| end > self.size) {
            return Err(bad("a record past the end"));
        }
        let mut buf = vec![0u8; n];
        self.file.seek(SeekFrom::Start(offset))?;
        self.file.read_exact(&mut buf)?;
        Ok(buf)
    }

    fn write_at(&mut self, offset: u64, bytes: &[u8]) -> io::Result<()> {
        self.file.seek(SeekFrom::Start(offset))?;
        self.file.write_all(bytes)?;
        self.size = self.size.max(offset + bytes.len() as u64);
        Ok(())
    }

    fn header(&mut self, offset: u64) -> io::Result<(u32, [u8; 4])> {
        let b = self.read_at(offset, 8)?;
        Ok((u32::from_le_bytes(b[0..4].try_into().unwrap()), b[4..8].try_into().unwrap()))
    }

    fn read_dir(&mut self, offset: u64) -> io::Result<Dir> {
        let (len, tag) = self.header(offset)?;
        if &tag != b"PDIR" {
            return Err(bad("expected a folder"));
        }
        if len < 48 {
            return Err(bad("a folder too short"));
        }
        let b = self.read_at(offset, len as usize)?;
        let name_len = u32::from_le_bytes(b[8..12].try_into().unwrap()) as usize;
        let count = u32::from_le_bytes(b[12..16].try_into().unwrap()) as usize;
        let hash: [u8; 32] = b[16..48].try_into().unwrap();
        let name_end = 48 + name_len * 2;
        let name = utf16(b.get(48..name_end).ok_or_else(|| bad("folder name"))?);
        let mut entries = Vec::with_capacity(count.min(b.len() / 12));
        for i in 0..count {
            let e = b.get(name_end + 12 * i..name_end + 12 * i + 12).ok_or_else(|| bad("folder entries"))?;
            entries.push((u32::from_le_bytes(e[0..4].try_into().unwrap()), u64::from_le_bytes(e[4..12].try_into().unwrap())));
        }
        Ok(Dir { offset, name, hash, entries })
    }

    /// A record's name (a folder's or a file's).
    fn name_of(&mut self, offset: u64) -> io::Result<String> {
        let (_, tag) = self.header(offset)?;
        let b = self.read_at(offset + 8, 8)?;
        let name_len = u32::from_le_bytes(b[0..4].try_into().unwrap()) as usize;
        let at = match &tag {
            b"PDIR" => offset + 8 + 8 + 32,
            b"FILE" => offset + 8 + 4 + 32,
            _ => return Err(bad("unknown record")),
        };
        Ok(utf16(&self.read_at(at, name_len * 2)?))
    }

    fn child(&mut self, dir: &Dir, name: &str) -> io::Result<Option<usize>> {
        let h = name_hash(name);
        for (i, (eh, off)) in dir.entries.clone().into_iter().enumerate() {
            if eh == h && self.name_of(off)?.eq_ignore_ascii_case(name) {
                return Ok(Some(i));
            }
        }
        Ok(None)
    }

    /// `path` (`Bundles2/_.index.bin`): its folders, all of which must exist, and its entry if it does.
    fn locate(&mut self, path: &str) -> io::Result<Found> {
        let parts: Vec<&str> = path.split('/').collect();
        let (name, folders) = parts.split_last().ok_or_else(|| bad("empty path"))?;
        let mut dirs = vec![self.read_dir(self.root)?];
        for f in folders {
            let i = self.child(dirs.last().unwrap(), f)?.ok_or_else(|| bad(&format!("no folder {f}")))?;
            let off = dirs.last().unwrap().entries[i].1;
            dirs.push(self.read_dir(off)?);
        }
        let entry = self.child(dirs.last().unwrap(), name)?;
        Ok(Found { dirs, entry })
    }

    pub fn exists(&mut self, path: &str) -> io::Result<bool> {
        Ok(self.locate(path).map(|f| f.entry.is_some()).unwrap_or(false))
    }

    pub fn read(&mut self, path: &str) -> io::Result<Vec<u8>> {
        let found = self.locate(path)?;
        let i = found.entry.ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, format!("ggpk: no file {path}")))?;
        let off = found.dirs.last().unwrap().entries[i].1;
        let (len, tag) = self.header(off)?;
        if &tag != b"FILE" {
            return Err(bad(&format!("{path} is not a file")));
        }
        let name_len = u32::from_le_bytes(self.read_at(off + 8, 4)?.try_into().unwrap()) as u64;
        let data = off + 8 + 4 + 32 + name_len * 2;
        let n = (off + len as u64).checked_sub(data).ok_or_else(|| bad("a file too short"))?;
        self.read_at(data, n as usize)
    }

    /// Writes `path` (whose folders exist), replacing it or adding it.
    pub fn write(&mut self, path: &str, data: &[u8]) -> io::Result<()> {
        let mut found = self.locate(path)?;
        let name = path.rsplit('/').next().unwrap();
        let mut record = Vec::with_capacity(data.len() + 128);
        let name_bytes = utf16z(name);
        let len = 8 + 4 + 32 + name_bytes.len() + data.len();
        record.extend_from_slice(&(len as u32).to_le_bytes());
        record.extend_from_slice(b"FILE");
        record.extend_from_slice(&(name_bytes.len() as u32 / 2).to_le_bytes());
        record.extend_from_slice(&Sha256::digest(data));
        record.extend_from_slice(&name_bytes);
        record.extend_from_slice(data);
        let at = self.place(&record)?;
        let dir = found.dirs.pop().unwrap();
        match found.entry {
            Some(i) => {
                let old = dir.entries[i].1;
                self.point(&dir, i, at)?;
                self.free(old)?;
            }
            None => {
                // The folder again, with the new entry in its place among the others (sorted by hash).
                let mut grown = dir.clone();
                let h = name_hash(name);
                let pos = grown.entries.partition_point(|(eh, _)| *eh < h);
                grown.entries.insert(pos, (h, at));
                let new_dir = self.place(&grown.to_bytes())?;
                let parent = found.dirs.last().ok_or_else(|| bad("cannot add a file to the root"))?.clone();
                let i = parent.entries.iter().position(|(_, off)| *off == dir.offset).ok_or_else(|| bad("folder entry"))?;
                self.point(&parent, i, new_dir)?;
                self.free(dir.offset)?;
            }
        }
        self.file.sync_all()
    }

    /// Points entry `i` of `dir` at `to`: the one write that switches a record for another.
    fn point(&mut self, dir: &Dir, i: usize, to: u64) -> io::Result<()> {
        self.file.sync_all()?;
        let at = dir.offset + dir.header_len() + 12 * i as u64 + 4;
        self.write_at(at, &to.to_le_bytes())?;
        self.file.sync_all()
    }

    fn first_free(&mut self) -> io::Result<u64> {
        Ok(u64::from_le_bytes(self.read_at(20, 8)?.try_into().unwrap()))
    }

    /// Writes `record` where a free record has room for it, else at the end; gives where.
    fn place(&mut self, record: &[u8]) -> io::Result<u64> {
        let need = record.len() as u64;
        let mut prev: Option<u64> = None;
        let mut cur = self.first_free()?;
        let mut seen = 0;
        while cur != 0 && seen < 100_000 {
            seen += 1;
            let (len, tag) = self.header(cur)?;
            if &tag != b"FREE" {
                break;
            }
            let next = u64::from_le_bytes(self.read_at(cur + 8, 8)?.try_into().unwrap());
            let len = len as u64;
            // Room for it, and what is left is a free record of its own (16 bytes at least) or nothing.
            if len == need || len >= need + 16 {
                let after = if len == need {
                    next
                } else {
                    let rest = cur + need;
                    let mut free = Vec::with_capacity(16);
                    free.extend_from_slice(&((len - need) as u32).to_le_bytes());
                    free.extend_from_slice(b"FREE");
                    free.extend_from_slice(&next.to_le_bytes());
                    self.write_at(rest, &free)?;
                    rest
                };
                match prev {
                    Some(p) => self.write_at(p + 8, &after.to_le_bytes())?,
                    None => self.write_at(20, &after.to_le_bytes())?,
                }
                self.write_at(cur, record)?;
                return Ok(cur);
            }
            prev = Some(cur);
            cur = next;
        }
        let end = self.file.seek(SeekFrom::End(0))?;
        self.file.write_all(record)?;
        self.size = end + record.len() as u64;
        Ok(end)
    }

    /// Makes the record at `offset` a free one, first in the list.
    fn free(&mut self, offset: u64) -> io::Result<()> {
        let head = self.first_free()?;
        let mut b = Vec::with_capacity(12);
        b.extend_from_slice(b"FREE");
        b.extend_from_slice(&head.to_le_bytes());
        self.write_at(offset + 4, &b)?;
        self.write_at(20, &offset.to_le_bytes())
    }
}

fn utf16(b: &[u8]) -> String {
    let units: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&c| c != 0).collect();
    String::from_utf16_lossy(&units)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A GGPK of a root with `Bundles2/_.index.bin` holding `index`.
    pub fn small(path: &Path, index: &[u8]) {
        let file_rec = |name: &str, data: &[u8]| {
            let n = utf16z(name);
            let mut r = Vec::new();
            r.extend_from_slice(&((8 + 4 + 32 + n.len() + data.len()) as u32).to_le_bytes());
            r.extend_from_slice(b"FILE");
            r.extend_from_slice(&(n.len() as u32 / 2).to_le_bytes());
            r.extend_from_slice(&Sha256::digest(data));
            r.extend_from_slice(&n);
            r.extend_from_slice(data);
            r
        };
        let mut out = vec![0u8; 28];
        let index_at = out.len() as u64;
        out.extend(file_rec("_.index.bin", index));
        let bundles = Dir { offset: 0, name: "Bundles2".into(), hash: [0; 32], entries: vec![(name_hash("_.index.bin"), index_at)] };
        let bundles_at = out.len() as u64;
        out.extend(bundles.to_bytes());
        let root = Dir { offset: 0, name: "".into(), hash: [0; 32], entries: vec![(name_hash("Bundles2"), bundles_at)] };
        let root_at = out.len() as u64;
        out.extend(root.to_bytes());
        out[0..4].copy_from_slice(&28u32.to_le_bytes());
        out[4..8].copy_from_slice(b"GGPK");
        out[8..12].copy_from_slice(&3u32.to_le_bytes());
        out[12..20].copy_from_slice(&root_at.to_le_bytes());
        std::fs::write(path, out).unwrap();
    }

    #[test]
    fn replaces_and_adds_files_reusing_free_space() {
        let dir = std::env::temp_dir().join(format!("pobt-ggpk-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Content.ggpk");
        small(&path, &[1u8; 1000]);
        let mut g = Ggpk::open(&path, true).unwrap();
        assert_eq!(g.read("Bundles2/_.index.bin").unwrap(), vec![1u8; 1000]);
        g.write("Bundles2/_.index.bin", &[2u8; 400]).unwrap();
        assert_eq!(g.read("Bundles2/_.index.bin").unwrap(), vec![2u8; 400]);
        g.write("Bundles2/PobtPrice.bundle.bin", b"bundle").unwrap();
        assert!(g.exists("Bundles2/PobtPrice.bundle.bin").unwrap());
        let size = std::fs::metadata(&path).unwrap().len();
        // Back to the first: written where the old ones were freed, the file does not grow.
        g.write("Bundles2/_.index.bin", &[3u8; 300]).unwrap();
        assert_eq!(std::fs::metadata(&path).unwrap().len(), size);
        drop(g);
        let mut g = Ggpk::open(&path, false).unwrap();
        assert_eq!(g.read("Bundles2/_.index.bin").unwrap(), vec![3u8; 300]);
        assert_eq!(g.read("Bundles2/PobtPrice.bundle.bin").unwrap(), b"bundle");
        std::fs::remove_dir_all(&dir).ok();
    }
}
