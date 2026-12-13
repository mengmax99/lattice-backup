//! ASC MHL 2.0 export and verification (https://ascmhl.org/).
//!
//! An export writes one generation into `<snapshot>/ascmhl/` using the
//! official v2.0 XML shape (`urn:ASC:MHL:v2.0`), includes Appendix G root and
//! directory hashes, and appends the generation to the append-only
//! `ascmhl_chain.xml`. Verification re-hashes every listed file and compares
//! file, directory, and root hashes without modifying the delivery.

use crate::models::{
    HashAlgorithm, MhlExportRequest, MhlExportResult, MhlVerifyRequest, MhlVerifySummary,
    VerifyIssue,
};
use crate::restore::{validate_backup_path, wait_while_paused};
use crate::scanner::stream_file;
use crate::snapshots::SnapshotManifest;
use crate::verify::{VerifyEmit, VerifyTracker};
use chrono::{DateTime, SecondsFormat, Utc};
use quick_xml::events::Event;
use quick_xml::Reader;
use sha2::Sha512;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;

const MAX_VERIFY_ISSUES: usize = 500;
const MHL_DIR: &str = "ascmhl";
const CHAIN_FILE: &str = "ascmhl_chain.xml";
const MHL_NAMESPACE: &str = "urn:ASC:MHL:v2.0";
const CHAIN_NAMESPACE: &str = "urn:ASC:MHL:DIRECTORY:v2.0";
const IGNORE_PATTERNS: &[&str] = &[
    MHL_DIR,
    "ascmhl/",
    ".lattice-reports",
    ".lattice-snapshot.json",
    ".lattice-snapshot-summary.json",
    "$RECYCLE.BIN",
    "System Volume Information",
    ".DS_Store",
    "Thumbs.db",
    "desktop.ini",
];
const C4_CHARSET: &[u8] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/// Hash leaf elements allowed by the ASC MHL 2.0 schema. SHA-256 is kept for
/// tolerance when reading manifests written by other tools, although the XSD
/// does not list it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum MhlAlgorithm {
    C4,
    Md5,
    Sha1,
    Sha256,
    Xxh128,
    Xxh3,
    Xxh64,
}

impl MhlAlgorithm {
    fn element(self) -> &'static str {
        match self {
            MhlAlgorithm::C4 => "c4",
            MhlAlgorithm::Md5 => "md5",
            MhlAlgorithm::Sha1 => "sha1",
            MhlAlgorithm::Sha256 => "sha256",
            MhlAlgorithm::Xxh128 => "xxh128",
            MhlAlgorithm::Xxh3 => "xxh3",
            MhlAlgorithm::Xxh64 => "xxh64",
        }
    }

    fn from_element(name: &str) -> Option<Self> {
        match name {
            "c4" => Some(MhlAlgorithm::C4),
            "md5" => Some(MhlAlgorithm::Md5),
            "sha1" => Some(MhlAlgorithm::Sha1),
            "sha256" => Some(MhlAlgorithm::Sha256),
            "xxh128" => Some(MhlAlgorithm::Xxh128),
            "xxh3" => Some(MhlAlgorithm::Xxh3),
            "xxh64" => Some(MhlAlgorithm::Xxh64),
            _ => None,
        }
    }

    fn display(self) -> &'static str {
        match self {
            MhlAlgorithm::C4 => "C4",
            MhlAlgorithm::Md5 => "MD5",
            MhlAlgorithm::Sha1 => "SHA-1",
            MhlAlgorithm::Sha256 => "SHA-256",
            MhlAlgorithm::Xxh128 => "XXH128",
            MhlAlgorithm::Xxh3 => "XXH3-64",
            MhlAlgorithm::Xxh64 => "XXH64",
        }
    }

    /// Schema order for hash leaves inside one `<hash>` block.
    fn schema_rank(self) -> u8 {
        match self {
            MhlAlgorithm::C4 => 0,
            MhlAlgorithm::Md5 => 1,
            MhlAlgorithm::Sha1 => 2,
            MhlAlgorithm::Xxh128 => 3,
            MhlAlgorithm::Xxh3 => 4,
            MhlAlgorithm::Xxh64 => 5,
            MhlAlgorithm::Sha256 => 6,
        }
    }
}

enum SingleHasher {
    Md5(md5::Md5),
    Sha1(sha1::Sha1),
    Sha256(sha2::Sha256),
    C4(Sha512),
    Xxh64(xxhash_rust::xxh64::Xxh64),
    // XXH3 keeps a large state; boxing keeps the enum small.
    Xxh3(Box<xxhash_rust::xxh3::Xxh3>),
}

impl SingleHasher {
    fn new(algorithm: MhlAlgorithm) -> Self {
        use sha2::Digest as _;
        match algorithm {
            MhlAlgorithm::C4 => SingleHasher::C4(Sha512::new()),
            MhlAlgorithm::Md5 => SingleHasher::Md5(md5::Md5::default()),
            MhlAlgorithm::Sha1 => SingleHasher::Sha1(sha1::Sha1::default()),
            MhlAlgorithm::Sha256 => SingleHasher::Sha256(sha2::Sha256::new()),
            MhlAlgorithm::Xxh128 | MhlAlgorithm::Xxh3 => {
                SingleHasher::Xxh3(Box::new(xxhash_rust::xxh3::Xxh3::new()))
            }
            MhlAlgorithm::Xxh64 => SingleHasher::Xxh64(xxhash_rust::xxh64::Xxh64::default()),
        }
    }

    fn update(&mut self, data: &[u8]) {
        use sha2::Digest as _;
        match self {
            SingleHasher::Md5(hasher) => hasher.update(data),
            SingleHasher::Sha1(hasher) => hasher.update(data),
            SingleHasher::Sha256(hasher) => hasher.update(data),
            SingleHasher::C4(hasher) => hasher.update(data),
            SingleHasher::Xxh64(hasher) => hasher.update(data),
            SingleHasher::Xxh3(hasher) => hasher.update(data),
        }
    }

    fn finish(self, algorithm: MhlAlgorithm) -> String {
        use sha2::Digest as _;
        match self {
            SingleHasher::Md5(hasher) => hex_bytes(&hasher.finalize()),
            SingleHasher::Sha1(hasher) => hex_bytes(&hasher.finalize()),
            SingleHasher::Sha256(hasher) => hex_bytes(&hasher.finalize()),
            SingleHasher::C4(hasher) => c4_from_digest(&hasher.finalize()),
            SingleHasher::Xxh64(hasher) => format!("{:016x}", hasher.digest()),
            SingleHasher::Xxh3(hasher) => match algorithm {
                MhlAlgorithm::Xxh128 => format!("{:032x}", hasher.digest128()),
                _ => format!("{:016x}", hasher.digest()),
            },
        }
    }
}

struct MultiHasher {
    inner: Vec<(MhlAlgorithm, SingleHasher)>,
}

impl MultiHasher {
    fn new(algorithms: &BTreeSet<MhlAlgorithm>) -> Self {
        Self {
            inner: algorithms
                .iter()
                .map(|algorithm| (*algorithm, SingleHasher::new(*algorithm)))
                .collect(),
        }
    }

    fn update(&mut self, data: &[u8]) {
        for (_, hasher) in &mut self.inner {
            hasher.update(data);
        }
    }

    fn finish(self) -> BTreeMap<MhlAlgorithm, String> {
        self.inner
            .into_iter()
            .map(|(algorithm, hasher)| (algorithm, hasher.finish(algorithm)))
            .collect()
    }
}

fn hex_bytes(bytes: &[u8]) -> String {
    let mut encoded = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(encoded, "{byte:02x}");
    }
    encoded
}

fn hex_to_bytes(value: &str) -> Option<Vec<u8>> {
    if !value.len().is_multiple_of(2) {
        return None;
    }
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    let mut index = 0;
    while index < bytes.len() {
        let high = (bytes[index] as char).to_digit(16)?;
        let low = (bytes[index + 1] as char).to_digit(16)?;
        out.push((high * 16 + low) as u8);
        index += 2;
    }
    Some(out)
}

/// C4 ID: base58 of the SHA-512 digest, prefixed with `c4`, 90 characters.
fn c4_from_digest(digest: &[u8]) -> String {
    let mut digits: Vec<u8> = vec![0];
    for byte in digest {
        let mut carry = *byte as u32;
        for digit in digits.iter_mut() {
            let value = (*digit as u32) * 256 + carry;
            *digit = (value % 58) as u8;
            carry = value / 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }
    let mut encoded = String::with_capacity(90);
    encoded.push_str("c4");
    for _ in digits.len()..88 {
        encoded.push('1');
    }
    for digit in digits.iter().rev() {
        encoded.push(C4_CHARSET[*digit as usize] as char);
    }
    encoded
}

fn c4_to_digest(value: &str) -> Option<Vec<u8>> {
    if value.len() != 90 || !value.starts_with("c4") {
        return None;
    }
    let mut accumulator = [0_u8; 64];
    for character in value.as_bytes()[2..].iter() {
        let digit = C4_CHARSET.iter().position(|c| c == character)? as u32;
        let mut carry = digit;
        for byte in accumulator.iter_mut().rev() {
            let total = (*byte as u32) * 58 + carry;
            *byte = (total & 0xff) as u8;
            carry = total >> 8;
        }
        if carry != 0 {
            return None;
        }
    }
    Some(accumulator.to_vec())
}

fn decode_digest(algorithm: MhlAlgorithm, value: &str) -> Option<Vec<u8>> {
    match algorithm {
        MhlAlgorithm::C4 => c4_to_digest(value),
        _ => hex_to_bytes(value),
    }
}

fn digests_equal(algorithm: MhlAlgorithm, expected: &str, actual: &str) -> bool {
    match algorithm {
        MhlAlgorithm::C4 => expected == actual,
        _ => expected.eq_ignore_ascii_case(actual),
    }
}

fn hash_bytes(algorithm: MhlAlgorithm, data: &[u8]) -> String {
    let mut hasher = SingleHasher::new(algorithm);
    hasher.update(data);
    hasher.finish(algorithm)
}

/// Appendix G: sort hash strings lexicographically, hash the raw digests.
fn hash_of_hash_list(algorithm: MhlAlgorithm, hashes: &[String]) -> Option<String> {
    let mut sorted = hashes.to_vec();
    sorted.sort();
    let mut hasher = SingleHasher::new(algorithm);
    for value in &sorted {
        hasher.update(&decode_digest(algorithm, value)?);
    }
    Some(hasher.finish(algorithm))
}

#[derive(Default)]
struct ExportDirNode {
    dirs: BTreeMap<String, ExportDirNode>,
    files: Vec<(String, BTreeMap<MhlAlgorithm, String>)>,
}

#[derive(Clone)]
struct DirDigest {
    content: String,
    structure: String,
}

fn compute_export_dir(
    node: &ExportDirNode,
    algorithms: &BTreeSet<MhlAlgorithm>,
) -> BTreeMap<MhlAlgorithm, DirDigest> {
    let mut child_dirs = BTreeMap::new();
    for (name, child) in &node.dirs {
        child_dirs.insert(name.clone(), compute_export_dir(child, algorithms));
    }
    let mut result = BTreeMap::new();
    for algorithm in algorithms {
        let mut content_list = Vec::new();
        let mut structure_list = Vec::new();
        let mut complete = true;
        for (name, digests) in &node.files {
            match digests
                .get(algorithm)
                .and_then(|digest| decode_digest(*algorithm, digest))
            {
                Some(raw) => {
                    if let Some(digest) = digests.get(algorithm) {
                        content_list.push(digest.clone());
                    }
                    let mut name_bytes = name.as_bytes().to_vec();
                    name_bytes.extend_from_slice(&raw);
                    structure_list.push(hash_bytes(*algorithm, &name_bytes));
                }
                None => complete = false,
            }
        }
        for (name, child_result) in &child_dirs {
            match child_result.get(algorithm) {
                Some(digest) => {
                    content_list.push(digest.content.clone());
                    if let Some(raw) = decode_digest(*algorithm, &digest.structure) {
                        let mut name_bytes = name.as_bytes().to_vec();
                        name_bytes.extend_from_slice(&raw);
                        structure_list.push(hash_bytes(*algorithm, &name_bytes));
                    } else {
                        complete = false;
                    }
                }
                None => complete = false,
            }
        }
        if !complete {
            continue;
        }
        let (Some(content), Some(structure)) = (
            hash_of_hash_list(*algorithm, &content_list),
            hash_of_hash_list(*algorithm, &structure_list),
        ) else {
            continue;
        };
        result.insert(*algorithm, DirDigest { content, structure });
    }
    result
}

fn xml_text(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            '\t' | '\n' | '\r' => out.push(character),
            control if (control as u32) < 0x20 => out.push('\u{FFFD}'),
            other => out.push(other),
        }
    }
    out
}

fn now_timestamp() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, false)
}

fn modified_timestamp(unix_ms: Option<u64>) -> Option<String> {
    let millis = unix_ms?;
    DateTime::<Utc>::from_timestamp_millis(millis as i64)
        .map(|date| date.to_rfc3339_opts(SecondsFormat::Secs, false))
}

fn sanitize_job_name(raw: &str) -> String {
    let mut sanitized = String::with_capacity(raw.len());
    for character in raw.chars() {
        if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.') {
            sanitized.push(character);
        } else {
            sanitized.push('_');
        }
        if sanitized.len() >= 40 {
            break;
        }
    }
    let trimmed = sanitized.trim_matches('_');
    if trimmed.is_empty() {
        "Lattice".into()
    } else {
        trimmed.to_string()
    }
}

fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "localhost".into())
}

fn normalized_backup_path(value: &str) -> String {
    value.replace('\\', "/")
}

type HashedFile = (String, u64, Option<u64>, BTreeMap<MhlAlgorithm, String>);

struct ExportEntry {
    path: String,
    size: u64,
    modified: Option<String>,
    digests: BTreeMap<MhlAlgorithm, String>,
    actions: BTreeMap<MhlAlgorithm, &'static str>,
    include_in_directories: bool,
}

struct ChainEntry {
    sequence: u64,
    path: String,
    c4: String,
}

fn read_chain(path: &Path) -> Result<Vec<ChainEntry>, String> {
    let text = fs::read_to_string(path).map_err(|error| format!("读取 ASC MHL 链失败：{error}"))?;
    let mut reader = Reader::from_str(&text);
    reader.config_mut().trim_text(true);
    let mut entries: Vec<ChainEntry> = Vec::new();
    let mut current: Option<(Option<u64>, String, String)> = None;
    let mut capture: Option<&'static str> = None;
    let mut buffer = String::new();
    let mut depth = 0_i32;
    loop {
        match reader.read_event() {
            Ok(Event::Start(event)) => {
                depth += 1;
                let name = String::from_utf8_lossy(event.name().as_ref()).to_string();
                match name.as_str() {
                    "hashlist" => {
                        let sequence = event
                            .attributes()
                            .flatten()
                            .find(|attribute| attribute.key.as_ref() == b"sequencenr")
                            .and_then(|attribute| {
                                attribute
                                    .unescape_value()
                                    .ok()
                                    .and_then(|value| value.trim().parse::<u64>().ok())
                            });
                        current = Some((sequence, String::new(), String::new()));
                    }
                    "path" => capture = Some("path"),
                    "c4" => capture = Some("c4"),
                    _ => {}
                }
                if capture.is_some() {
                    buffer.clear();
                }
            }
            Ok(Event::Text(text)) => {
                if capture.is_some() {
                    if let Ok(value) = text.unescape() {
                        buffer.push_str(value.trim());
                    }
                }
            }
            Ok(Event::End(event)) => {
                depth -= 1;
                let name = String::from_utf8_lossy(event.name().as_ref()).to_string();
                if let Some(target) = capture.take() {
                    if let Some((_, path, c4)) = current.as_mut() {
                        match target {
                            "path" => *path = buffer.trim().to_string(),
                            "c4" => *c4 = buffer.trim().to_string(),
                            _ => {}
                        }
                    }
                    buffer.clear();
                }
                if name == "hashlist" {
                    if let Some((sequence, path, c4)) = current.take() {
                        if let (Some(sequence), false, false) =
                            (sequence, path.is_empty(), c4.is_empty())
                        {
                            entries.push(ChainEntry { sequence, path, c4 });
                        }
                    }
                }
            }
            Ok(Event::Eof) => {
                if depth != 0 {
                    return Err("ASC MHL 链在元素未闭合时结束，文件可能被截断".into());
                }
                break;
            }
            Ok(_) => {}
            Err(error) => return Err(format!("解析 ASC MHL 链失败：{error}")),
        }
    }
    entries.sort_by_key(|entry| entry.sequence);
    Ok(entries)
}

fn render_chain(entries: &[ChainEntry]) -> String {
    let mut out = String::new();
    out.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    out.push_str(&format!("<ascmhldirectory xmlns=\"{CHAIN_NAMESPACE}\">\n"));
    for entry in entries {
        out.push_str(&format!("  <hashlist sequencenr=\"{}\">\n", entry.sequence));
        out.push_str(&format!("    <path>{}</path>\n", xml_text(&entry.path)));
        out.push_str(&format!("    <c4>{}</c4>\n", xml_text(&entry.c4)));
        out.push_str("  </hashlist>\n");
    }
    out.push_str("</ascmhldirectory>\n");
    out
}

fn next_sequence(entries: &[ChainEntry], dir: &Path) -> u64 {
    let mut highest = entries
        .iter()
        .map(|entry| entry.sequence)
        .max()
        .unwrap_or(0);
    if let Ok(read_dir) = fs::read_dir(dir) {
        for entry in read_dir.flatten() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if let Some((prefix, _)) = name.split_once('_') {
                if let Ok(value) = prefix.parse::<u64>() {
                    highest = highest.max(value);
                }
            }
        }
    }
    highest + 1
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "ascmhl".into());
    let temporary = path.with_file_name(format!(".{file_name}.tmp-{}", std::process::id()));
    fs::write(&temporary, bytes)
        .map_err(|error| format!("写入 {} 失败：{error}", temporary.display()))?;
    match fs::rename(&temporary, path) {
        Ok(()) => Ok(()),
        Err(_) => {
            // Windows cannot rename over an existing file; keep the old bytes so
            // a failed replacement can be rolled back.
            let previous = fs::read(path).ok();
            if path.exists() {
                let _ = fs::remove_file(path);
            }
            match fs::rename(&temporary, path) {
                Ok(()) => Ok(()),
                Err(error) => {
                    if let Some(previous) = previous {
                        let _ = fs::write(path, previous);
                    }
                    let _ = fs::remove_file(&temporary);
                    Err(format!("替换 {} 失败：{error}", path.display()))
                }
            }
        }
    }
}

fn latest_generation(dir: &Path) -> Option<PathBuf> {
    if let Ok(entries) = read_chain(&dir.join(CHAIN_FILE)) {
        if let Some(entry) = entries.iter().max_by_key(|entry| entry.sequence) {
            let candidate = dir.join(&entry.path);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    let mut best: Option<(u64, PathBuf)> = None;
    let read_dir = fs::read_dir(dir).ok()?;
    for entry in read_dir.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.to_ascii_lowercase().ends_with(".mhl") {
            continue;
        }
        let sequence = name
            .split_once('_')
            .and_then(|(prefix, _)| prefix.parse::<u64>().ok());
        if let Some(sequence) = sequence {
            if best.as_ref().is_none_or(|(best, _)| sequence >= *best) {
                best = Some((sequence, entry.path()));
            }
        }
    }
    best.map(|(_, path)| path)
}

/// Reads hashes recorded by the previous generation for verified/original
/// entries, so new exports can mark unchanged files as `verified`.
fn load_reference_hashes(
    dir: &Path,
) -> (HashMap<String, BTreeMap<MhlAlgorithm, String>>, Vec<String>) {
    let mut warnings = Vec::new();
    let Some(path) = latest_generation(dir) else {
        return (HashMap::new(), warnings);
    };
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(error) => {
            warnings.push(format!(
                "无法读取上一代 ASC MHL（{}）：{error}",
                path.display()
            ));
            return (HashMap::new(), warnings);
        }
    };
    match parse_mhl(&text) {
        Ok(parsed) => {
            let (map, parse_warnings) = parsed.reference_hashes();
            warnings.extend(parse_warnings);
            (map, warnings)
        }
        Err(error) => {
            warnings.push(format!("上一代 ASC MHL 无法解析：{error}"));
            (HashMap::new(), warnings)
        }
    }
}

pub fn export_mhl(
    request: &MhlExportRequest,
    cancel: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    emit: VerifyEmit,
) -> Result<MhlExportResult, String> {
    let started = Instant::now();
    let manifest_path = PathBuf::from(&request.snapshot_manifest_path);
    let snapshot_dir = manifest_path
        .parent()
        .ok_or_else(|| "快照清单缺少所在目录".to_string())?
        .to_path_buf();
    let manifest_bytes =
        fs::read(&manifest_path).map_err(|error| format!("读取快照清单失败：{error}"))?;
    let manifest: SnapshotManifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|error| format!("解析快照清单失败：{error}"))?;
    if !manifest.complete {
        return Err("快照未完整写入，无法导出 ASC MHL".into());
    }

    let mut warnings = Vec::new();
    let stored_algorithm = manifest
        .files
        .first()
        .and_then(|file| HashAlgorithm::from_digest(&file.hash));
    let uniform = stored_algorithm.is_some()
        && manifest
            .files
            .iter()
            .all(|file| HashAlgorithm::from_digest(&file.hash) == stored_algorithm);
    let algorithms: BTreeSet<MhlAlgorithm> = match (uniform, stored_algorithm) {
        (true, Some(HashAlgorithm::Md5)) => [MhlAlgorithm::Md5].into_iter().collect(),
        (true, Some(HashAlgorithm::Sha1)) => [MhlAlgorithm::Sha1].into_iter().collect(),
        (true, Some(HashAlgorithm::Xxh3)) => [MhlAlgorithm::Xxh3].into_iter().collect(),
        _ => {
            // SHA-256 is not an ASC MHL 2.0 hash element; recompute in the two
            // most widely accepted formats in one read pass.
            warnings.push(
                "快照使用 SHA-256；ASC MHL 不支持 SHA-256，已重新读取文件并记录 MD5 与 XXH64。"
                    .to_string(),
            );
            [MhlAlgorithm::Md5, MhlAlgorithm::Xxh64]
                .into_iter()
                .collect()
        }
    };

    let total_bytes: u64 = manifest.files.iter().map(|file| file.size).sum();
    let tracker = VerifyTracker::new(
        request.job_id.clone(),
        manifest.files.len() as u64,
        total_bytes,
    );
    tracker.emit(&emit, "preparing", "", "正在准备 ASC MHL 导出", true);

    let mut files: Vec<HashedFile> = Vec::with_capacity(manifest.files.len());
    let mut size_mismatches = 0_usize;
    for file in &manifest.files {
        if wait_while_paused(&pause, &cancel).is_err() {
            return Err("ASC MHL 导出已取消".into());
        }
        let normalized = normalized_backup_path(&file.backup_path);
        let relative = validate_backup_path(&normalized)
            .map_err(|error| format!("快照清单包含不安全路径 {normalized}：{error}"))?;
        let absolute = snapshot_dir.join(relative);
        tracker.emit(
            &emit,
            "hashing",
            &normalized,
            "正在计算 ASC MHL 指纹",
            false,
        );
        let mut hasher = MultiHasher::new(&algorithms);
        let mut actual_size = 0_u64;
        stream_file(
            &absolute,
            Some(&cancel),
            Some(&pause),
            |read| {
                actual_size += read;
                tracker.add_in_flight(read);
                tracker.emit(
                    &emit,
                    "hashing",
                    &normalized,
                    "正在计算 ASC MHL 指纹",
                    false,
                );
            },
            |bytes| hasher.update(bytes),
        )
        .map_err(|error| {
            if cancel.load(Ordering::Relaxed) {
                "ASC MHL 导出已取消".to_string()
            } else {
                format!("读取 {} 失败：{error}", absolute.display())
            }
        })?;
        let digests = hasher.finish();
        tracker.reset_in_flight();
        tracker.record_file(actual_size, true);
        if actual_size != file.size {
            size_mismatches += 1;
            if size_mismatches <= 10 {
                warnings.push(format!(
                    "{} 的实际大小与快照清单记录不一致（清单 {} 字节，实际 {} 字节）。",
                    normalized, file.size, actual_size
                ));
            }
        }
        tracker.emit(
            &emit,
            "hashing",
            &normalized,
            "正在计算 ASC MHL 指纹",
            false,
        );
        files.push((normalized, actual_size, file.modified_unix_ms, digests));
    }
    if size_mismatches > 10 {
        warnings.push(format!(
            "另有 {} 个文件的实际大小与快照清单记录不一致。",
            size_mismatches - 10
        ));
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("ASC MHL 导出已取消".into());
    }

    let mhl_dir = snapshot_dir.join(MHL_DIR);
    fs::create_dir_all(&mhl_dir)
        .map_err(|error| format!("无法创建 {}：{error}", mhl_dir.display()))?;
    let (reference, mut reference_warnings) = load_reference_hashes(&mhl_dir);
    warnings.append(&mut reference_warnings);

    let mut verified_actions = 0_u64;
    let mut failed_actions = 0_u64;
    let mut entries: Vec<ExportEntry> = Vec::with_capacity(files.len());
    for (path, size, modified_unix_ms, digests) in files {
        let mut actions = BTreeMap::new();
        let mut include_in_directories = true;
        for algorithm in &algorithms {
            let Some(digest) = digests.get(algorithm) else {
                include_in_directories = false;
                continue;
            };
            let action = match reference.get(&path).and_then(|map| map.get(algorithm)) {
                Some(previous) if digests_equal(*algorithm, previous, digest) => "verified",
                Some(_) => "failed",
                None => "original",
            };
            if action == "verified" {
                verified_actions += 1;
            } else if action == "failed" {
                failed_actions += 1;
                include_in_directories = false;
            }
            actions.insert(*algorithm, action);
        }
        entries.push(ExportEntry {
            path,
            size,
            modified: modified_timestamp(modified_unix_ms),
            digests,
            actions,
            include_in_directories,
        });
    }

    let mut root_node = ExportDirNode::default();
    for entry in &entries {
        if !entry.include_in_directories {
            continue;
        }
        let mut parts: Vec<&str> = entry
            .path
            .split('/')
            .filter(|part| !part.is_empty())
            .collect();
        let Some(file_name) = parts.pop() else {
            continue;
        };
        let mut node = &mut root_node;
        for part in parts {
            node = node.dirs.entry(part.to_string()).or_default();
        }
        node.files
            .push((file_name.to_string(), entry.digests.clone()));
    }
    let directory_digests = compute_export_dir(&root_node, &algorithms);

    let creation = now_timestamp();
    let chain_path = mhl_dir.join(CHAIN_FILE);
    let mut chain_entries = if chain_path.is_file() {
        // Never rewrite a chain we could not parse: doing so would silently
        // drop earlier delivery generations.
        read_chain(&chain_path).map_err(|error| {
            format!("无法读取已有的 {CHAIN_FILE}，为避免破坏交付链已停止导出：{error}")
        })?
    } else {
        Vec::new()
    };
    let sequence = next_sequence(&chain_entries, &mhl_dir);
    let job = sanitize_job_name(
        snapshot_dir
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_default()
            .as_str(),
    );
    let stamp = Utc::now().format("%Y-%m-%d_%H%M%S");
    let mhl_name = format!("{sequence:04}_{job}_{stamp}Z.mhl");
    let mhl_path = mhl_dir.join(&mhl_name);

    let mut xml = String::with_capacity(64 * 1024);
    xml.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    xml.push_str(&format!(
        "<hashlist version=\"2.0\" xmlns=\"{MHL_NAMESPACE}\">\n"
    ));
    xml.push_str("  <creatorinfo>\n");
    xml.push_str(&format!("    <creationdate>{creation}</creationdate>\n"));
    xml.push_str(&format!(
        "    <hostname>{}</hostname>\n",
        xml_text(&hostname())
    ));
    xml.push_str(&format!(
        "    <tool version=\"{}\">Lattice Backup</tool>\n",
        env!("CARGO_PKG_VERSION")
    ));
    xml.push_str(&format!("    <comment>Job: {}</comment>\n", xml_text(&job)));
    xml.push_str("  </creatorinfo>\n");
    xml.push_str("  <processinfo>\n");
    xml.push_str("    <process>in-place</process>\n");
    xml.push_str("    <roothash>\n");
    xml.push_str("      <content>\n");
    for (algorithm, digest) in &directory_digests {
        xml.push_str(&format!(
            "        <{} hashdate=\"{}\">{}</{}>\n",
            algorithm.element(),
            creation,
            digest.content,
            algorithm.element()
        ));
    }
    xml.push_str("      </content>\n");
    xml.push_str("      <structure>\n");
    for (algorithm, digest) in &directory_digests {
        xml.push_str(&format!(
            "        <{} hashdate=\"{}\">{}</{}>\n",
            algorithm.element(),
            creation,
            digest.structure,
            algorithm.element()
        ));
    }
    xml.push_str("      </structure>\n");
    xml.push_str("    </roothash>\n");
    xml.push_str("    <ignore>\n");
    for pattern in IGNORE_PATTERNS {
        xml.push_str(&format!("      <pattern>{}</pattern>\n", xml_text(pattern)));
    }
    xml.push_str("    </ignore>\n");
    xml.push_str("  </processinfo>\n");
    xml.push_str("  <hashes>\n");
    for entry in &entries {
        xml.push_str("    <hash>\n");
        let modified = entry
            .modified
            .as_ref()
            .map(|value| format!(" lastmodificationdate=\"{value}\""))
            .unwrap_or_default();
        xml.push_str(&format!(
            "      <path size=\"{}\"{}>{}</path>\n",
            entry.size,
            modified,
            xml_text(&entry.path)
        ));
        for algorithm in &algorithms {
            if let Some(digest) = entry.digests.get(algorithm) {
                let action = entry.actions.get(algorithm).copied().unwrap_or("original");
                xml.push_str(&format!(
                    "      <{} action=\"{}\" hashdate=\"{}\">{}</{}>\n",
                    algorithm.element(),
                    action,
                    creation,
                    digest,
                    algorithm.element()
                ));
            }
        }
        xml.push_str("    </hash>\n");
    }
    let mut directories: Vec<(String, BTreeMap<MhlAlgorithm, DirDigest>)> = Vec::new();
    collect_export_directories(&root_node, &algorithms, "", &mut directories);
    directories.sort_by(|left, right| left.0.cmp(&right.0));
    for (path, digests) in directories {
        xml.push_str("    <directoryhash>\n");
        xml.push_str(&format!("      <path>{}</path>\n", xml_text(&path)));
        xml.push_str("      <content>\n");
        for (algorithm, digest) in &digests {
            xml.push_str(&format!(
                "        <{} hashdate=\"{}\">{}</{}>\n",
                algorithm.element(),
                creation,
                digest.content,
                algorithm.element()
            ));
        }
        xml.push_str("      </content>\n");
        xml.push_str("      <structure>\n");
        for (algorithm, digest) in &digests {
            xml.push_str(&format!(
                "        <{} hashdate=\"{}\">{}</{}>\n",
                algorithm.element(),
                creation,
                digest.structure,
                algorithm.element()
            ));
        }
        xml.push_str("      </structure>\n");
        xml.push_str("    </directoryhash>\n");
    }
    xml.push_str("  </hashes>\n");
    xml.push_str("</hashlist>\n");

    let mhl_bytes = xml.into_bytes();
    if cancel.load(Ordering::Relaxed) {
        return Err("ASC MHL 导出已取消".into());
    }
    write_atomic(&mhl_path, &mhl_bytes)?;

    let c4 = hash_bytes(MhlAlgorithm::C4, &mhl_bytes);
    chain_entries.push(ChainEntry {
        sequence,
        path: mhl_name,
        c4,
    });
    write_atomic(&chain_path, render_chain(&chain_entries).as_bytes())?;

    let elapsed_ms = started.elapsed().as_millis();
    let exported_bytes: u64 = entries.iter().map(|entry| entry.size).sum();
    tracker.emit(&emit, "complete", "", "ASC MHL 导出完成", true);
    Ok(MhlExportResult {
        mhl_path: mhl_path.display().to_string(),
        chain_path: chain_path.display().to_string(),
        snapshot_id: manifest.snapshot_id,
        sequence,
        file_count: entries.len(),
        total_bytes: exported_bytes,
        algorithms: algorithms.iter().map(|a| a.display().to_string()).collect(),
        rehashed_files: entries.len(),
        rehashed_bytes: exported_bytes,
        verified_actions,
        failed_actions,
        elapsed_ms,
        warnings,
    })
}

fn collect_export_directories(
    node: &ExportDirNode,
    algorithms: &BTreeSet<MhlAlgorithm>,
    prefix: &str,
    out: &mut Vec<(String, BTreeMap<MhlAlgorithm, DirDigest>)>,
) {
    for (name, child) in &node.dirs {
        let path = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix}/{name}")
        };
        out.push((path.clone(), compute_export_dir(child, algorithms)));
        collect_export_directories(child, algorithms, &path, out);
    }
}

#[derive(Debug, Default)]
struct ParsedHash {
    size: Option<u64>,
    digests: BTreeMap<MhlAlgorithm, (String, String)>,
}

#[derive(Debug, Default)]
struct ParsedDirectoryHash {
    path: String,
    content: BTreeMap<MhlAlgorithm, String>,
    structure: BTreeMap<MhlAlgorithm, String>,
}

#[derive(Debug, Default)]
struct ParsedMhl {
    files: Vec<(String, ParsedHash)>,
    directories: Vec<ParsedDirectoryHash>,
    root_content: BTreeMap<MhlAlgorithm, String>,
    root_structure: BTreeMap<MhlAlgorithm, String>,
    warnings: Vec<String>,
    pending_path: Option<String>,
}

impl ParsedMhl {
    /// Digests from a previous generation that can gate `verified` actions.
    /// Entries that the earlier generation itself marked `failed` are ignored.
    fn reference_hashes(&self) -> (HashMap<String, BTreeMap<MhlAlgorithm, String>>, Vec<String>) {
        let mut map = HashMap::new();
        for (path, hash) in &self.files {
            let digests: BTreeMap<MhlAlgorithm, String> = hash
                .digests
                .iter()
                .filter(|(_, (_, action))| action != "failed")
                .map(|(algorithm, (digest, _))| (*algorithm, digest.clone()))
                .collect();
            if !digests.is_empty() {
                map.insert(path.clone(), digests);
            }
        }
        (map, self.warnings.clone())
    }
}

#[derive(Clone, Copy)]
enum TextTarget {
    Path,
    Leaf(MhlAlgorithm),
}

fn local_name(raw: &[u8]) -> String {
    let bytes = match raw.iter().position(|byte| *byte == b':') {
        Some(index) => &raw[index + 1..],
        None => raw,
    };
    String::from_utf8_lossy(bytes).to_string()
}

fn attribute_value(event: &quick_xml::events::BytesStart<'_>, key: &[u8]) -> Option<String> {
    event
        .attributes()
        .flatten()
        .find(|attribute| attribute.key.as_ref() == key)
        .and_then(|attribute| attribute.unescape_value().ok())
        .map(|value| value.into_owned())
}

fn parse_size(value: Option<String>) -> Option<u64> {
    value.and_then(|value| value.trim().parse::<u64>().ok())
}

fn parse_mhl(text: &str) -> Result<ParsedMhl, String> {
    let mut reader = Reader::from_str(text);
    reader.config_mut().trim_text(true);
    let mut parsed = ParsedMhl::default();
    let mut stack: Vec<String> = Vec::new();
    let mut current_hash: Option<ParsedHash> = None;
    let mut current_dir: Option<ParsedDirectoryHash> = None;
    let mut capture: Option<TextTarget> = None;
    let mut leaf_action = "original".to_string();
    let mut pending_size: Option<u64> = None;
    let mut buffer = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(event)) => {
                let name = local_name(event.name().as_ref());
                buffer.clear();
                capture = match name.as_str() {
                    "hash" => {
                        current_hash = Some(ParsedHash::default());
                        None
                    }
                    "directoryhash" => {
                        current_dir = Some(ParsedDirectoryHash::default());
                        None
                    }
                    "path" => {
                        pending_size = parse_size(attribute_value(&event, b"size"));
                        Some(TextTarget::Path)
                    }
                    leaf => match MhlAlgorithm::from_element(leaf) {
                        Some(algorithm) => {
                            leaf_action = attribute_value(&event, b"action")
                                .unwrap_or_else(|| "original".into());
                            Some(TextTarget::Leaf(algorithm))
                        }
                        None => None,
                    },
                };
                stack.push(name);
            }
            Ok(Event::Text(event)) => {
                if capture.is_some() {
                    if let Ok(value) = event.unescape() {
                        buffer.push_str(value.as_ref());
                    }
                }
            }
            Ok(Event::CData(event)) => {
                if capture.is_some() {
                    buffer.push_str(&String::from_utf8_lossy(event.as_ref()));
                }
            }
            Ok(Event::End(event)) => {
                let name = local_name(event.name().as_ref());
                stack.pop();
                match capture.take() {
                    Some(TextTarget::Path) => {
                        let value = buffer.trim().to_string();
                        if let Some(hash) = current_hash.as_mut() {
                            hash.size = pending_size.take();
                            if value.is_empty() {
                                parsed
                                    .warnings
                                    .push("ASC MHL 中存在空文件路径，已忽略。".into());
                                current_hash = None;
                            } else {
                                parsed.pending_path = Some(value);
                            }
                        } else if let Some(dir) = current_dir.as_mut() {
                            dir.path = value;
                        }
                        pending_size = None;
                    }
                    Some(TextTarget::Leaf(algorithm)) => {
                        let digest = buffer.trim().to_string();
                        if digest.is_empty() {
                            parsed.warnings.push(format!(
                                "ASC MHL 中 {} 哈希为空，已忽略。",
                                algorithm.display()
                            ));
                        } else if stack.iter().any(|name| name == "roothash") {
                            let target = if stack.iter().any(|name| name == "structure") {
                                &mut parsed.root_structure
                            } else {
                                &mut parsed.root_content
                            };
                            target.insert(algorithm, digest);
                        } else if let Some(dir) = current_dir.as_mut() {
                            let target = if stack.iter().any(|name| name == "structure") {
                                &mut dir.structure
                            } else {
                                &mut dir.content
                            };
                            target.insert(algorithm, digest);
                        } else if let Some(hash) = current_hash.as_mut() {
                            hash.digests
                                .insert(algorithm, (digest, leaf_action.clone()));
                        }
                    }
                    None => {}
                }
                buffer.clear();
                match name.as_str() {
                    "hash" => {
                        if let Some(hash) = current_hash.take() {
                            if let Some(path) = parsed.pending_path.take() {
                                parsed.files.push((path, hash));
                            }
                        }
                    }
                    "directoryhash" => {
                        if let Some(dir) = current_dir.take() {
                            if dir.path.is_empty() {
                                parsed
                                    .warnings
                                    .push("ASC MHL 中存在缺少路径的目录哈希，已忽略。".into());
                            } else if dir.content.is_empty() && dir.structure.is_empty() {
                                parsed
                                    .warnings
                                    .push(format!("目录 {} 没有可用哈希，已忽略。", dir.path));
                            } else {
                                parsed.directories.push(dir);
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => {
                if !stack.is_empty() {
                    return Err("ASC MHL 在元素未闭合时结束，文件可能被截断".into());
                }
                break;
            }
            Ok(_) => {}
            Err(error) => return Err(format!("解析 ASC MHL 失败：{error}")),
        }
    }
    if parsed.files.is_empty() {
        return Err("ASC MHL 中没有可校验的文件哈希".into());
    }
    Ok(parsed)
}

fn resolve_mhl_path(input: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(input);
    if path.is_file() {
        return Ok(path);
    }
    if path.is_dir() {
        let dir = if path.join(MHL_DIR).is_dir() {
            path.join(MHL_DIR)
        } else {
            path
        };
        return latest_generation(&dir)
            .ok_or_else(|| format!("{} 中没有找到 ASC MHL 生成文件", dir.display()));
    }
    Err(format!("ASC MHL 路径不存在：{}", path.display()))
}

fn resolve_root(mhl_path: &Path, requested: Option<&str>) -> Result<PathBuf, String> {
    if let Some(root) = requested.map(str::trim).filter(|value| !value.is_empty()) {
        let root = PathBuf::from(root);
        if root.is_dir() {
            return Ok(root);
        }
        return Err(format!("素材目录不存在：{}", root.display()));
    }
    let parent = mhl_path
        .parent()
        .ok_or_else(|| "ASC MHL 缺少所在目录".to_string())?;
    let is_mhl_dir = parent
        .file_name()
        .map(|name| name.eq_ignore_ascii_case(MHL_DIR))
        .unwrap_or(false);
    let root = if is_mhl_dir {
        parent
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| parent.to_path_buf())
    } else {
        parent.to_path_buf()
    };
    if root.is_dir() {
        Ok(root)
    } else {
        Err(format!("ASC MHL 所在的素材目录不存在：{}", root.display()))
    }
}

fn chain_c4_warning(mhl_path: &Path, mhl_bytes: &[u8]) -> Option<String> {
    let dir = mhl_path.parent()?;
    let chain_path = dir.join(CHAIN_FILE);
    if !chain_path.is_file() {
        return None;
    }
    let entries = read_chain(&chain_path).ok()?;
    let name = mhl_path.file_name()?.to_string_lossy().to_string();
    let entry = entries.iter().find(|entry| entry.path == name)?;
    let c4 = hash_bytes(MhlAlgorithm::C4, mhl_bytes);
    if entry.c4 == c4 {
        None
    } else {
        Some(format!(
            "{CHAIN_FILE} 记录的 C4 与 {name} 实际内容不一致，清单可能在生成后被修改。"
        ))
    }
}

fn build_tree_for(files: &[(String, ParsedHash)], algorithm: MhlAlgorithm) -> ExportDirNode {
    let mut root = ExportDirNode::default();
    for (path, hash) in files {
        let Some((digest, action)) = hash.digests.get(&algorithm) else {
            continue;
        };
        if action == "failed" {
            continue;
        }
        let mut parts: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
        let Some(file_name) = parts.pop() else {
            continue;
        };
        let mut node = &mut root;
        for part in parts {
            node = node.dirs.entry(part.to_string()).or_default();
        }
        let mut digests = BTreeMap::new();
        digests.insert(algorithm, digest.clone());
        node.files.push((file_name.to_string(), digests));
    }
    root
}

fn push_verify_issue(
    issues: &mut Vec<VerifyIssue>,
    truncated: &mut bool,
    path: &str,
    kind: &str,
    detail: String,
) {
    if issues.len() >= MAX_VERIFY_ISSUES {
        *truncated = true;
        return;
    }
    issues.push(VerifyIssue {
        backup_path: path.to_string(),
        kind: kind.to_string(),
        detail,
    });
}

enum MhlVerifyOutcome {
    Cancelled,
    Issue {
        kind: &'static str,
        detail: String,
        size: u64,
    },
}

fn verify_one_mhl_file(
    root: &Path,
    path: &str,
    hash: &ParsedHash,
    cancel: &Arc<AtomicBool>,
    pause: &Arc<AtomicBool>,
    emit: &VerifyEmit,
    tracker: &VerifyTracker,
) -> Result<u64, MhlVerifyOutcome> {
    let declared_size = hash.size.unwrap_or(0);
    let relative = validate_backup_path(path).map_err(|error| MhlVerifyOutcome::Issue {
        kind: "unsafePath",
        detail: error,
        size: declared_size,
    })?;
    let absolute = root.join(relative);
    let metadata = match fs::metadata(&absolute) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(MhlVerifyOutcome::Issue {
                kind: "missing",
                detail: "文件不存在".into(),
                size: declared_size,
            });
        }
        Err(error) => {
            return Err(MhlVerifyOutcome::Issue {
                kind: "unreadable",
                detail: error.to_string(),
                size: declared_size,
            });
        }
    };
    if !metadata.is_file() {
        return Err(MhlVerifyOutcome::Issue {
            kind: "unreadable",
            detail: "不是普通文件".into(),
            size: declared_size,
        });
    }
    let actual_size = metadata.len();
    if let Some(expected) = hash.size {
        if expected != actual_size {
            return Err(MhlVerifyOutcome::Issue {
                kind: "sizeMismatch",
                detail: format!("清单 {expected} 字节，实际 {actual_size} 字节"),
                size: expected,
            });
        }
    }
    if hash.digests.is_empty() {
        return Err(MhlVerifyOutcome::Issue {
            kind: "unsupportedHash",
            detail: "清单没有受支持的哈希算法".into(),
            size: actual_size,
        });
    }
    let algorithms: BTreeSet<MhlAlgorithm> = hash.digests.keys().copied().collect();
    let mut hasher = MultiHasher::new(&algorithms);
    let result = stream_file(
        &absolute,
        Some(cancel),
        Some(pause),
        |read| {
            tracker.add_in_flight(read);
            tracker.emit(emit, "verifying", path, "正在校验 ASC MHL 文件", false);
        },
        |bytes| hasher.update(bytes),
    );
    tracker.reset_in_flight();
    if let Err(error) = result {
        if cancel.load(Ordering::Relaxed) {
            return Err(MhlVerifyOutcome::Cancelled);
        }
        return Err(MhlVerifyOutcome::Issue {
            kind: "unreadable",
            detail: error,
            size: actual_size,
        });
    }
    let actual = hasher.finish();
    for (algorithm, (expected, _action)) in &hash.digests {
        if let Some(actual_digest) = actual.get(algorithm) {
            if !digests_equal(*algorithm, expected, actual_digest) {
                return Err(MhlVerifyOutcome::Issue {
                    kind: "hashMismatch",
                    detail: format!("{} 哈希不匹配", algorithm.display()),
                    size: actual_size,
                });
            }
        }
    }
    Ok(actual_size)
}

pub fn run_mhl_verify(
    request: &MhlVerifyRequest,
    cancel: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    emit: VerifyEmit,
) -> Result<MhlVerifySummary, String> {
    let started = Instant::now();
    let started_at = now_timestamp();
    let mhl_path = resolve_mhl_path(&request.mhl_path)?;
    let mhl_bytes = fs::read(&mhl_path).map_err(|error| format!("读取 ASC MHL 失败：{error}"))?;
    let text = String::from_utf8(mhl_bytes.clone())
        .map_err(|_| "ASC MHL 不是有效的 UTF-8 文本".to_string())?;
    let parsed = parse_mhl(&text)?;
    let root = resolve_root(&mhl_path, request.root_path.as_deref())?;
    let mut warnings = parsed.warnings.clone();
    if let Some(warning) = chain_c4_warning(&mhl_path, &mhl_bytes) {
        warnings.push(warning);
    }

    let total_files = parsed.files.len() as u64;
    let total_bytes: u64 = parsed
        .files
        .iter()
        .map(|(_, hash)| hash.size.unwrap_or(0))
        .sum();
    let mut file_algorithms: BTreeSet<MhlAlgorithm> = BTreeSet::new();
    for (_, hash) in &parsed.files {
        file_algorithms.extend(hash.digests.keys().copied());
    }
    let tracker = VerifyTracker::new(request.job_id.clone(), total_files, total_bytes);
    tracker.emit(
        &emit,
        "preparing",
        "",
        &format!("准备校验 ASC MHL（{total_files} 个文件）"),
        true,
    );

    let mut issues = Vec::new();
    let mut issues_truncated = false;
    let mut checked_files = 0_u64;
    let mut checked_bytes = 0_u64;
    let mut cancelled = false;
    for (path, hash) in &parsed.files {
        if wait_while_paused(&pause, &cancel).is_err() {
            cancelled = true;
            break;
        }
        tracker.emit(&emit, "verifying", path, "正在校验 ASC MHL 文件", false);
        let normalized = normalized_backup_path(path);
        match verify_one_mhl_file(&root, &normalized, hash, &cancel, &pause, &emit, &tracker) {
            Ok(size) => {
                checked_files += 1;
                checked_bytes += size;
                tracker.record_file(size, true);
            }
            Err(MhlVerifyOutcome::Cancelled) => {
                cancelled = true;
                break;
            }
            Err(MhlVerifyOutcome::Issue { kind, detail, size }) => {
                checked_files += 1;
                checked_bytes += size;
                tracker.record_file(size, false);
                push_verify_issue(
                    &mut issues,
                    &mut issues_truncated,
                    &normalized,
                    kind,
                    detail,
                );
            }
        }
        tracker.emit(
            &emit,
            "verifying",
            &normalized,
            "正在校验 ASC MHL 文件",
            false,
        );
    }
    if cancel.load(Ordering::Relaxed) {
        cancelled = true;
    }

    let mut declared_algorithms: BTreeSet<MhlAlgorithm> = BTreeSet::new();
    for dir in &parsed.directories {
        declared_algorithms.extend(dir.content.keys().copied());
        declared_algorithms.extend(dir.structure.keys().copied());
    }
    declared_algorithms.extend(parsed.root_content.keys().copied());
    declared_algorithms.extend(parsed.root_structure.keys().copied());

    let mut computed_root: BTreeMap<MhlAlgorithm, DirDigest> = BTreeMap::new();
    let mut computed_dirs: HashMap<String, BTreeMap<MhlAlgorithm, DirDigest>> = HashMap::new();
    for algorithm in &declared_algorithms {
        let node = build_tree_for(&parsed.files, *algorithm);
        let single: BTreeSet<MhlAlgorithm> = [*algorithm].into_iter().collect();
        if let Some(digest) = compute_export_dir(&node, &single).get(algorithm) {
            computed_root.insert(*algorithm, digest.clone());
        }
        let mut list = Vec::new();
        collect_export_directories(&node, &single, "", &mut list);
        for (path, digests) in list {
            if let Some(digest) = digests.get(algorithm) {
                computed_dirs
                    .entry(path)
                    .or_default()
                    .insert(*algorithm, digest.clone());
            }
        }
    }

    let mut directory_hashes_checked = 0_u64;
    let mut directory_hashes_failed = 0_u64;
    let mut directories: Vec<&ParsedDirectoryHash> = parsed.directories.iter().collect();
    directories.sort_by(|left, right| left.path.cmp(&right.path));
    let mut failed_directories: Vec<String> = Vec::new();
    for dir in directories {
        if cancelled {
            break;
        }
        let skipped = failed_directories
            .iter()
            .any(|failed| dir.path == *failed || dir.path.starts_with(&format!("{failed}/")));
        if skipped {
            continue;
        }
        let empty = BTreeMap::new();
        let computed = computed_dirs.get(&dir.path).unwrap_or(&empty);
        let mut failed_here = false;
        let mut algorithms: BTreeSet<MhlAlgorithm> = BTreeSet::new();
        algorithms.extend(dir.content.keys().copied());
        algorithms.extend(dir.structure.keys().copied());
        for algorithm in algorithms {
            directory_hashes_checked += 1;
            let mut failed = false;
            if let Some(expected) = dir.content.get(&algorithm) {
                match computed.get(&algorithm) {
                    Some(digest) if digests_equal(algorithm, expected, &digest.content) => {}
                    _ => {
                        failed = true;
                        push_verify_issue(
                            &mut issues,
                            &mut issues_truncated,
                            &dir.path,
                            "contentMismatch",
                            format!("{} 目录内容哈希不匹配", algorithm.display()),
                        );
                    }
                }
            }
            if let Some(expected) = dir.structure.get(&algorithm) {
                match computed.get(&algorithm) {
                    Some(digest) if digests_equal(algorithm, expected, &digest.structure) => {}
                    _ => {
                        failed = true;
                        push_verify_issue(
                            &mut issues,
                            &mut issues_truncated,
                            &dir.path,
                            "structureMismatch",
                            format!("{} 目录结构哈希不匹配", algorithm.display()),
                        );
                    }
                }
            }
            if failed {
                failed_here = true;
                directory_hashes_failed += 1;
            }
        }
        if failed_here {
            failed_directories.push(dir.path.clone());
        }
    }

    let mut root_algorithms: BTreeSet<MhlAlgorithm> = BTreeSet::new();
    root_algorithms.extend(parsed.root_content.keys().copied());
    root_algorithms.extend(parsed.root_structure.keys().copied());
    for algorithm in root_algorithms {
        if cancelled {
            break;
        }
        directory_hashes_checked += 1;
        let mut failed = false;
        if let Some(expected) = parsed.root_content.get(&algorithm) {
            match computed_root.get(&algorithm) {
                Some(digest) if digests_equal(algorithm, expected, &digest.content) => {}
                _ => {
                    failed = true;
                    push_verify_issue(
                        &mut issues,
                        &mut issues_truncated,
                        ".",
                        "contentMismatch",
                        format!("{} 根目录内容哈希不匹配", algorithm.display()),
                    );
                }
            }
        }
        if let Some(expected) = parsed.root_structure.get(&algorithm) {
            match computed_root.get(&algorithm) {
                Some(digest) if digests_equal(algorithm, expected, &digest.structure) => {}
                _ => {
                    failed = true;
                    push_verify_issue(
                        &mut issues,
                        &mut issues_truncated,
                        ".",
                        "structureMismatch",
                        format!("{} 根目录结构哈希不匹配", algorithm.display()),
                    );
                }
            }
        }
        if failed {
            directory_hashes_failed += 1;
        }
    }

    let status = if cancelled {
        "cancelled"
    } else if issues.is_empty() {
        "completed"
    } else {
        "completedWithWarnings"
    };
    let finished_at = now_timestamp();
    let elapsed_ms = started.elapsed().as_millis();
    tracker.emit(
        &emit,
        if cancelled { "cancelled" } else { "complete" },
        "",
        if cancelled {
            "ASC MHL 校验已取消"
        } else {
            "ASC MHL 校验完成"
        },
        true,
    );
    let mut algorithms: Vec<MhlAlgorithm> = file_algorithms.into_iter().collect();
    algorithms.sort_by_key(|algorithm| algorithm.schema_rank());
    Ok(MhlVerifySummary {
        job_id: request.job_id.clone(),
        status: status.to_string(),
        mhl_path: mhl_path.display().to_string(),
        root_path: root.display().to_string(),
        started_at,
        finished_at,
        elapsed_ms,
        total_files,
        total_bytes,
        checked_files,
        checked_bytes,
        verified_files: tracker.verified_file_count(),
        failed_files: tracker.failed_file_count(),
        algorithms: algorithms
            .iter()
            .map(|algorithm| algorithm.display().to_string())
            .collect(),
        directory_hashes_checked,
        directory_hashes_failed,
        issues,
        issues_truncated,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::snapshots::{SnapshotFile, SnapshotRoot};
    use std::sync::Arc;
    use tempfile::tempdir;

    // Vectors produced with the official ascmhl 1.2 reference implementation
    // (`DirectoryHashContext` and the C4 hasher in ascmhl/hasher.py).
    const C4_HELLO_WORLD: &str = "c41yP4cqy7jmaRDzC2bmcGNZkuQb3VdftMk6YH7ynQ2Qw4zktKsyA9fk52xghNQNAdkpF9iFmFkKh2bNVG4kDWhsok";
    const MD5_A: &str = "74b87337454200d4d33f80c4663dc5e5";
    const MD5_B: &str = "65ba841e01d6db7733e90a5b7f9e6f80";
    const MD5_C: &str = "41fcba09f2bdcdf315ba4119dc7978dd";
    const MD5_NESTED_CONTENT: &str = "0afa6a43a8689d43dd462327ebde2a1d";
    const MD5_NESTED_STRUCTURE: &str = "1cee134b8bd9cd51ff45541c6fd6aecb";
    const MD5_SUB_CONTENT: &str = "3ab3dbca2de25139f02f126ce62b6c98";
    const MD5_SUB_STRUCTURE: &str = "8296b3348cf7ea19219660241e27885f";
    const MD5_ROOT_CONTENT: &str = "b22e2fb70504b2e4f545331963f9cc4e";
    const MD5_ROOT_STRUCTURE: &str = "ab038c0512cad3d5f3e25edbd84e19cc";
    const XXH64_A: &str = "42a70d1abf84bf32";
    const XXH64_B: &str = "7e5beccf79929533";
    const XXH64_C: &str = "dfa5aa27b7278aad";
    const XXH64_NESTED_CONTENT: &str = "4e2b0efc9996b3c5";
    const XXH64_NESTED_STRUCTURE: &str = "23915bedd0ae5872";
    const XXH64_SUB_CONTENT: &str = "fefe1f3652bf5f28";
    const XXH64_SUB_STRUCTURE: &str = "90e8fa4a014be414";
    const XXH64_ROOT_CONTENT: &str = "37a0b8744df2be47";
    const XXH64_ROOT_STRUCTURE: &str = "c7611795d9237001";

    fn quiet_emit() -> VerifyEmit {
        Arc::new(|_| {})
    }

    fn flags() -> (Arc<AtomicBool>, Arc<AtomicBool>) {
        (
            Arc::new(AtomicBool::new(false)),
            Arc::new(AtomicBool::new(false)),
        )
    }

    fn digest_map(algorithm: MhlAlgorithm, value: &str) -> BTreeMap<MhlAlgorithm, String> {
        let mut map = BTreeMap::new();
        map.insert(algorithm, value.to_string());
        map
    }

    #[test]
    fn c4_matches_reference_implementation() {
        assert_eq!(hash_bytes(MhlAlgorithm::C4, b"hello world"), C4_HELLO_WORLD);
        assert_eq!(C4_HELLO_WORLD.len(), 90);
        let raw = c4_to_digest(C4_HELLO_WORLD).expect("C4 must decode");
        let expected = {
            use sha2::Digest as _;
            Sha512::digest(b"hello world").to_vec()
        };
        assert_eq!(raw, expected);
        assert_eq!(c4_from_digest(&expected), C4_HELLO_WORLD);
        assert!(c4_to_digest("c4short").is_none());
    }

    fn fixture_tree(algorithm: MhlAlgorithm) -> ExportDirNode {
        let (a, b, c) = match algorithm {
            MhlAlgorithm::Md5 => (MD5_A, MD5_B, MD5_C),
            _ => (XXH64_A, XXH64_B, XXH64_C),
        };
        let mut root = ExportDirNode::default();
        root.files
            .push(("clip.mov".to_string(), digest_map(algorithm, a)));
        let mut sub = ExportDirNode::default();
        sub.files
            .push(("shot.mov".to_string(), digest_map(algorithm, b)));
        let mut nested = ExportDirNode::default();
        nested
            .files
            .push(("note.txt".to_string(), digest_map(algorithm, c)));
        sub.dirs.insert("nested".to_string(), nested);
        root.dirs.insert("sub".to_string(), sub);
        root
    }

    #[test]
    fn appendix_g_matches_reference_implementation() {
        for (algorithm, values) in [
            (
                MhlAlgorithm::Md5,
                [
                    MD5_NESTED_CONTENT,
                    MD5_NESTED_STRUCTURE,
                    MD5_SUB_CONTENT,
                    MD5_SUB_STRUCTURE,
                    MD5_ROOT_CONTENT,
                    MD5_ROOT_STRUCTURE,
                ],
            ),
            (
                MhlAlgorithm::Xxh64,
                [
                    XXH64_NESTED_CONTENT,
                    XXH64_NESTED_STRUCTURE,
                    XXH64_SUB_CONTENT,
                    XXH64_SUB_STRUCTURE,
                    XXH64_ROOT_CONTENT,
                    XXH64_ROOT_STRUCTURE,
                ],
            ),
        ] {
            let root = fixture_tree(algorithm);
            let single: BTreeSet<MhlAlgorithm> = [algorithm].into_iter().collect();
            let sub = compute_export_dir(&root.dirs["sub"], &single);
            let nested = compute_export_dir(&root.dirs["sub"].dirs["nested"], &single);
            let root_digest = compute_export_dir(&root, &single);
            assert_eq!(
                nested[&algorithm].content, values[0],
                "{algorithm:?} nested content"
            );
            assert_eq!(
                nested[&algorithm].structure, values[1],
                "{algorithm:?} nested structure"
            );
            assert_eq!(
                sub[&algorithm].content, values[2],
                "{algorithm:?} sub content"
            );
            assert_eq!(
                sub[&algorithm].structure, values[3],
                "{algorithm:?} sub structure"
            );
            assert_eq!(
                root_digest[&algorithm].content, values[4],
                "{algorithm:?} root content"
            );
            assert_eq!(
                root_digest[&algorithm].structure, values[5],
                "{algorithm:?} root structure"
            );
        }
    }

    #[test]
    fn hash_of_hash_list_handles_empty_and_unsorted_input() {
        let sorted = hash_of_hash_list(MhlAlgorithm::Md5, &[MD5_B.to_string(), MD5_A.to_string()]);
        let other = hash_of_hash_list(MhlAlgorithm::Md5, &[MD5_A.to_string(), MD5_B.to_string()]);
        assert_eq!(sorted, other);
        let empty = hash_of_hash_list(MhlAlgorithm::Md5, &[]).unwrap();
        assert_eq!(empty, hash_bytes(MhlAlgorithm::Md5, &[]));
    }

    fn write_fixture_snapshot(root: &Path) -> PathBuf {
        let snapshot = root.join("2026-12-13_120000-snapshot");
        fs::create_dir_all(snapshot.join("sub/nested")).unwrap();
        let files = [
            ("clip.mov", b"aaaa".as_slice()),
            ("sub/shot.mov", b"bbbb".as_slice()),
            ("sub/nested/note.txt", b"cccc".as_slice()),
        ];
        let mut manifest_files = Vec::new();
        for (path, content) in files {
            let absolute = snapshot.join(path);
            fs::write(&absolute, content).unwrap();
            use sha2::Digest as _;
            let hash = sha2::Sha256::digest(content)
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>();
            manifest_files.push(SnapshotFile {
                source_root: "C:\\media".into(),
                source_label: "media".into(),
                source_path: format!("C:\\media\\{path}"),
                backup_path: path.to_string(),
                size: content.len() as u64,
                hash,
                modified_unix_ms: None,
                media: None,
            });
        }
        let manifest = SnapshotManifest {
            version: 1,
            snapshot_id: "snapshot-1".into(),
            report_id: "report-1".into(),
            scope_id: "scope-1".into(),
            created_at: "2026-12-13T12:00:00Z".into(),
            complete: true,
            source_roots: vec![SnapshotRoot {
                path: "C:\\media".into(),
                label: "media".into(),
            }],
            files: manifest_files,
        };
        let manifest_path = snapshot.join(".lattice-snapshot.json");
        fs::write(&manifest_path, serde_json::to_vec(&manifest).unwrap()).unwrap();
        manifest_path
    }

    fn export(snapshot_manifest: &Path, job_id: &str) -> MhlExportResult {
        let (cancel, pause) = flags();
        export_mhl(
            &MhlExportRequest {
                job_id: job_id.into(),
                snapshot_manifest_path: snapshot_manifest.display().to_string(),
            },
            cancel,
            pause,
            quiet_emit(),
        )
        .expect("export must succeed")
    }

    fn verify(mhl_path: &str, root: Option<&str>, job_id: &str) -> MhlVerifySummary {
        let (cancel, pause) = flags();
        run_mhl_verify(
            &MhlVerifyRequest {
                job_id: job_id.into(),
                mhl_path: mhl_path.into(),
                root_path: root.map(str::to_string),
            },
            cancel,
            pause,
            quiet_emit(),
        )
        .expect("verify must succeed")
    }

    #[test]
    fn export_and_verify_roundtrip() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");

        assert_eq!(result.sequence, 1);
        assert_eq!(result.file_count, 3);
        assert_eq!(result.total_bytes, 12);
        assert_eq!(result.algorithms, vec!["MD5", "XXH64"]);
        assert!(result
            .warnings
            .iter()
            .any(|warning| warning.contains("SHA-256")));
        let mhl_text = fs::read_to_string(&result.mhl_path).unwrap();
        assert!(mhl_text.contains("urn:ASC:MHL:v2.0"));
        assert!(mhl_text.contains("<process>in-place</process>"));
        assert!(mhl_text.contains("<directoryhash>"));
        assert!(mhl_text.contains("<roothash>"));
        assert!(mhl_text.contains("action=\"original\""));

        let chain = read_chain(Path::new(&result.chain_path)).unwrap();
        assert_eq!(chain.len(), 1);
        assert_eq!(chain[0].sequence, 1);
        assert!(chain[0].c4.starts_with("c4"));
        assert_eq!(
            chain[0].c4,
            hash_bytes(MhlAlgorithm::C4, mhl_text.as_bytes())
        );

        let summary = verify(&result.mhl_path, None, "verify-1");
        assert_eq!(summary.status, "completed", "{:?}", summary.issues);
        assert_eq!(summary.checked_files, 3);
        assert_eq!(summary.verified_files, 3);
        assert_eq!(summary.failed_files, 0);
        assert_eq!(summary.directory_hashes_checked, 6);
        assert_eq!(summary.directory_hashes_failed, 0);
        assert_eq!(summary.algorithms, vec!["MD5", "XXH64"]);
        assert!(summary.issues.is_empty());
    }

    #[test]
    fn tampered_file_is_reported() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        fs::write(
            temp.path().join("2026-12-13_120000-snapshot/sub/shot.mov"),
            b"BBBB",
        )
        .unwrap();

        let summary = verify(&result.mhl_path, None, "verify-1");
        assert_eq!(summary.status, "completedWithWarnings");
        assert_eq!(summary.failed_files, 1);
        assert_eq!(summary.verified_files, 2);
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "hashMismatch" && issue.backup_path == "sub/shot.mov"));
        assert_eq!(summary.directory_hashes_failed, 0);
    }

    #[test]
    fn missing_file_is_reported() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        fs::remove_file(temp.path().join("2026-12-13_120000-snapshot/clip.mov")).unwrap();

        let summary = verify(&result.mhl_path, None, "verify-1");
        assert_eq!(summary.status, "completedWithWarnings");
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "missing" && issue.backup_path == "clip.mov"));
    }

    #[test]
    fn size_mismatch_uses_expected_detail_format() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        fs::write(
            temp.path().join("2026-12-13_120000-snapshot/sub/shot.mov"),
            b"bbbbb",
        )
        .unwrap();

        let summary = verify(&result.mhl_path, None, "verify-1");
        let issue = summary
            .issues
            .iter()
            .find(|issue| issue.kind == "sizeMismatch")
            .expect("size mismatch issue");
        assert_eq!(issue.detail, "清单 4 字节，实际 5 字节");
    }

    #[test]
    fn unsafe_paths_are_rejected() {
        let temp = tempdir().unwrap();
        let materials = temp.path().join("materials");
        fs::create_dir_all(&materials).unwrap();
        fs::write(temp.path().join("escape.txt"), b"x").unwrap();
        let mhl_path = temp.path().join("evil.mhl");
        fs::write(
            &mhl_path,
            r#"<?xml version="1.0" encoding="UTF-8"?>
<hashlist version="2.0" xmlns="urn:ASC:MHL:v2.0">
  <hashes>
    <hash>
      <path size="1">../escape.txt</path>
      <md5 action="original" hashdate="2026-12-13T12:00:00+00:00">0cc175b9c0f1b6a831c399e269772661</md5>
    </hash>
  </hashes>
</hashlist>
"#,
        )
        .unwrap();

        let summary = verify(
            mhl_path.to_str().unwrap(),
            Some(materials.to_str().unwrap()),
            "verify-1",
        );
        assert_eq!(summary.status, "completedWithWarnings");
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "unsafePath"));
    }

    #[test]
    fn second_generation_marks_unchanged_files_verified() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let first = export(&manifest, "job-1");
        let second = export(&manifest, "job-2");

        assert_eq!(second.sequence, 2);
        assert_eq!(second.verified_actions, 6);
        assert_eq!(second.failed_actions, 0);
        let chain = read_chain(Path::new(&second.chain_path)).unwrap();
        assert_eq!(chain.len(), 2);
        assert_eq!(chain[1].sequence, 2);
        assert_ne!(first.mhl_path, second.mhl_path);

        let mhl_text = fs::read_to_string(&second.mhl_path).unwrap();
        assert_eq!(mhl_text.matches("action=\"verified\"").count(), 6);
        let summary = verify(&second.mhl_path, None, "verify-2");
        assert_eq!(summary.status, "completed");
    }

    #[test]
    fn corrupt_chain_blocks_export_instead_of_overwriting_it() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        let chain_path = PathBuf::from(&result.chain_path);
        let broken = b"<ascmhldirectory><hashlist>".to_vec();
        fs::write(&chain_path, &broken).unwrap();

        let (cancel, pause) = flags();
        let error = export_mhl(
            &MhlExportRequest {
                job_id: "job-2".into(),
                snapshot_manifest_path: manifest.display().to_string(),
            },
            cancel,
            pause,
            quiet_emit(),
        )
        .expect_err("export must refuse a corrupt chain");
        assert!(error.contains(CHAIN_FILE), "{error}");
        assert_eq!(fs::read(&chain_path).unwrap(), broken);
    }

    #[test]
    fn changed_file_marks_failed_action_and_is_excluded_from_directory_hashes() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        export(&manifest, "job-1");
        fs::write(
            temp.path().join("2026-12-13_120000-snapshot/sub/shot.mov"),
            b"BBBB",
        )
        .unwrap();
        let second = export(&manifest, "job-2");
        assert_eq!(second.failed_actions, 2);
        let mhl_text = fs::read_to_string(&second.mhl_path).unwrap();
        assert!(mhl_text.contains("action=\"failed\""));
        // The changed file is excluded from the recomputed directory hashes, so
        // the second generation still verifies against its own recorded tree.
        let summary = verify(&second.mhl_path, None, "verify-2");
        assert_eq!(summary.status, "completed", "{:?}", summary.issues);
    }

    #[test]
    fn directory_hash_mismatch_is_reported() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        let text = fs::read_to_string(&result.mhl_path).unwrap();
        let root = text.find("<roothash>").unwrap();
        let md5_open = text[root..]
            .find("<md5 ")
            .map(|index| index + root)
            .expect("root md5 element");
        let digest_start = text[md5_open..]
            .find('>')
            .map(|index| index + md5_open)
            .unwrap()
            + 1;
        let digest_end = digest_start + text[digest_start..].find("</md5>").unwrap();
        let zeros = "0".repeat(digest_end - digest_start);
        let corrupted = format!("{}{}{}", &text[..digest_start], zeros, &text[digest_end..]);
        let corrupted_path = temp.path().join("corrupted.mhl");
        fs::write(&corrupted_path, corrupted).unwrap();

        let snapshot_root = temp.path().join("2026-12-13_120000-snapshot");
        let summary = verify(
            corrupted_path.to_str().unwrap(),
            Some(snapshot_root.to_str().unwrap()),
            "verify-1",
        );
        assert_eq!(summary.status, "completedWithWarnings");
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "contentMismatch"));
        assert!(summary.directory_hashes_failed >= 1);
    }

    #[test]
    fn chain_c4_warns_when_mhl_was_modified() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        let result = export(&manifest, "job-1");
        let mut text = fs::read_to_string(&result.mhl_path).unwrap();
        text.push('\n');
        fs::write(&result.mhl_path, text).unwrap();

        let summary = verify(&result.mhl_path, None, "verify-1");
        assert!(summary
            .warnings
            .iter()
            .any(|warning| warning.contains("C4")));
    }

    #[test]
    fn manifest_directory_input_resolves_latest_generation() {
        let temp = tempdir().unwrap();
        let manifest = write_fixture_snapshot(temp.path());
        export(&manifest, "job-1");
        let second = export(&manifest, "job-2");
        let snapshot_root = temp.path().join("2026-12-13_120000-snapshot");

        let summary = verify(snapshot_root.to_str().unwrap(), None, "verify-1");
        assert_eq!(
            Path::new(&summary.mhl_path),
            Path::new(&second.mhl_path),
            "a directory input must verify the newest generation"
        );
        assert_eq!(summary.status, "completed");
    }
}
