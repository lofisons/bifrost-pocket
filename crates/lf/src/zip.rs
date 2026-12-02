//! Zip archives of stored entries: what `.lf` is made of. No compression, no
//! zip64, no encryption, no data descriptors; UTF-8 names (flag bit 11); the
//! sizes and CRC-32 of each entry in its local header and in the central
//! directory, agreeing.

use std::ops::Range;

const LOCAL: u32 = 0x0403_4b50;
const CENTRAL: u32 = 0x0201_4b50;
const END: u32 = 0x0605_4b50;
const UTF8: u16 = 1 << 11;

/// CRC-32 (IEEE), as zip uses it.
pub fn crc32(data: &[u8]) -> u32 {
    static TABLE: std::sync::OnceLock<[u32; 256]> = std::sync::OnceLock::new();
    let table = TABLE.get_or_init(|| {
        let mut t = [0u32; 256];
        for (i, slot) in t.iter_mut().enumerate() {
            let mut c = i as u32;
            for _ in 0..8 {
                c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
            }
            *slot = c;
        }
        t
    });
    let mut c = 0xFFFF_FFFFu32;
    for &b in data {
        c = table[((c ^ b as u32) & 0xFF) as usize] ^ (c >> 8);
    }
    c ^ 0xFFFF_FFFF
}

fn u16_at(b: &[u8], at: usize) -> Result<u16, String> {
    b.get(at..at + 2).map(|s| u16::from_le_bytes([s[0], s[1]])).ok_or_else(|| "it ends too soon".to_string())
}
fn u32_at(b: &[u8], at: usize) -> Result<u32, String> {
    b.get(at..at + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]])).ok_or_else(|| "it ends too soon".to_string())
}

/// One entry of an archive: its name and where its bytes are.
#[derive(Debug, Clone)]
pub struct Entry {
    pub name: String,
    pub data: Range<usize>,
    pub crc: u32,
}

/// The entries of an archive, in the order of its central directory.
pub fn entries(b: &[u8]) -> Result<Vec<Entry>, String> {
    if b.len() < 22 {
        return Err("it is not a zip archive".into());
    }
    // the end record is in the last 22 + 65535 bytes (its comment comes after it)
    let low = b.len().saturating_sub(22 + 65_535);
    let mut end = None;
    for at in (low..=b.len() - 22).rev() {
        if u32_at(b, at)? == END {
            end = Some(at);
            break;
        }
    }
    let end = end.ok_or("it is not a zip archive")?;
    let count = u16_at(b, end + 10)? as usize;
    let mut at = u32_at(b, end + 16)? as usize;
    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        if u32_at(b, at)? != CENTRAL {
            return Err("its directory is damaged".into());
        }
        let method = u16_at(b, at + 10)?;
        let crc = u32_at(b, at + 16)?;
        let packed = u32_at(b, at + 20)? as usize;
        let size = u32_at(b, at + 24)? as usize;
        let name_len = u16_at(b, at + 28)? as usize;
        let extra_len = u16_at(b, at + 30)? as usize;
        let comment_len = u16_at(b, at + 32)? as usize;
        let local = u32_at(b, at + 42)? as usize;
        let name = b.get(at + 46..at + 46 + name_len).ok_or("its directory is damaged")?;
        let name = String::from_utf8(name.to_vec()).map_err(|_| "an entry's name is not UTF-8".to_string())?;
        if method != 0 || packed != size {
            return Err(format!("{name} is compressed: a project file's entries are stored"));
        }
        if u32_at(b, local)? != LOCAL {
            return Err(format!("{name} is damaged"));
        }
        let start = local + 30 + u16_at(b, local + 26)? as usize + u16_at(b, local + 28)? as usize;
        if start + size > b.len() {
            return Err(format!("{name} is cut short"));
        }
        out.push(Entry { name, data: start..start + size, crc });
        at += 46 + name_len + extra_len + comment_len;
    }
    Ok(out)
}

/// The bytes of an entry, checked against its CRC-32.
pub fn read<'a>(b: &'a [u8], e: &Entry) -> Result<&'a [u8], String> {
    let data = &b[e.data.clone()];
    if crc32(data) != e.crc {
        return Err(format!("{} is damaged (its checksum does not match)", e.name));
    }
    Ok(data)
}

/// An archive of `files`, stored, in order. `dos` is the time written on
/// every entry, as zip counts it (`dos_time`).
pub fn write(files: &[(&str, &[u8])], dos: (u16, u16)) -> Vec<u8> {
    let (time, date) = dos;
    let total: usize = files.iter().map(|(n, d)| 30 + 46 + 2 * n.len() + d.len()).sum::<usize>() + 22;
    let mut out = Vec::with_capacity(total);
    let mut central = Vec::new();
    let put16 = |v: &mut Vec<u8>, x: u16| v.extend_from_slice(&x.to_le_bytes());
    let put32 = |v: &mut Vec<u8>, x: u32| v.extend_from_slice(&x.to_le_bytes());
    for (name, data) in files {
        let crc = crc32(data);
        let offset = out.len() as u32;
        put32(&mut out, LOCAL);
        put16(&mut out, 20);
        put16(&mut out, UTF8);
        put16(&mut out, 0);
        put16(&mut out, time);
        put16(&mut out, date);
        put32(&mut out, crc);
        put32(&mut out, data.len() as u32);
        put32(&mut out, data.len() as u32);
        put16(&mut out, name.len() as u16);
        put16(&mut out, 0);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(data);

        put32(&mut central, CENTRAL);
        put16(&mut central, 20);
        put16(&mut central, 20);
        put16(&mut central, UTF8);
        put16(&mut central, 0);
        put16(&mut central, time);
        put16(&mut central, date);
        put32(&mut central, crc);
        put32(&mut central, data.len() as u32);
        put32(&mut central, data.len() as u32);
        put16(&mut central, name.len() as u16);
        put16(&mut central, 0);
        put16(&mut central, 0);
        put16(&mut central, 0);
        put16(&mut central, 0);
        put32(&mut central, 0);
        put32(&mut central, offset);
        central.extend_from_slice(name.as_bytes());
    }
    let at = out.len() as u32;
    out.extend_from_slice(&central);
    put32(&mut out, END);
    put16(&mut out, 0);
    put16(&mut out, 0);
    put16(&mut out, files.len() as u16);
    put16(&mut out, files.len() as u16);
    put32(&mut out, central.len() as u32);
    put32(&mut out, at);
    put16(&mut out, 0);
    out
}

/// A date and time (UTC) as zip writes it.
pub fn dos_time(year: u32, month: u32, day: u32, hour: u32, minute: u32, second: u32) -> (u16, u16) {
    let time = ((hour << 11) | (minute << 5) | (second / 2)) as u16;
    let date = (((year.max(1980) - 1980) << 9) | (month << 5) | day) as u16;
    (time, date)
}
