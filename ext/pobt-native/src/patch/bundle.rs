//! Path of Exile's bundles (`*.bundle.bin`): a header, then the data in Oodle blocks of 256 KiB each.
//!
//! ```text
//! u32 uncompressed size, u32 payload size, u32 head size (48 + 4 × blocks)
//! u32 first file's encoder, u32 1, u64 uncompressed size, u64 payload size, u32 blocks, u32 block size (0x40000),
//! u32 × 4 unused, u32 × blocks compressed sizes, then the blocks
//! ```
//!
//! Reading decompresses with `oozextract` (pure Rust). Writing makes Oodle's own uncompressed blocks: a 2-byte block
//! header (`0xCC`: a block of Kraken's that restarts the decoder and is stored as it is; `0x06`: Kraken) and the bytes.
//! Every Oodle decoder (the game's too) reads them, as it reads the blocks Oodle stores when compressing gains nothing.

use std::io;

const BLOCK: usize = 0x40000;
/// Kraken in a bundle's header (LibBundle3's `Compressor.Kraken_6`).
const KRAKEN: u32 = 8;

fn bad(what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("bundle: {what}"))
}

fn u32_at(b: &[u8], at: usize) -> io::Result<u32> {
    b.get(at..at + 4).map(|s| u32::from_le_bytes(s.try_into().unwrap())).ok_or_else(|| bad("truncated header"))
}

/// The data of a bundle.
pub fn decode(bundle: &[u8]) -> io::Result<Vec<u8>> {
    let size = u32_at(bundle, 0)? as usize;
    let head = u32_at(bundle, 8)? as usize;
    let blocks = u32_at(bundle, 36)? as usize;
    let granularity = u32_at(bundle, 40)? as usize;
    if granularity == 0 || head != 48 + 4 * blocks || bundle.len() < 12 + head || blocks != size.div_ceil(granularity) {
        return Err(bad("unknown header"));
    }
    let mut out = vec![0u8; size];
    let mut at = 12 + head;
    for i in 0..blocks {
        let len = u32_at(bundle, 60 + 4 * i)? as usize;
        let input = bundle.get(at..at + len).ok_or_else(|| bad("truncated block"))?;
        let start = i * granularity;
        let end = (start + granularity).min(size);
        let n = oozextract::Extractor::new()
            .read_from_slice(input, &mut out[start..end])
            .map_err(|e| bad(&format!("block {i}: {e:?}")))?;
        if n != end - start {
            return Err(bad(&format!("block {i}: {n} of {} bytes", end - start)));
        }
        at += len;
    }
    Ok(out)
}

/// A bundle of `data`, in Oodle's uncompressed blocks.
pub fn encode(data: &[u8]) -> Vec<u8> {
    let blocks: Vec<&[u8]> = data.chunks(BLOCK).collect();
    let payload: usize = blocks.iter().map(|b| b.len() + 2).sum();
    let mut out = Vec::with_capacity(60 + 4 * blocks.len() + payload);
    let mut put = |v: u32| out.extend_from_slice(&v.to_le_bytes());
    put(data.len() as u32);
    put(payload as u32);
    put(48 + 4 * blocks.len() as u32);
    put(KRAKEN);
    put(1);
    out.extend_from_slice(&(data.len() as u64).to_le_bytes());
    out.extend_from_slice(&(payload as u64).to_le_bytes());
    out.extend_from_slice(&(blocks.len() as u32).to_le_bytes());
    out.extend_from_slice(&(BLOCK as u32).to_le_bytes());
    out.extend_from_slice(&[0u8; 16]);
    for b in &blocks {
        out.extend_from_slice(&(b.len() as u32 + 2).to_le_bytes());
    }
    for b in &blocks {
        out.extend_from_slice(&[0xCC, 0x06]);
        out.extend_from_slice(b);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stored_blocks_read_back() {
        for size in [0, 1, BLOCK - 1, BLOCK, BLOCK + 1, 3 * BLOCK + 77] {
            let data: Vec<u8> = (0..size).map(|i| (i * 31 % 251) as u8).collect();
            assert_eq!(decode(&encode(&data)).unwrap(), data, "{size} bytes");
        }
    }
}
