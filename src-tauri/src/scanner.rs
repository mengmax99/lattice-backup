//! Source scanning, content fingerprints, and duplicate grouping.

use crate::media;
use crate::models::{
    DuplicateGroup, DuplicatePath, DuplicatePolicy, FileRecord, HashAlgorithm, RootRecord,
    ScanManifest, ScanProgress, ScanRequest, ScanSummary,
};
use globset::{GlobBuilder, GlobSet, GlobSetBuilder};
use md5::Md5;
use rayon::prelude::*;
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Instant, UNIX_EPOCH};
use uuid::Uuid;
use walkdir::{DirEntry, WalkDir};

const HASH_BUFFER_SIZE: usize = 8 * 1024 * 1024;
const PREVIEW_GROUPS: usize = 50;
const SYSTEM_DIRS: &[&str] = &[
    "$recycle.bin",
    "system volume information",
    ".trash",
    ".trashes",
    "#recycle",
    "lost+found",
    "@eadir",
];

struct ExcludeMatcher {
    globs: GlobSet,
}

impl ExcludeMatcher {
    fn is_match(&self, relative: &Path) -> bool {
        let display = relative.to_string_lossy().replace('\\', "/");
        if !display.is_empty() && self.globs.is_match(&display) {
            return true;
        }
        relative
            .file_name()
            .map(|name| self.globs.is_match(name.to_string_lossy().as_ref()))
            .unwrap_or(false)
    }
}

fn build_exclude_matcher(patterns: &[String]) -> Result<Option<ExcludeMatcher>, String> {
    let mut builder = GlobSetBuilder::new();
    let mut any = false;
    for pattern in patterns.iter().map(|pattern| pattern.trim()) {
        if pattern.is_empty() {
            continue;
        }
        let glob = GlobBuilder::new(pattern)
            .case_insensitive(cfg!(windows))
            .literal_separator(false)
            .build()
            .map_err(|error| format!("排除规则无效（{pattern}）：{error}"))?;
        builder.add(glob);
        any = true;
    }
    if !any {
        return Ok(None);
    }
    builder
        .build()
        .map(|globs| Some(ExcludeMatcher { globs }))
        .map_err(|error| format!("无法编译排除规则：{error}"))
}

fn is_system_dir(name: &str) -> bool {
    SYSTEM_DIRS.contains(&name.to_ascii_lowercase().as_str())
}

pub fn scan_job(
    request: &ScanRequest,
    cancel: Arc<AtomicBool>,
    emit: impl Fn(ScanProgress) + Send + Sync,
) -> Result<(ScanSummary, ScanManifest), String> {
    if request.sources.is_empty() {
        return Err("请至少添加一个源目录".into());
    }

    let started = Instant::now();
    let scanned_at = chrono::Utc::now().to_rfc3339();
    let session_id = Uuid::new_v4().to_string();
    let mut roots = Vec::new();
    let mut labels = HashSet::new();

    for raw in &request.sources {
        let path = PathBuf::from(raw);
        if !path.is_dir() {
            return Err(format!("源目录不存在或不可访问：{}", path.display()));
        }
        let canonical = std::fs::canonicalize(&path)
            .map_err(|error| format!("无法访问 {}：{error}", path.display()))?;
        if roots.iter().any(|root: &RootRecord| root.path == canonical) {
            continue;
        }
        let base = canonical
            .file_name()
            .and_then(|value| value.to_str())
            .filter(|value| !value.is_empty())
            .unwrap_or("磁盘");
        let mut label = sanitize_label(base);
        let mut suffix = 2;
        while !labels.insert(label.clone()) {
            label = format!("{}-{}", sanitize_label(base), suffix);
            suffix += 1;
        }
        roots.push(RootRecord {
            path: canonical,
            label,
        });
    }

    emit(ScanProgress {
        phase: "enumerating".into(),
        processed_files: 0,
        total_files: 0,
        processed_bytes: 0,
        total_bytes: 0,
        current_file: String::new(),
        message: "正在建立文件索引".into(),
    });

    let mut pending: Vec<FileRecord> = Vec::new();
    let mut warnings = Vec::new();
    let mut seen_paths = HashSet::new();
    let matcher = build_exclude_matcher(&request.exclude_globs)?;

    for root in &roots {
        let walker = WalkDir::new(&root.path)
            .follow_links(false)
            .into_iter()
            .filter_entry(|entry| {
                should_visit(
                    entry,
                    &root.path,
                    request.include_hidden,
                    request.skip_system_dirs,
                    matcher.as_ref(),
                )
            });

        for result in walker {
            if cancel.load(Ordering::Relaxed) {
                return Err("扫描已取消".into());
            }
            let entry = match result {
                Ok(entry) => entry,
                Err(error) => {
                    push_warning(&mut warnings, format!("读取目录时跳过：{error}"));
                    continue;
                }
            };
            if !entry.file_type().is_file() {
                continue;
            }
            let relative = match entry.path().strip_prefix(&root.path) {
                Ok(relative) => relative.to_path_buf(),
                Err(_) => continue,
            };
            if matcher
                .as_ref()
                .is_some_and(|matcher| matcher.is_match(&relative))
            {
                continue;
            }
            let metadata = match entry.metadata() {
                Ok(metadata) => metadata,
                Err(error) => {
                    push_warning(
                        &mut warnings,
                        format!("无法读取 {}：{error}", entry.path().display()),
                    );
                    continue;
                }
            };
            if request.skip_empty && metadata.len() == 0 {
                continue;
            }
            if request
                .max_file_size_bytes
                .is_some_and(|max| metadata.len() > max)
            {
                continue;
            }
            let path_key = normalized_path(entry.path());
            if !seen_paths.insert(path_key) {
                continue;
            }
            let modified_unix_ms = metadata.modified().ok().and_then(|time| {
                time.duration_since(UNIX_EPOCH)
                    .ok()
                    .map(|duration| duration.as_millis())
            });
            pending.push(FileRecord {
                source_root: root.path.clone(),
                source_label: root.label.clone(),
                absolute_path: entry.path().to_path_buf(),
                relative_path: relative,
                size: metadata.len(),
                modified_unix_ms,
                hash: String::new(),
                selected: true,
                duplicate_of: None,
                media: None,
            });

            if pending.len().is_multiple_of(400) {
                emit(ScanProgress {
                    phase: "enumerating".into(),
                    processed_files: pending.len(),
                    total_files: 0,
                    processed_bytes: pending.iter().map(|file| file.size).sum(),
                    total_bytes: 0,
                    current_file: entry.path().display().to_string(),
                    message: "正在建立文件索引".into(),
                });
            }
        }
    }

    let total_files = pending.len();
    let total_bytes: u64 = pending.iter().map(|file| file.size).sum();
    emit(ScanProgress {
        phase: "hashing".into(),
        processed_files: 0,
        total_files,
        processed_bytes: 0,
        total_bytes,
        current_file: String::new(),
        message: format!(
            "正在计算 {total_files} 个文件的 {}",
            request.hash_algorithm.label()
        ),
    });

    let processed_files = Arc::new(AtomicUsize::new(0));
    let processed_bytes = Arc::new(AtomicU64::new(0));
    let last_emit = Arc::new(Mutex::new(
        Instant::now() - std::time::Duration::from_secs(1),
    ));
    // Cap parallel hashing so machines with many cores do not open more
    // simultaneous read streams than a single HDD or NAS can serve.
    let hash_pool = rayon::ThreadPoolBuilder::new()
        .num_threads(hash_parallelism())
        .thread_name(|index| format!("lattice-hash-{index}"))
        .build()
        .map_err(|error| format!("无法创建哈希线程池：{error}"))?;
    let hash_results: Vec<(usize, Result<String, String>)> = hash_pool.install(|| {
        pending
            .par_iter()
            .enumerate()
            .map(|(index, file)| {
                if cancel.load(Ordering::Relaxed) {
                    return (index, Err("操作已取消".into()));
                }
                let result =
                    hash_file_with(&file.absolute_path, request.hash_algorithm, Some(&cancel));
                processed_files.fetch_add(1, Ordering::Relaxed);
                processed_bytes.fetch_add(file.size, Ordering::Relaxed);

                let now = Instant::now();
                let should_emit = {
                    let mut last = last_emit.lock().expect("progress lock poisoned");
                    if now.duration_since(*last).as_millis() >= 120 {
                        *last = now;
                        true
                    } else {
                        false
                    }
                };
                if should_emit {
                    emit(ScanProgress {
                        phase: "hashing".into(),
                        processed_files: processed_files.load(Ordering::Relaxed),
                        total_files,
                        processed_bytes: processed_bytes.load(Ordering::Relaxed),
                        total_bytes,
                        current_file: file.absolute_path.display().to_string(),
                        message: "正在比对内容指纹".into(),
                    });
                }
                (index, result)
            })
            .collect()
    });

    if cancel.load(Ordering::Relaxed) {
        return Err("扫描已取消".into());
    }
    for (index, result) in hash_results {
        match result {
            Ok(hash) => pending[index].hash = hash,
            Err(error) => push_warning(
                &mut warnings,
                format!(
                    "无法读取 {}：{error}",
                    pending[index].absolute_path.display()
                ),
            ),
        }
    }
    pending.retain(|file| !file.hash.is_empty());

    let media_indexes: Vec<usize> = pending
        .iter()
        .enumerate()
        .filter(|(_, file)| media::is_supported_media(&file.absolute_path))
        .map(|(index, _)| index)
        .collect();
    if !media_indexes.is_empty() {
        if media::ffmpeg_tools_available() {
            let media_total = media_indexes.len();
            let media_bytes = media_indexes
                .iter()
                .map(|index| pending[*index].size)
                .sum::<u64>();
            let media_processed = Arc::new(AtomicUsize::new(0));
            let media_processed_bytes = Arc::new(AtomicU64::new(0));
            let media_last_emit = Arc::new(Mutex::new(
                Instant::now() - std::time::Duration::from_secs(1),
            ));
            emit(ScanProgress {
                phase: "media".into(),
                processed_files: 0,
                total_files: media_total,
                processed_bytes: 0,
                total_bytes: media_bytes,
                current_file: String::new(),
                message: format!("正在读取 {media_total} 个媒体文件的轨道与画面信息"),
            });

            let pool = rayon::ThreadPoolBuilder::new()
                .num_threads(4)
                .thread_name(|index| format!("lattice-media-{index}"))
                .build()
                .map_err(|error| format!("无法启动媒体分析线程：{error}"))?;
            let media_results: Vec<(usize, Result<crate::models::MediaInfo, String>)> = pool
                .install(|| {
                    media_indexes
                        .par_iter()
                        .map(|index| {
                            if cancel.load(Ordering::Relaxed) {
                                return (*index, Err("操作已取消".into()));
                            }
                            let file = &pending[*index];
                            let result = media::probe(&file.absolute_path);
                            media_processed.fetch_add(1, Ordering::Relaxed);
                            media_processed_bytes.fetch_add(file.size, Ordering::Relaxed);

                            let now = Instant::now();
                            let should_emit = {
                                let mut last = media_last_emit
                                    .lock()
                                    .expect("media progress lock poisoned");
                                if now.duration_since(*last).as_millis() >= 120 {
                                    *last = now;
                                    true
                                } else {
                                    false
                                }
                            };
                            if should_emit {
                                emit(ScanProgress {
                                    phase: "media".into(),
                                    processed_files: media_processed.load(Ordering::Relaxed),
                                    total_files: media_total,
                                    processed_bytes: media_processed_bytes.load(Ordering::Relaxed),
                                    total_bytes: media_bytes,
                                    current_file: file.absolute_path.display().to_string(),
                                    message: "正在读取音视频元数据与封面轨道".into(),
                                });
                            }
                            (*index, result)
                        })
                        .collect()
                });

            for (index, result) in media_results {
                match result {
                    Ok(metadata) => pending[index].media = Some(metadata),
                    Err(error) => push_warning(
                        &mut warnings,
                        format!(
                            "无法分析媒体 {}：{error}",
                            pending[index].absolute_path.display()
                        ),
                    ),
                }
            }
        } else {
            push_warning(
                &mut warnings,
                "未找到 FFprobe，媒体元数据与静帧将不会写入报告；文件备份和内容指纹校验不受影响"
                    .into(),
            );
        }
    }

    emit(ScanProgress {
        phase: "grouping".into(),
        processed_files: pending.len(),
        total_files: pending.len(),
        processed_bytes: total_bytes,
        total_bytes,
        current_file: String::new(),
        message: "正在整理重复文件与备份计划".into(),
    });

    let mut groups_by_fingerprint: HashMap<String, Vec<usize>> = HashMap::new();
    for (index, file) in pending.iter().enumerate() {
        groups_by_fingerprint
            .entry(format!("{}:{}", file.size, file.hash))
            .or_default()
            .push(index);
    }

    let mut duplicate_groups = Vec::new();
    for indexes in groups_by_fingerprint
        .values()
        .filter(|items| items.len() > 1)
    {
        let first = &pending[indexes[0]];
        let duplicates: Vec<DuplicatePath> = indexes
            .iter()
            .skip(1)
            .map(|index| {
                let file = &pending[*index];
                DuplicatePath {
                    path: file.absolute_path.display().to_string(),
                    source: file.source_label.clone(),
                    size: file.size,
                }
            })
            .collect();
        duplicate_groups.push(DuplicateGroup {
            hash: first.hash.clone(),
            size: first.size,
            kept_path: first.absolute_path.display().to_string(),
            reclaimable_bytes: first.size * duplicates.len() as u64,
            duplicates,
        });
    }
    duplicate_groups.sort_by_key(|group| std::cmp::Reverse(group.reclaimable_bytes));

    if request.duplicate_policy == DuplicatePolicy::Skip {
        for indexes in groups_by_fingerprint
            .values()
            .filter(|items| items.len() > 1)
        {
            let first = indexes[0];
            for index in indexes.iter().skip(1) {
                pending[*index].selected = false;
                pending[*index].duplicate_of = Some(pending[first].absolute_path.clone());
            }
        }
    }

    let duplicate_files: usize = duplicate_groups
        .iter()
        .map(|group| group.duplicates.len())
        .sum();
    let duplicate_bytes: u64 = duplicate_groups
        .iter()
        .map(|group| group.reclaimable_bytes)
        .sum();
    let unique_bytes: u64 = pending
        .iter()
        .filter(|file| file.selected)
        .map(|file| file.size)
        .sum();
    let video_count = pending
        .iter()
        .filter(|file| file.media.as_ref().is_some_and(|item| item.kind == "video"))
        .count();
    let audio_count = pending
        .iter()
        .filter(|file| file.media.as_ref().is_some_and(|item| item.kind == "audio"))
        .count();
    let image_count = pending
        .iter()
        .filter(|file| file.media.as_ref().is_some_and(|item| item.kind == "image"))
        .count();
    let preview = duplicate_groups
        .iter()
        .take(PREVIEW_GROUPS)
        .cloned()
        .collect::<Vec<_>>();
    let elapsed_ms = started.elapsed().as_millis();
    let warning_count = warnings.len();
    warnings.truncate(100);

    let summary = ScanSummary {
        session_id: session_id.clone(),
        roots: roots
            .iter()
            .map(|root| root.path.display().to_string())
            .collect(),
        file_count: pending.len(),
        total_bytes,
        unique_bytes,
        duplicate_count: duplicate_files,
        duplicate_bytes,
        media_count: video_count + audio_count + image_count,
        video_count,
        audio_count,
        image_count,
        warning_count,
        elapsed_ms,
        hash_algorithm: request.hash_algorithm.label().into(),
        scanned_at: scanned_at.clone(),
        duplicate_groups: preview,
        warnings: warnings.clone(),
    };
    let manifest = ScanManifest {
        roots,
        files: pending,
        hash_algorithm: request.hash_algorithm,
    };

    emit(ScanProgress {
        phase: "complete".into(),
        processed_files: summary.file_count,
        total_files: summary.file_count,
        processed_bytes: total_bytes,
        total_bytes,
        current_file: String::new(),
        message: format!("扫描完成：发现 {} 个重复文件", summary.duplicate_count),
    });

    Ok((summary, manifest))
}

#[cfg(test)]
pub fn hash_file(path: &Path, cancel: Option<&AtomicBool>) -> Result<String, String> {
    hash_file_with(path, HashAlgorithm::Sha256, cancel)
}

const MAX_HASH_WORKERS: usize = 8;

pub fn hash_parallelism() -> usize {
    std::thread::available_parallelism()
        .map(|value| value.get())
        .unwrap_or(4)
        .clamp(1, MAX_HASH_WORKERS)
}

pub fn hash_file_with(
    path: &Path,
    algorithm: HashAlgorithm,
    cancel: Option<&AtomicBool>,
) -> Result<String, String> {
    hash_file_with_pause(path, algorithm, cancel, None)
}

pub fn hash_file_with_pause(
    path: &Path,
    algorithm: HashAlgorithm,
    cancel: Option<&AtomicBool>,
    pause: Option<&AtomicBool>,
) -> Result<String, String> {
    hash_file_with_pause_progress(path, algorithm, cancel, pause, |_| {})
}

pub fn hash_file_with_pause_progress<F: FnMut(u64)>(
    path: &Path,
    algorithm: HashAlgorithm,
    cancel: Option<&AtomicBool>,
    pause: Option<&AtomicBool>,
    progress: F,
) -> Result<String, String> {
    match algorithm {
        HashAlgorithm::Md5 => digest_file::<Md5, F>(path, cancel, pause, progress),
        HashAlgorithm::Sha1 => digest_file::<Sha1, F>(path, cancel, pause, progress),
        HashAlgorithm::Sha256 => digest_file::<Sha256, F>(path, cancel, pause, progress),
        HashAlgorithm::Xxh3 => xxh3_file(path, cancel, pause, progress),
    }
}

fn digest_file<D: Digest, F: FnMut(u64)>(
    path: &Path,
    cancel: Option<&AtomicBool>,
    pause: Option<&AtomicBool>,
    progress: F,
) -> Result<String, String> {
    let mut hasher = D::new();
    stream_file(path, cancel, pause, progress, |bytes| hasher.update(bytes))?;
    let digest = hasher.finalize();
    let mut encoded = String::with_capacity(digest.len() * 2);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(encoded, "{byte:02x}");
    }
    Ok(encoded)
}

fn xxh3_file<F: FnMut(u64)>(
    path: &Path,
    cancel: Option<&AtomicBool>,
    pause: Option<&AtomicBool>,
    progress: F,
) -> Result<String, String> {
    let mut hasher = xxhash_rust::xxh3::Xxh3::new();
    stream_file(path, cancel, pause, progress, |bytes| hasher.update(bytes))?;
    Ok(format!("{:016x}", hasher.digest()))
}

pub(crate) fn stream_file<F: FnMut(u64), U: FnMut(&[u8])>(
    path: &Path,
    cancel: Option<&AtomicBool>,
    pause: Option<&AtomicBool>,
    mut progress: F,
    mut update: U,
) -> Result<(), String> {
    let file = File::open(path).map_err(|error| error.to_string())?;
    let mut reader = BufReader::with_capacity(HASH_BUFFER_SIZE, file);
    let mut buffer = vec![0_u8; HASH_BUFFER_SIZE];
    loop {
        while pause.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
                return Err("操作已取消".into());
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
        if cancel.is_some_and(|flag| flag.load(Ordering::Relaxed)) {
            return Err("操作已取消".into());
        }
        let read = reader
            .read(&mut buffer)
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        update(&buffer[..read]);
        progress(read as u64);
    }
    Ok(())
}

fn should_visit(
    entry: &DirEntry,
    root: &Path,
    include_hidden: bool,
    skip_system_dirs: bool,
    matcher: Option<&ExcludeMatcher>,
) -> bool {
    if entry.depth() == 0 {
        return true;
    }
    let name = entry.file_name().to_string_lossy();
    if !include_hidden && name.starts_with('.') {
        return false;
    }
    if entry.file_type().is_dir() && skip_system_dirs && is_system_dir(&name) {
        return false;
    }
    if let Some(matcher) = matcher {
        if let Ok(relative) = entry.path().strip_prefix(root) {
            if matcher.is_match(relative) {
                return false;
            }
        }
    }
    true
}

fn sanitize_label(value: &str) -> String {
    let sanitized: String = value
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            control if control.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = sanitized.trim().trim_matches('.');
    if trimmed.is_empty() {
        "source".into()
    } else {
        trimmed.to_string()
    }
}

fn normalized_path(path: &Path) -> String {
    let value = path.to_string_lossy().to_string();
    if cfg!(windows) {
        value.to_lowercase()
    } else {
        value
    }
}

fn push_warning(warnings: &mut Vec<String>, message: String) {
    if warnings.len() < 500 && !warnings.contains(&message) {
        warnings.push(message);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        build_exclude_matcher, hash_file, hash_file_with, hash_parallelism, sanitize_label,
        scan_job,
    };
    use crate::models::{DuplicatePolicy, HashAlgorithm, ScanRequest};
    use std::io::Write;
    use std::path::Path;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    #[test]
    fn hash_parallelism_stays_bounded() {
        let workers = hash_parallelism();
        assert!((1..=8).contains(&workers));
        let expected = std::thread::available_parallelism()
            .map(|value| value.get())
            .unwrap_or(4)
            .clamp(1, 8);
        assert_eq!(workers, expected);
    }

    #[test]
    fn applies_exclusion_rules_during_scan() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path();
        std::fs::write(root.join("keep.txt"), b"keep").unwrap();
        std::fs::write(root.join("skip.tmp"), b"tmp").unwrap();
        std::fs::create_dir_all(root.join("cache")).unwrap();
        std::fs::write(root.join("cache").join("deep.tmp"), b"deep").unwrap();
        std::fs::create_dir_all(root.join("System Volume Information")).unwrap();
        std::fs::write(
            root.join("System Volume Information").join("index.bin"),
            b"sys",
        )
        .unwrap();
        std::fs::write(root.join("large.bin"), vec![7_u8; 2048]).unwrap();
        let request = ScanRequest {
            sources: vec![root.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: vec!["*.tmp".into()],
            skip_system_dirs: true,
            max_file_size_bytes: Some(1024),
        };
        let (summary, manifest) =
            scan_job(&request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let names = manifest
            .files
            .iter()
            .map(|file| file.relative_path.display().to_string())
            .collect::<Vec<_>>();
        assert_eq!(summary.file_count, 1, "unexpected files: {names:?}");
        assert!(names[0].ends_with("keep.txt"));
    }

    #[test]
    fn rejects_invalid_exclude_patterns() {
        assert!(build_exclude_matcher(&["[".into()]).is_err());
        assert!(build_exclude_matcher(&["  ".into()]).unwrap().is_none());
        let matcher = build_exclude_matcher(&["*.tmp".into()]).unwrap().unwrap();
        assert!(matcher.is_match(Path::new("nested/file.tmp")));
        assert!(!matcher.is_match(Path::new("nested/file.txt")));
    }

    #[test]
    fn hashes_identical_content_identically() {
        let directory = tempfile::tempdir().unwrap();
        let first = directory.path().join("one.txt");
        let second = directory.path().join("two.txt");
        std::fs::File::create(&first)
            .unwrap()
            .write_all(b"same content")
            .unwrap();
        std::fs::File::create(&second)
            .unwrap()
            .write_all(b"same content")
            .unwrap();
        assert_eq!(
            hash_file(&first, None).unwrap(),
            hash_file(&second, None).unwrap()
        );
    }

    #[test]
    fn sanitizes_destination_folder_labels() {
        assert_eq!(sanitize_label("Work:*?"), "Work___");
        assert_eq!(sanitize_label("..."), "source");
    }

    #[test]
    fn supports_sha256_sha1_and_md5_fingerprints() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("fingerprint.txt");
        std::fs::write(&file, b"algorithm selection").unwrap();
        assert_eq!(
            hash_file_with(&file, HashAlgorithm::Sha256, None)
                .unwrap()
                .len(),
            64
        );
        assert_eq!(
            hash_file_with(&file, HashAlgorithm::Sha1, None)
                .unwrap()
                .len(),
            40
        );
        assert_eq!(
            hash_file_with(&file, HashAlgorithm::Md5, None)
                .unwrap()
                .len(),
            32
        );
        let xxh3 = hash_file_with(&file, HashAlgorithm::Xxh3, None).unwrap();
        assert_eq!(xxh3.len(), 16);
        assert_eq!(
            xxh3,
            hash_file_with(&file, HashAlgorithm::Xxh3, None).unwrap()
        );
        assert_eq!(HashAlgorithm::from_digest(&xxh3), Some(HashAlgorithm::Xxh3));
        assert_eq!(
            HashAlgorithm::from_digest(&"a".repeat(64)),
            Some(HashAlgorithm::Sha256)
        );
        assert_eq!(HashAlgorithm::from_digest("not-a-digest"), None);
    }
}
