//! The bundles' index (`Bundles2/_.index.bin`, itself a bundle): which bundle holds each file of the game, and where.
//!
//! ```text
//! i32 bundles, each: i32 name length, name (UTF-8), u32 size
//! i32 files, each: u64 path hash, u32 bundle, u32 offset, u32 size
//! then the folders and the paths (kept as they are)
//! ```
//!
//! A file is found by the hash of its path (lowercase, MurmurHash64A, seed 0x1337b33f: the game's since 3.21.2). A
//! patch adds a bundle and points the files it replaces at it: the bundles of the game stay as they are, so putting
//! the index back undoes it.

use std::io;

use super::bundle;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Entry {
    pub hash: u64,
    pub bundle: u32,
    pub offset: u32,
    pub size: u32,
}

#[derive(Debug, Clone)]
pub struct Index {
    pub bundles: Vec<(String, u32)>,
    pub files: Vec<Entry>,
    /// The folders and the paths, as they came.
    rest: Vec<u8>,
}

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("index: {what}"))
}

/// The hash the index finds a path by.
pub fn path_hash(path: &str) -> u64 {
    murmur64a(path.to_lowercase().as_bytes(), 0x1337b33f)
}

fn murmur64a(key: &[u8], seed: u64) -> u64 {
    const M: u64 = 0xc6a4a7935bd1e995;
    const R: u32 = 47;
    let mut h = seed ^ (key.len() as u64).wrapping_mul(M);
    let mut chunks = key.chunks_exact(8);
    for c in &mut chunks {
        let mut k = u64::from_le_bytes(c.try_into().unwrap());
        k = k.wrapping_mul(M);
        k ^= k >> R;
        k = k.wrapping_mul(M);
        h ^= k;
        h = h.wrapping_mul(M);
    }
    let tail = chunks.remainder();
    if !tail.is_empty() {
        for (i, b) in tail.iter().enumerate() {
            h ^= (*b as u64) << (8 * i);
        }
        h = h.wrapping_mul(M);
    }
    h ^= h >> R;
    h = h.wrapping_mul(M);
    h ^= h >> R;
    h
}

struct Reader<'a> {
    b: &'a [u8],
    at: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> io::Result<&[u8]> {
        let s = self.b.get(self.at..self.at.saturating_add(n)).ok_or_else(|| bad("truncated"))?;
        self.at += n;
        Ok(s)
    }
    fn u32(&mut self) -> io::Result<u32> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }
    fn u64(&mut self) -> io::Result<u64> {
        Ok(u64::from_le_bytes(self.take(8)?.try_into().unwrap()))
    }
}

impl Index {
    /// The index of `_.index.bin`'s bytes.
    pub fn parse(file: &[u8]) -> io::Result<Index> {
        let data = bundle::decode(file)?;
        let mut r = Reader { b: &data, at: 0 };
        let n = r.u32()? as usize;
        let mut bundles = Vec::with_capacity(n.min(data.len() / 8));
        for _ in 0..n {
            let len = r.u32()? as usize;
            let name = String::from_utf8(r.take(len)?.to_vec()).map_err(|_| bad("bundle name"))?;
            bundles.push((name, r.u32()?));
        }
        let n = r.u32()? as usize;
        let mut files = Vec::with_capacity(n.min(data.len() / 20));
        for _ in 0..n {
            files.push(Entry { hash: r.u64()?, bundle: r.u32()?, offset: r.u32()?, size: r.u32()? });
        }
        Ok(Index { bundles, files, rest: data[r.at..].to_vec() })
    }

    /// `_.index.bin`'s bytes.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(self.rest.len() + self.files.len() * 20 + self.bundles.len() * 64);
        out.extend_from_slice(&(self.bundles.len() as u32).to_le_bytes());
        for (name, size) in &self.bundles {
            out.extend_from_slice(&(name.len() as u32).to_le_bytes());
            out.extend_from_slice(name.as_bytes());
            out.extend_from_slice(&size.to_le_bytes());
        }
        out.extend_from_slice(&(self.files.len() as u32).to_le_bytes());
        for f in &self.files {
            out.extend_from_slice(&f.hash.to_le_bytes());
            out.extend_from_slice(&f.bundle.to_le_bytes());
            out.extend_from_slice(&f.offset.to_le_bytes());
            out.extend_from_slice(&f.size.to_le_bytes());
        }
        out.extend_from_slice(&self.rest);
        bundle::encode(&out)
    }

    pub fn find(&self, path: &str) -> Option<Entry> {
        let h = path_hash(path);
        self.files.iter().find(|f| f.hash == h).copied()
    }

    /// The paths of the game's files (as the game writes them, lowercase or not) under `prefix` (lowercase), from the
    /// folders' part of the index: each folder's paths are in a bundle after the folders, each a 1-based reference to
    /// a base kept before it (0: none) and the rest of the path (NUL-terminated); a 0 alone switches between adding
    /// bases (starting them anew) and writing paths.
    pub fn paths(&self, prefix: &str) -> io::Result<Vec<String>> {
        let mut r = Reader { b: &self.rest, at: 0 };
        let n = r.u32()? as usize;
        let mut folders = Vec::with_capacity(n);
        for _ in 0..n {
            let (_hash, offset, size, _recursive) = (r.u64()?, r.u32()?, r.u32()?, r.u32()?);
            folders.push((offset as usize, size as usize));
        }
        let reps = bundle::decode(&self.rest[r.at..])?;
        let mut out = Vec::new();
        for (offset, size) in folders {
            let mut r = Reader { b: reps.get(..offset + size).ok_or_else(|| bad("folder outside the paths"))?, at: offset };
            let (mut bases, mut adding) = (Vec::<String>::new(), false);
            while r.at < offset + size {
                let i = r.u32()? as usize;
                if i == 0 {
                    adding = !adding;
                    if adding {
                        bases.clear();
                    }
                    continue;
                }
                let end = r.b[r.at..].iter().position(|b| *b == 0).ok_or_else(|| bad("path without its end"))?;
                let tail = String::from_utf8_lossy(r.take(end)?).into_owned();
                r.take(1)?;
                let path = match bases.get(i - 1) {
                    Some(base) => format!("{base}{tail}"),
                    None => tail,
                };
                if adding {
                    bases.push(path);
                } else if path.to_lowercase().starts_with(prefix) {
                    out.push(path);
                }
            }
        }
        Ok(out)
    }

    /// The file of the bundles a bundle named `name` is in, from `Bundles2`.
    pub fn bundle_file(name: &str) -> String {
        format!("{name}.bundle.bin")
    }

    /// Adds bundle `name` holding `files` (paths and their new bytes, each an existing file of the index), points
    /// those files at it, and gives the bundle's bytes.
    pub fn replace(&mut self, name: &str, files: &[(String, Vec<u8>)]) -> io::Result<Vec<u8>> {
        let id = self.bundles.len() as u32;
        let mut data = Vec::new();
        for (path, bytes) in files {
            let h = path_hash(path);
            let entry = self.files.iter_mut().find(|f| f.hash == h).ok_or_else(|| bad(&format!("no file {path}")))?;
            *entry = Entry { hash: h, bundle: id, offset: data.len() as u32, size: bytes.len() as u32 };
            data.extend_from_slice(bytes);
        }
        self.bundles.push((name.to_string(), data.len() as u32));
        Ok(bundle::encode(&data))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replaces_files_and_reads_back() {
        let mut raw = Vec::new();
        raw.extend_from_slice(&1u32.to_le_bytes());
        raw.extend_from_slice(&3u32.to_le_bytes());
        raw.extend_from_slice(b"Art");
        raw.extend_from_slice(&10u32.to_le_bytes());
        raw.extend_from_slice(&1u32.to_le_bytes());
        raw.extend_from_slice(&path_hash("data/x.datc64").to_le_bytes());
        for v in [0u32, 2, 5] {
            raw.extend_from_slice(&v.to_le_bytes());
        }
        raw.extend_from_slice(b"rest");
        let mut index = Index::parse(&bundle::encode(&raw)).unwrap();
        assert_eq!(index.find("Data/X.datc64").unwrap().size, 5);
        let b = index.replace("PobtPrice", &[("data/x.datc64".into(), b"new bytes".to_vec())]).unwrap();
        let again = Index::parse(&index.to_bytes()).unwrap();
        let e = again.find("data/x.datc64").unwrap();
        assert_eq!((again.bundles[e.bundle as usize].0.as_str(), e.offset, e.size), ("PobtPrice", 0, 9));
        assert_eq!(bundle::decode(&b).unwrap(), b"new bytes");
        assert_eq!(again.rest, b"rest");
    }
}
