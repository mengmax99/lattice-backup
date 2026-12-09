//! Restore files from immutable snapshot manifests.

use crate::models::{
    HashAlgorithm, RestoreDiscovery, RestoreFileEntry, RestoreFileListRequest, RestoreFilePage,
    RestoreItemResult, RestoreProgress, RestoreRequest, RestoreRootInfo, RestoreSnapshotDescriptor,
    RestoreSummary,
};
use crate::scanner::hash_file_with_pause;
use crate::snapshots::{
    self, SnapshotFile, SnapshotManifest, SnapshotSummary, SNAPSHOT_MANIFEST_FILE,
};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::{self, File, FileTimes};
use std::io::{BufReader, BufWriter, ErrorKind, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

const MAX_RESTORE_RESULT_ITEMS: usize = 500;
const MAX_RESTORE_PAGE_LIMIT: usize = 500;
const COPY_BUFFER_BYTES: usize = 1024 * 1024;
const MAX_DISCOVERY_DIRS: usize = 20_000;
const MAX_DISCOVERY_DEPTH: usize = 4;
const MAX_DISCOVERY_WARNINGS: usize = 40;
const MAX_CACHED_MANIFESTS: usize = 8;
const CANCELLED: &str = "恢复已取消";

pub type RestoreEmit = Arc<dyn Fn(RestoreProgress) + Send + Sync>;

enum DiscoveredSnapshot {
    Manifest(SnapshotManifest),
    Summary(SnapshotSummary),
}

#[derive(Default)]
pub struct ManifestCache {
    entries: Mutex<HashMap<String, Arc<SnapshotManifest>>>,
}

impl ManifestCache {
    pub fn get_or_load(&self, manifest_path: &Path) -> Result<Arc<SnapshotManifest>, String> {
        let key = snapshots::path_key(manifest_path);
        if let Ok(entries) = self.entries.lock() {
            if let Some(manifest) = entries.get(&key) {
                return Ok(Arc::clone(manifest));
            }
        }
        let manifest = Arc::new(snapshots::load_restorable_manifest(manifest_path)?);
        self.insert_key(key, Arc::clone(&manifest));
        Ok(manifest)
    }

    fn insert(&self, manifest_path: &Path, manifest: Arc<SnapshotManifest>) {
        self.insert_key(snapshots::path_key(manifest_path), manifest);
    }

    fn insert_key(&self, key: String, manifest: Arc<SnapshotManifest>) {
        if let Ok(mut entries) = self.entries.lock() {
            if entries.len() >= MAX_CACHED_MANIFESTS {
                entries.clear();
            }
            entries.insert(key, manifest);
        }
    }
}

pub fn discover_snapshots(
    cache: &ManifestCache,
    raw_path: &str,
) -> Result<RestoreDiscovery, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("请输入快照目录或清单文件路径".to_string());
    }
    let path =
        std::path::absolute(trimmed).map_err(|error| format!("无法解析路径 {trimmed}：{error}"))?;
    let metadata = fs::symlink_metadata(&path)
        .map_err(|error| format!("路径不可访问 {}：{error}", path.display()))?;

    let mut candidates: Vec<(DiscoveredSnapshot, PathBuf)> = Vec::new();
    let mut warnings = Vec::new();
    if metadata.is_file() {
        if path.file_name().and_then(|name| name.to_str()) != Some(SNAPSHOT_MANIFEST_FILE) {
            return Err(format!(
                "请选择 {SNAPSHOT_MANIFEST_FILE} 文件或包含快照的目录"
            ));
        }
        let manifest = snapshots::load_restorable_manifest(&path)?;
        candidates.push((DiscoveredSnapshot::Manifest(manifest), path.clone()));
    } else if metadata.is_dir() {
        let direct_manifest = path.join(SNAPSHOT_MANIFEST_FILE);
        if direct_manifest.is_file() {
            match snapshots::load_snapshot_summary(&direct_manifest) {
                Some(summary) => {
                    candidates.push((DiscoveredSnapshot::Summary(summary), direct_manifest))
                }
                None => {
                    let manifest = snapshots::load_restorable_manifest(&direct_manifest)?;
                    candidates.push((DiscoveredSnapshot::Manifest(manifest), direct_manifest));
                }
            }
        } else {
            collect_snapshots(&path, &mut candidates, &mut warnings);
        }
    } else {
        return Err(format!("不支持的路径类型：{}", path.display()));
    }

    let mut snapshots = Vec::new();
    let mut seen = HashSet::new();
    for (discovered, manifest_path) in candidates {
        let key = snapshots::path_key(&manifest_path);
        if !seen.insert(key) {
            continue;
        }
        snapshots.push(match discovered {
            DiscoveredSnapshot::Manifest(manifest) => {
                cache.insert(&manifest_path, Arc::new(manifest.clone()));
                descriptor(&manifest, &manifest_path)
            }
            DiscoveredSnapshot::Summary(summary) => {
                descriptor_from_summary(&summary, &manifest_path)
            }
        });
    }
    snapshots.sort_by(|left, right| {
        right
            .created_at
            .cmp(&left.created_at)
            .then_with(|| right.snapshot_id.cmp(&left.snapshot_id))
    });
    Ok(RestoreDiscovery {
        scanned_path: path.display().to_string(),
        snapshots,
        warnings,
    })
}

fn collect_snapshots(
    root: &Path,
    out: &mut Vec<(DiscoveredSnapshot, PathBuf)>,
    warnings: &mut Vec<String>,
) {
    let mut queue = VecDeque::from([(root.to_path_buf(), 0usize)]);
    let mut visited = 0usize;
    let mut truncated = false;
    while let Some((directory, depth)) = queue.pop_front() {
        if visited >= MAX_DISCOVERY_DIRS {
            truncated = true;
            break;
        }
        visited += 1;
        let entries = match fs::read_dir(&directory) {
            Ok(entries) => entries,
            Err(error) => {
                push_warning(
                    warnings,
                    format!("无法读取目录 {}：{error}", directory.display()),
                );
                continue;
            }
        };
        let mut subdirectories = Vec::new();
        let mut manifest_path = None;
        for entry in entries {
            let entry = match entry {
                Ok(entry) => entry,
                Err(_) => continue,
            };
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name == SNAPSHOT_MANIFEST_FILE {
                manifest_path = Some(entry.path());
                continue;
            }
            if name.starts_with('.') {
                continue;
            }
            let file_type = match entry.file_type() {
                Ok(file_type) => file_type,
                Err(_) => continue,
            };
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                subdirectories.push(entry.path());
            }
        }
        if let Some(manifest_path) = manifest_path {
            if let Some(summary) = snapshots::load_snapshot_summary(&manifest_path) {
                out.push((DiscoveredSnapshot::Summary(summary), manifest_path));
            } else {
                match snapshots::load_restorable_manifest(&manifest_path) {
                    Ok(manifest) => {
                        out.push((DiscoveredSnapshot::Manifest(manifest), manifest_path))
                    }
                    Err(error) => push_warning(warnings, format!("已跳过快照：{error}")),
                }
            }
            continue;
        }
        if depth < MAX_DISCOVERY_DEPTH {
            for subdirectory in subdirectories {
                queue.push_back((subdirectory, depth + 1));
            }
        }
    }
    if truncated {
        push_warning(
            warnings,
            format!("扫描的目录超过 {MAX_DISCOVERY_DIRS} 个，结果可能不完整"),
        );
    }
}

fn push_warning(warnings: &mut Vec<String>, message: String) {
    if warnings.len() < MAX_DISCOVERY_WARNINGS && !warnings.iter().any(|item| item == &message) {
        warnings.push(message);
    }
}

fn descriptor(manifest: &SnapshotManifest, manifest_path: &Path) -> RestoreSnapshotDescriptor {
    let snapshot_dir = manifest_path.parent().unwrap_or_else(|| Path::new(""));
    let base_root = snapshot_dir.parent().unwrap_or_else(|| Path::new(""));
    let total_bytes = manifest
        .files
        .iter()
        .fold(0u64, |sum, file| sum.saturating_add(file.size));
    RestoreSnapshotDescriptor {
        base_root: base_root.display().to_string(),
        snapshot_dir: snapshot_dir.display().to_string(),
        snapshot_id: manifest.snapshot_id.clone(),
        report_id: manifest.report_id.clone(),
        scope_id: manifest.scope_id.clone(),
        created_at: manifest.created_at.clone(),
        manifest_path: manifest_path.display().to_string(),
        file_count: manifest.files.len(),
        total_bytes,
        source_roots: manifest
            .source_roots
            .iter()
            .map(|root| RestoreRootInfo {
                path: root.path.clone(),
                label: root.label.clone(),
            })
            .collect(),
    }
}

fn descriptor_from_summary(
    summary: &SnapshotSummary,
    manifest_path: &Path,
) -> RestoreSnapshotDescriptor {
    let snapshot_dir = manifest_path.parent().unwrap_or_else(|| Path::new(""));
    let base_root = snapshot_dir.parent().unwrap_or_else(|| Path::new(""));
    RestoreSnapshotDescriptor {
        base_root: base_root.display().to_string(),
        snapshot_dir: snapshot_dir.display().to_string(),
        snapshot_id: summary.snapshot_id.clone(),
        report_id: summary.report_id.clone(),
        scope_id: summary.scope_id.clone(),
        created_at: summary.created_at.clone(),
        manifest_path: manifest_path.display().to_string(),
        file_count: summary.file_count as usize,
        total_bytes: summary.total_bytes,
        source_roots: summary
            .source_roots
            .iter()
            .map(|root| RestoreRootInfo {
                path: root.path.clone(),
                label: root.label.clone(),
            })
            .collect(),
    }
}

pub fn restore_file_page(
    manifest: &SnapshotManifest,
    request: &RestoreFileListRequest,
) -> RestoreFilePage {
    let query = request.query.trim().to_lowercase();
    let filtered: Vec<&SnapshotFile> = manifest
        .files
        .iter()
        .filter(|file| {
            query.is_empty()
                || file.source_path.to_lowercase().contains(&query)
                || file.backup_path.to_lowercase().contains(&query)
        })
        .collect();
    let total = filtered.len();
    let limit = if request.limit == 0 {
        100
    } else {
        request.limit.min(MAX_RESTORE_PAGE_LIMIT)
    };
    let offset = request.offset.min(total);
    let files = filtered
        .into_iter()
        .skip(offset)
        .take(limit)
        .map(|file| RestoreFileEntry {
            backup_path: file.backup_path.clone(),
            source_path: file.source_path.clone(),
            source_label: file.source_label.clone(),
            size: file.size,
            modified_unix_ms: file.modified_unix_ms,
        })
        .collect();
    RestoreFilePage {
        total,
        offset,
        limit,
        files,
    }
}

struct RestoreContext<'a> {
    snapshot_dir: &'a Path,
    destination: &'a Path,
    request: &'a RestoreRequest,
    job_tag: &'a str,
    tracker: &'a RestoreTracker,
    cancel: &'a AtomicBool,
    pause: &'a AtomicBool,
}

enum RestoreOutcome {
    Restored { verified: bool },
    Skipped,
}

pub fn run_restore(
    request: &RestoreRequest,
    manifest: Arc<SnapshotManifest>,
    cancel: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    emit: RestoreEmit,
) -> Result<RestoreSummary, String> {
    if manifest.snapshot_id != request.snapshot_id {
        return Err("快照标识与清单不一致，请重新选择快照".to_string());
    }
    let manifest_path = PathBuf::from(&request.manifest_path);
    let snapshot_dir = manifest_path
        .parent()
        .ok_or_else(|| "快照清单路径无效".to_string())?
        .to_path_buf();
    let destination = validate_destination(&request.destination, &snapshot_dir)?;

    let (selected, warnings) = select_files(&manifest, &request.backup_paths)?;
    let total_files = selected.len() as u64;
    let total_bytes = selected
        .iter()
        .fold(0u64, |sum, file| sum.saturating_add(file.size));
    let started_at = chrono::Utc::now().to_rfc3339();
    let started = Instant::now();
    let tracker = RestoreTracker::new(&request.job_id, total_files, total_bytes, emit);

    let job_tag: String = request.job_id.chars().take(8).collect();
    let job_tag = if job_tag.is_empty() {
        "restore".to_string()
    } else {
        job_tag
    };

    let mut issues = Vec::new();
    let mut issues_truncated = false;
    let mut restored_files = 0u64;
    let mut restored_bytes = 0u64;
    let mut verified_files = 0u64;
    let mut skipped_files = 0u64;
    let mut failed_files = 0u64;
    let mut cancelled = false;

    tracker.maybe_emit(true, "preparing", "正在准备恢复文件");

    for file in &selected {
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }
        if let Err(error) = wait_while_paused(&pause, &cancel) {
            if error == CANCELLED {
                cancelled = true;
                break;
            }
            return Err(error);
        }
        tracker.set_current(&file.backup_path);
        let context = RestoreContext {
            snapshot_dir: &snapshot_dir,
            destination: &destination,
            request,
            job_tag: &job_tag,
            tracker: &tracker,
            cancel: &cancel,
            pause: &pause,
        };
        match restore_one_file(file, &context) {
            Ok(RestoreOutcome::Restored { verified }) => {
                restored_files += 1;
                restored_bytes = restored_bytes.saturating_add(file.size);
                if verified {
                    verified_files += 1;
                }
                tracker.finish_file();
            }
            Ok(RestoreOutcome::Skipped) => {
                skipped_files += 1;
                tracker.add_skipped();
                push_issue(
                    &mut issues,
                    &mut issues_truncated,
                    file,
                    &destination,
                    "skippedExisting",
                    false,
                    Some("目标已存在，已跳过".to_string()),
                );
                tracker.finish_file();
            }
            Err(error) if error == CANCELLED => {
                cancelled = true;
                break;
            }
            Err(error) => {
                failed_files += 1;
                tracker.add_failed();
                push_issue(
                    &mut issues,
                    &mut issues_truncated,
                    file,
                    &destination,
                    "failed",
                    false,
                    Some(error),
                );
                tracker.finish_file();
            }
        }
    }

    let processed = restored_files + skipped_files + failed_files;
    let cancelled = cancelled || (cancel.load(Ordering::Relaxed) && processed < total_files);
    let finished_at = chrono::Utc::now().to_rfc3339();
    let elapsed_ms = started.elapsed().as_millis();
    let status = if cancelled {
        "cancelled"
    } else if failed_files > 0 || skipped_files > 0 || !warnings.is_empty() {
        "completedWithWarnings"
    } else {
        "completed"
    };
    let phase = if cancelled { "cancelled" } else { "complete" };
    let message = if cancelled {
        "恢复已取消"
    } else {
        "恢复已完成"
    };
    tracker.maybe_emit(true, phase, message);

    Ok(RestoreSummary {
        job_id: request.job_id.clone(),
        status: status.to_string(),
        snapshot_id: manifest.snapshot_id.clone(),
        manifest_path: request.manifest_path.clone(),
        destination: destination.display().to_string(),
        started_at,
        finished_at,
        elapsed_ms,
        total_files,
        total_bytes,
        restored_files,
        restored_bytes,
        verified_files,
        skipped_files,
        failed_files,
        verify_after_copy: request.verify_after_copy,
        preserve_timestamps: request.preserve_timestamps,
        issues,
        issues_truncated,
        warnings,
    })
}

fn restore_one_file(
    file: &SnapshotFile,
    context: &RestoreContext<'_>,
) -> Result<RestoreOutcome, String> {
    let relative = validate_backup_path(&file.backup_path)?;
    let destination_path = context.destination.join(&relative);
    if destination_path.symlink_metadata().is_ok() {
        return Ok(RestoreOutcome::Skipped);
    }
    let source = resolve_snapshot_source(context.snapshot_dir, &relative)?;
    let metadata = fs::metadata(&source)
        .map_err(|error| format!("无法读取快照文件 {}：{error}", source.display()))?;
    if !metadata.is_file() {
        return Err("快照中的路径不是文件".to_string());
    }
    if metadata.len() != file.size {
        return Err("快照中的文件大小与清单不一致，可能已损坏".to_string());
    }
    if let Some(parent) = destination_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建目录 {}：{error}", parent.display()))?;
    }
    let file_name = destination_path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("file");
    let temp_path = destination_path.with_file_name(format!(
        ".{file_name}.lattice-restore-{}.part",
        context.job_tag
    ));
    let _ = fs::remove_file(&temp_path);

    let algorithm = if context.request.verify_after_copy {
        Some(
            HashAlgorithm::from_digest(&file.hash)
                .ok_or_else(|| "无法识别快照的内容指纹算法".to_string())?,
        )
    } else {
        None
    };

    let mut last_error = None;
    let mut verified = false;
    for attempt in 0..2 {
        if let Err(error) = wait_while_paused(context.pause, context.cancel) {
            let _ = fs::remove_file(&temp_path);
            return Err(error);
        }
        if let Err(error) = copy_file_stream(&source, &temp_path, context) {
            let _ = fs::remove_file(&temp_path);
            if error == CANCELLED || context.cancel.load(Ordering::Relaxed) {
                return Err(CANCELLED.to_string());
            }
            last_error = Some(error);
            if attempt == 0 {
                std::thread::sleep(Duration::from_millis(200));
                continue;
            }
            break;
        }
        match algorithm {
            Some(algorithm) => match hash_file_with_pause(
                &temp_path,
                algorithm,
                Some(context.cancel),
                Some(context.pause),
            ) {
                Ok(hash) if hash == file.hash => {
                    context.tracker.add_verified(file.size);
                    verified = true;
                    break;
                }
                Ok(_) => {
                    let _ = fs::remove_file(&temp_path);
                    last_error = Some("恢复文件的内容指纹与快照不一致".to_string());
                    if attempt == 0 {
                        std::thread::sleep(Duration::from_millis(200));
                        continue;
                    }
                    break;
                }
                Err(error) => {
                    let _ = fs::remove_file(&temp_path);
                    if error == CANCELLED || context.cancel.load(Ordering::Relaxed) {
                        return Err(CANCELLED.to_string());
                    }
                    last_error = Some(error);
                    if attempt == 0 {
                        std::thread::sleep(Duration::from_millis(200));
                        continue;
                    }
                    break;
                }
            },
            None => {
                verified = false;
                break;
            }
        }
    }
    if !temp_path.exists() {
        let _ = fs::remove_file(&temp_path);
        return Err(last_error.unwrap_or_else(|| "恢复文件写入失败".to_string()));
    }

    if context.request.preserve_timestamps {
        if let Some(modified_ms) = file.modified_unix_ms {
            if let Some(modified) =
                SystemTime::UNIX_EPOCH.checked_add(Duration::from_millis(modified_ms))
            {
                if let Ok(handle) = fs::OpenOptions::new().write(true).open(&temp_path) {
                    let _ = handle.set_times(FileTimes::new().set_modified(modified));
                }
            }
        }
    }

    publish_without_overwrite(&temp_path, &destination_path, verified)
}

fn publish_without_overwrite(
    temp_path: &Path,
    destination_path: &Path,
    verified: bool,
) -> Result<RestoreOutcome, String> {
    match fs::hard_link(temp_path, destination_path) {
        Ok(()) => {
            let _ = fs::remove_file(temp_path);
            Ok(RestoreOutcome::Restored { verified })
        }
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {
            let _ = fs::remove_file(temp_path);
            Ok(RestoreOutcome::Skipped)
        }
        Err(_) => {
            // Filesystems without hard links: create the destination exclusively first.
            match fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(destination_path)
            {
                Ok(mut handle) => match copy_into_handle(temp_path, &mut handle) {
                    Ok(()) => {
                        let _ = handle.sync_all();
                        drop(handle);
                        let _ = fs::remove_file(temp_path);
                        Ok(RestoreOutcome::Restored { verified })
                    }
                    Err(error) => {
                        drop(handle);
                        let _ = fs::remove_file(destination_path);
                        let _ = fs::remove_file(temp_path);
                        Err(error)
                    }
                },
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    let _ = fs::remove_file(temp_path);
                    Ok(RestoreOutcome::Skipped)
                }
                Err(error) => {
                    let _ = fs::remove_file(temp_path);
                    Err(format!("无法创建恢复文件：{error}"))
                }
            }
        }
    }
}

fn copy_file_stream(
    source: &Path,
    temp_path: &Path,
    context: &RestoreContext<'_>,
) -> Result<(), String> {
    let source_file = File::open(source).map_err(|error| format!("无法打开快照文件：{error}"))?;
    let mut reader = BufReader::with_capacity(COPY_BUFFER_BYTES, source_file);
    let target_file =
        File::create(temp_path).map_err(|error| format!("无法创建恢复临时文件：{error}"))?;
    let mut writer = BufWriter::with_capacity(COPY_BUFFER_BYTES, target_file);
    let mut buffer = vec![0u8; COPY_BUFFER_BYTES];
    loop {
        wait_while_paused(context.pause, context.cancel)?;
        let read = reader
            .read(&mut buffer)
            .map_err(|error| format!("读取快照文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        writer
            .write_all(&buffer[..read])
            .map_err(|error| format!("写入恢复文件失败：{error}"))?;
        context.tracker.add_copied(read as u64);
    }
    writer
        .flush()
        .map_err(|error| format!("写入恢复文件失败：{error}"))?;
    Ok(())
}

fn copy_into_handle(source: &Path, handle: &mut File) -> Result<(), String> {
    let source_file =
        File::open(source).map_err(|error| format!("无法打开恢复临时文件：{error}"))?;
    let mut reader = BufReader::with_capacity(COPY_BUFFER_BYTES, source_file);
    let mut buffer = vec![0u8; COPY_BUFFER_BYTES];
    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|error| format!("读取恢复临时文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        handle
            .write_all(&buffer[..read])
            .map_err(|error| format!("写入恢复文件失败：{error}"))?;
    }
    handle
        .flush()
        .map_err(|error| format!("写入恢复文件失败：{error}"))?;
    Ok(())
}

fn resolve_snapshot_source(snapshot_dir: &Path, relative: &Path) -> Result<PathBuf, String> {
    let source = snapshot_dir.join(relative);
    let canonical_source = source
        .canonicalize()
        .map_err(|error| format!("快照文件不可读 {}：{error}", source.display()))?;
    let canonical_snapshot = snapshot_dir
        .canonicalize()
        .map_err(|error| format!("快照目录不可读：{error}"))?;
    let source_key = snapshots::path_key(&canonical_source);
    let snapshot_key = snapshots::path_key(&canonical_snapshot);
    if !source_key.starts_with(&format!("{snapshot_key}/")) {
        return Err("快照文件路径越界，已拒绝".to_string());
    }
    Ok(canonical_source)
}

fn validate_destination(raw: &str, snapshot_dir: &Path) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("请选择恢复目标文件夹".to_string());
    }
    let destination =
        std::path::absolute(trimmed).map_err(|error| format!("无法解析恢复目标：{error}"))?;
    let metadata = fs::symlink_metadata(&destination)
        .map_err(|error| format!("恢复目标不可访问 {}：{error}", destination.display()))?;
    if !metadata.is_dir() {
        return Err(format!("恢复目标不是文件夹：{}", destination.display()));
    }
    let canonical_destination = destination
        .canonicalize()
        .map_err(|error| format!("无法解析恢复目标：{error}"))?;
    let canonical_snapshot = snapshot_dir
        .canonicalize()
        .map_err(|error| format!("快照目录不可读：{error}"))?;
    let base_root = canonical_snapshot
        .parent()
        .unwrap_or(&canonical_snapshot)
        .to_path_buf();
    let destination_key = snapshots::path_key(&canonical_destination);
    let base_key = snapshots::path_key(&base_root);
    if destination_key == base_key {
        return Err("恢复目标不能是备份快照组目录".to_string());
    }
    let snapshot_key = snapshots::path_key(&canonical_snapshot);
    if destination_key == snapshot_key || destination_key.starts_with(&format!("{snapshot_key}/")) {
        return Err("恢复目标不能位于快照目录内".to_string());
    }
    if destination_key.starts_with(&format!("{base_key}/")) {
        let mut cursor = canonical_destination.as_path();
        loop {
            if cursor.join(SNAPSHOT_MANIFEST_FILE).is_file() {
                return Err("恢复目标不能位于快照目录内".to_string());
            }
            if cursor == base_root {
                break;
            }
            cursor = cursor
                .parent()
                .ok_or_else(|| "无法验证恢复目标路径".to_string())?;
        }
    }
    Ok(destination)
}

pub(crate) fn validate_backup_path(value: &str) -> Result<PathBuf, String> {
    if value.trim().is_empty() {
        return Err("快照路径为空".to_string());
    }
    if value.contains('\0') {
        return Err("快照路径包含非法字符".to_string());
    }
    let mut result = PathBuf::new();
    let mut has_component = false;
    for component in Path::new(value).components() {
        match component {
            Component::Normal(part) => {
                let text = part.to_string_lossy();
                if text.is_empty() {
                    return Err(format!("快照路径不安全：{value}"));
                }
                if text.chars().any(|character| character.is_control()) {
                    return Err(format!("快照路径不安全：{value}"));
                }
                if cfg!(windows) {
                    if text.chars().any(|character| {
                        matches!(character, '<' | '>' | ':' | '"' | '|' | '?' | '*')
                    }) {
                        return Err(format!("快照路径不安全：{value}"));
                    }
                    if text.ends_with('.') || text.ends_with(' ') {
                        return Err(format!("快照路径不安全：{value}"));
                    }
                }
                result.push(part);
                has_component = true;
            }
            _ => return Err(format!("快照路径不安全：{value}")),
        }
    }
    if !has_component {
        return Err(format!("快照路径不安全：{value}"));
    }
    Ok(result)
}

fn select_files<'a>(
    manifest: &'a SnapshotManifest,
    requested: &Option<Vec<String>>,
) -> Result<(Vec<&'a SnapshotFile>, Vec<String>), String> {
    match requested {
        None => Ok((manifest.files.iter().collect(), Vec::new())),
        Some(paths) => {
            if paths.is_empty() {
                return Err("未选择任何文件".to_string());
            }
            let mut warnings = Vec::new();
            let mut wanted = HashSet::new();
            for raw in paths {
                match validate_backup_path(raw) {
                    Ok(relative) => {
                        wanted.insert(snapshots::path_key(&relative));
                    }
                    Err(error) => warnings.push(format!("已跳过无效路径：{error}")),
                }
            }
            let mut selected = Vec::new();
            let mut matched = HashSet::new();
            for file in &manifest.files {
                if let Ok(relative) = validate_backup_path(&file.backup_path) {
                    let key = snapshots::path_key(&relative);
                    if wanted.contains(&key) && matched.insert(key) {
                        selected.push(file);
                    }
                }
            }
            for raw in paths {
                if let Ok(relative) = validate_backup_path(raw) {
                    if !matched.contains(&snapshots::path_key(&relative)) {
                        warnings.push(format!("清单中未找到：{raw}"));
                    }
                }
            }
            if selected.is_empty() {
                return Err("所选文件不在快照清单中".to_string());
            }
            Ok((selected, warnings))
        }
    }
}

pub(crate) fn wait_while_paused(pause: &AtomicBool, cancel: &AtomicBool) -> Result<(), String> {
    while pause.load(Ordering::Relaxed) {
        if cancel.load(Ordering::Relaxed) {
            return Err(CANCELLED.to_string());
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(CANCELLED.to_string());
    }
    Ok(())
}

fn push_issue(
    issues: &mut Vec<RestoreItemResult>,
    truncated: &mut bool,
    file: &SnapshotFile,
    destination: &Path,
    status: &str,
    verified: bool,
    error: Option<String>,
) {
    if issues.len() >= MAX_RESTORE_RESULT_ITEMS {
        *truncated = true;
        return;
    }
    let destination_path = match validate_backup_path(&file.backup_path) {
        Ok(relative) => destination.join(relative).display().to_string(),
        Err(_) => String::new(),
    };
    issues.push(RestoreItemResult {
        backup_path: file.backup_path.clone(),
        destination_path,
        size: file.size,
        status: status.to_string(),
        verified,
        error,
    });
}

struct RestoreTracker {
    job_id: String,
    total_files: u64,
    total_bytes: u64,
    processed_files: AtomicU64,
    copied_bytes: AtomicU64,
    verified_bytes: AtomicU64,
    skipped_files: AtomicU64,
    failed_files: AtomicU64,
    current_file: Mutex<String>,
    last_emit: Mutex<Instant>,
    started: Instant,
    emit: RestoreEmit,
}

impl RestoreTracker {
    fn new(job_id: &str, total_files: u64, total_bytes: u64, emit: RestoreEmit) -> Arc<Self> {
        Arc::new(Self {
            job_id: job_id.to_string(),
            total_files,
            total_bytes,
            processed_files: AtomicU64::new(0),
            copied_bytes: AtomicU64::new(0),
            verified_bytes: AtomicU64::new(0),
            skipped_files: AtomicU64::new(0),
            failed_files: AtomicU64::new(0),
            current_file: Mutex::new(String::new()),
            last_emit: Mutex::new(Instant::now() - Duration::from_secs(1)),
            started: Instant::now(),
            emit,
        })
    }

    fn set_current(&self, value: &str) {
        if let Ok(mut slot) = self.current_file.lock() {
            *slot = value.to_string();
        }
    }

    fn add_copied(&self, bytes: u64) {
        self.copied_bytes.fetch_add(bytes, Ordering::Relaxed);
        self.maybe_emit(false, "copying", "");
    }

    fn add_verified(&self, bytes: u64) {
        self.verified_bytes.fetch_add(bytes, Ordering::Relaxed);
    }

    fn add_skipped(&self) {
        self.skipped_files.fetch_add(1, Ordering::Relaxed);
    }

    fn add_failed(&self) {
        self.failed_files.fetch_add(1, Ordering::Relaxed);
    }

    fn finish_file(&self) {
        self.processed_files.fetch_add(1, Ordering::Relaxed);
        self.maybe_emit(false, "copying", "");
    }

    fn snapshot(&self, phase: &str, message: &str) -> RestoreProgress {
        let copied_bytes = self.copied_bytes.load(Ordering::Relaxed);
        let verified_bytes = self.verified_bytes.load(Ordering::Relaxed);
        let elapsed = self.started.elapsed();
        RestoreProgress {
            job_id: self.job_id.clone(),
            phase: phase.to_string(),
            processed_files: self.processed_files.load(Ordering::Relaxed),
            total_files: self.total_files,
            copied_bytes,
            verified_bytes,
            total_bytes: self.total_bytes,
            skipped_files: self.skipped_files.load(Ordering::Relaxed),
            failed_files: self.failed_files.load(Ordering::Relaxed),
            speed_bytes_per_second: (copied_bytes + verified_bytes) as f64
                / elapsed.as_secs_f64().max(0.001),
            elapsed_ms: elapsed.as_millis(),
            current_file: self
                .current_file
                .lock()
                .map(|value| value.clone())
                .unwrap_or_default(),
            message: message.to_string(),
        }
    }

    fn maybe_emit(&self, force: bool, phase: &str, message: &str) {
        if !force {
            let mut last = match self.last_emit.lock() {
                Ok(guard) => guard,
                Err(_) => return,
            };
            let now = Instant::now();
            if now.duration_since(*last).as_millis() < 150 {
                return;
            }
            *last = now;
        } else if let Ok(mut last) = self.last_emit.lock() {
            *last = Instant::now();
        }
        (self.emit)(self.snapshot(phase, message));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::snapshots::{SnapshotRoot, SNAPSHOT_MANIFEST_FILE};
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    fn digest(bytes: &[u8]) -> String {
        use sha2::{Digest, Sha256};
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        format!("{:x}", hasher.finalize())
    }

    fn write_snapshot(
        root: &Path,
        base: &str,
        snapshot: &str,
        scope: &str,
        created: &str,
        files: &[(&str, &[u8])],
        complete: bool,
    ) -> PathBuf {
        let snapshot_dir = root.join(base).join(snapshot);
        fs::create_dir_all(&snapshot_dir).unwrap();
        let mut entries = Vec::new();
        for (backup_path, content) in files {
            let relative = Path::new(backup_path);
            let file_path = snapshot_dir.join(relative);
            fs::create_dir_all(file_path.parent().unwrap()).unwrap();
            fs::write(&file_path, content).unwrap();
            entries.push(SnapshotFile {
                source_root: "C:/source".to_string(),
                source_label: "source".to_string(),
                source_path: format!("C:/source/{backup_path}"),
                backup_path: backup_path.replace('/', std::path::MAIN_SEPARATOR_STR),
                size: content.len() as u64,
                hash: digest(content),
                modified_unix_ms: Some(1_600_000_000_000),
                media: None,
            });
        }
        let manifest = SnapshotManifest {
            version: 1,
            snapshot_id: snapshot.to_string(),
            report_id: "report-1".to_string(),
            scope_id: scope.to_string(),
            created_at: created.to_string(),
            complete,
            source_roots: vec![SnapshotRoot {
                path: "C:/source".to_string(),
                label: "source".to_string(),
            }],
            files: entries,
        };
        fs::write(
            snapshot_dir.join(SNAPSHOT_MANIFEST_FILE),
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();
        snapshot_dir.join(SNAPSHOT_MANIFEST_FILE)
    }

    fn write_summary(manifest_path: &Path) -> PathBuf {
        let manifest = crate::snapshots::parse_snapshot_manifest(manifest_path).unwrap();
        let metadata = fs::metadata(manifest_path).unwrap();
        let summary = SnapshotSummary {
            version: 1,
            snapshot_id: manifest.snapshot_id.clone(),
            report_id: manifest.report_id.clone(),
            scope_id: manifest.scope_id.clone(),
            created_at: manifest.created_at.clone(),
            complete: manifest.complete,
            file_count: manifest.files.len() as u64,
            total_bytes: manifest.files.iter().map(|file| file.size).sum(),
            source_roots: manifest.source_roots.clone(),
            manifest_size: metadata.len(),
            manifest_modified_unix_ms: metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_millis() as u64),
        };
        let path = manifest_path
            .parent()
            .unwrap()
            .join(crate::snapshots::SNAPSHOT_SUMMARY_FILE);
        fs::write(&path, serde_json::to_vec_pretty(&summary).unwrap()).unwrap();
        path
    }

    fn restore_request(
        manifest_path: &Path,
        snapshot_id: &str,
        destination: &Path,
        backup_paths: Option<Vec<String>>,
    ) -> RestoreRequest {
        RestoreRequest {
            job_id: "job-12345678".to_string(),
            manifest_path: manifest_path.display().to_string(),
            snapshot_id: snapshot_id.to_string(),
            destination: destination.display().to_string(),
            backup_paths,
            verify_after_copy: true,
            preserve_timestamps: true,
        }
    }

    fn run(request: &RestoreRequest, cache: &ManifestCache) -> Result<RestoreSummary, String> {
        let manifest = cache.get_or_load(Path::new(&request.manifest_path))?;
        run_restore(
            request,
            manifest,
            Arc::new(AtomicBool::new(false)),
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
    }

    #[test]
    fn discovers_complete_snapshots_across_base_folders() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let cache = ManifestCache::default();
        write_snapshot(
            root,
            "Group A",
            "2026-01-01_10-00-00-aaaa",
            "scope-a",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"a")],
            true,
        );
        write_snapshot(
            root,
            "Group A",
            "2026-01-02_10-00-00-bbbb",
            "scope-a",
            "2026-01-02T10:00:00Z",
            &[("b.txt", b"b")],
            true,
        );
        write_snapshot(
            root,
            "Group B",
            "2026-01-03_10-00-00-cccc",
            "scope-b",
            "2026-01-03T10:00:00Z",
            &[("c.txt", b"c")],
            true,
        );
        write_snapshot(
            root,
            "Group B",
            "pending-ffff",
            "scope-b",
            "2026-01-04T10:00:00Z",
            &[("d.txt", b"d")],
            false,
        );
        let corrupt = root.join("Group B").join("corrupt");
        fs::create_dir_all(&corrupt).unwrap();
        fs::write(corrupt.join(SNAPSHOT_MANIFEST_FILE), b"{not json").unwrap();

        let discovery = discover_snapshots(&cache, &root.display().to_string()).unwrap();
        assert_eq!(discovery.snapshots.len(), 3);
        assert_eq!(
            discovery.snapshots[0].snapshot_id,
            "2026-01-03_10-00-00-cccc"
        );
        assert_eq!(
            discovery.snapshots[2].snapshot_id,
            "2026-01-01_10-00-00-aaaa"
        );
        assert!(!discovery.warnings.is_empty());
    }

    #[test]
    fn discovers_from_all_input_shapes() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let cache = ManifestCache::default();
        let manifest_path = write_snapshot(
            root,
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"a")],
            true,
        );
        let snapshot_dir = manifest_path.parent().unwrap();

        for input in [
            root.to_path_buf(),
            root.join("Group"),
            snapshot_dir.to_path_buf(),
            manifest_path.clone(),
        ] {
            let discovery = discover_snapshots(&cache, &input.display().to_string()).unwrap();
            assert_eq!(discovery.snapshots.len(), 1, "input: {}", input.display());
            assert_eq!(discovery.snapshots[0].snapshot_id, "snap-1");
        }
    }

    #[test]
    fn listing_filters_and_paginates() {
        let workspace = tempfile::tempdir().unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[
                ("docs/report.txt", b"r"),
                ("photos/a.jpg", b"a"),
                ("photos/b.jpg", b"b"),
            ],
            true,
        );
        let manifest = snapshots::load_restorable_manifest(&manifest_path).unwrap();
        let page = restore_file_page(
            &manifest,
            &RestoreFileListRequest {
                manifest_path: manifest_path.display().to_string(),
                offset: 0,
                limit: 1,
                query: "photos".to_string(),
            },
        );
        assert_eq!(page.total, 2);
        assert_eq!(page.files.len(), 1);
        let page = restore_file_page(
            &manifest,
            &RestoreFileListRequest {
                manifest_path: manifest_path.display().to_string(),
                offset: 1,
                limit: 1000,
                query: "photos".to_string(),
            },
        );
        assert_eq!(page.limit, MAX_RESTORE_PAGE_LIMIT);
        assert_eq!(page.files.len(), 1);
    }

    #[test]
    fn rejects_unsafe_backup_paths() {
        assert!(validate_backup_path("../escape.txt").is_err());
        assert!(validate_backup_path("a/../b.txt").is_err());
        assert!(validate_backup_path("/absolute.txt").is_err());
        assert!(validate_backup_path("").is_err());
        #[cfg(windows)]
        {
            assert!(validate_backup_path("C:\\evil.txt").is_err());
            assert!(validate_backup_path("\\\\server\\share\\file.txt").is_err());
            assert!(validate_backup_path("bad:name.txt").is_err());
            assert!(validate_backup_path("trailing.").is_err());
        }
        assert!(validate_backup_path("docs/a.txt").is_ok());
    }

    #[test]
    fn restores_single_root_snapshot_with_relative_layout() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("2024/a.jpg", b"aaa"), ("docs/b.txt", b"bbb")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.restored_files, 2);
        assert_eq!(summary.verified_files, 2);
        assert_eq!(
            fs::read(destination.join("2024").join("a.jpg")).unwrap(),
            b"aaa"
        );
        assert_eq!(
            fs::read(destination.join("docs").join("b.txt")).unwrap(),
            b"bbb"
        );
    }

    #[test]
    fn restores_multi_root_snapshot_under_source_labels() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("Photos/a.jpg", b"a"), ("Docs/b.txt", b"b")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        run(&request, &cache).unwrap();
        assert!(destination.join("Photos").join("a.jpg").is_file());
        assert!(destination.join("Docs").join("b.txt").is_file());
    }

    #[test]
    fn restores_only_selected_files() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("docs/a.txt", b"a"), ("docs/b.txt", b"b")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(
            &manifest_path,
            "snap-1",
            &destination,
            Some(vec!["docs/a.txt".to_string()]),
        );
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.restored_files, 1);
        assert!(destination.join("docs").join("a.txt").is_file());
        assert!(!destination.join("docs").join("b.txt").exists());
    }

    #[test]
    fn skips_existing_files_without_overwriting() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(destination.join("docs")).unwrap();
        fs::write(destination.join("docs").join("a.txt"), b"keep").unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("docs/a.txt", b"new")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.status, "completedWithWarnings");
        assert_eq!(summary.skipped_files, 1);
        assert_eq!(
            fs::read(destination.join("docs").join("a.txt")).unwrap(),
            b"keep"
        );
    }

    #[test]
    fn verification_mismatch_fails_and_removes_temp() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let mut manifest = snapshots::load_restorable_manifest(&manifest_path).unwrap();
        manifest.files[0].hash = "0".repeat(64);
        fs::write(
            &manifest_path,
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.failed_files, 1);
        assert!(!destination.join("a.txt").exists());
        let leftovers: Vec<_> = fs::read_dir(&destination)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert!(leftovers.is_empty());
    }

    #[test]
    fn verification_can_be_disabled() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let mut manifest = snapshots::load_restorable_manifest(&manifest_path).unwrap();
        manifest.files[0].hash = "0".repeat(64);
        fs::write(
            &manifest_path,
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();
        let cache = ManifestCache::default();
        let mut request = restore_request(&manifest_path, "snap-1", &destination, None);
        request.verify_after_copy = false;
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.restored_files, 1);
        assert_eq!(fs::read(destination.join("a.txt")).unwrap(), b"hello");
    }

    #[test]
    fn preserves_source_modified_time() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        run(&request, &cache).unwrap();
        let modified = fs::metadata(destination.join("a.txt"))
            .unwrap()
            .modified()
            .unwrap()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap()
            .as_millis();
        let expected = 1_600_000_000_000u128;
        assert!(
            modified.abs_diff(expected) < 2000,
            "mtime {modified} not close to {expected}"
        );
    }

    #[test]
    fn cancellation_returns_cancelled_summary() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let cache = ManifestCache::default();
        let manifest = cache.get_or_load(&manifest_path).unwrap();
        let request = restore_request(&manifest_path, "snap-1", &destination, None);
        let summary = run_restore(
            &request,
            manifest,
            Arc::new(AtomicBool::new(true)),
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .unwrap();
        assert_eq!(summary.status, "cancelled");
        assert_eq!(summary.restored_files, 0);
    }

    #[test]
    fn unknown_selected_paths_become_warnings() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"a")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(
            &manifest_path,
            "snap-1",
            &destination,
            Some(vec!["a.txt".to_string(), "missing.txt".to_string()]),
        );
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.restored_files, 1);
        assert!(!summary.warnings.is_empty());
    }

    #[test]
    fn refuses_destination_inside_snapshot() {
        let workspace = tempfile::tempdir().unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"a")],
            true,
        );
        let snapshot_dir = manifest_path.parent().unwrap();
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-1", snapshot_dir, None);
        let result = run(&request, &cache);
        assert!(result.is_err());
    }

    #[test]
    fn rejects_snapshot_mismatch_and_empty_selection() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-1",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"a")],
            true,
        );
        let cache = ManifestCache::default();
        let bad_id = restore_request(&manifest_path, "other", &destination, None);
        assert!(run(&bad_id, &cache).is_err());
        let empty = restore_request(&manifest_path, "snap-1", &destination, Some(Vec::new()));
        assert!(run(&empty, &cache).is_err());
    }

    #[test]
    fn hash_algorithm_inference_by_digest_length() {
        assert_eq!(
            HashAlgorithm::from_digest(&"a".repeat(32)),
            Some(HashAlgorithm::Md5)
        );
        assert_eq!(
            HashAlgorithm::from_digest(&"a".repeat(40)),
            Some(HashAlgorithm::Sha1)
        );
        assert_eq!(
            HashAlgorithm::from_digest(&"a".repeat(64)),
            Some(HashAlgorithm::Sha256)
        );
        assert_eq!(HashAlgorithm::from_digest("xyz"), None);
        assert_eq!(HashAlgorithm::from_digest(&"z".repeat(64)), None);
    }

    #[test]
    fn discovery_uses_summary_when_manifest_is_unparsable() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_snapshot(
            dir.path(),
            "base",
            "snap-summary",
            "scope",
            "2026-01-02T00:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        write_summary(&manifest_path);
        let metadata = fs::metadata(&manifest_path).unwrap();
        let original_modified = metadata.modified().unwrap();
        fs::write(&manifest_path, vec![b'x'; metadata.len() as usize]).unwrap();
        let file = fs::OpenOptions::new()
            .write(true)
            .open(&manifest_path)
            .unwrap();
        file.set_times(fs::FileTimes::new().set_modified(original_modified))
            .unwrap();
        drop(file);
        let cache = ManifestCache::default();
        let discovery = discover_snapshots(&cache, dir.path().to_str().unwrap()).unwrap();
        assert_eq!(discovery.snapshots.len(), 1);
        assert_eq!(discovery.snapshots[0].snapshot_id, "snap-summary");
        assert_eq!(discovery.snapshots[0].file_count, 1);
        assert_eq!(discovery.snapshots[0].total_bytes, 5);
    }

    #[test]
    fn stale_summary_falls_back_to_manifest() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_snapshot(
            dir.path(),
            "base",
            "snap-stale",
            "scope",
            "2026-01-02T00:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        write_summary(&manifest_path);
        write_snapshot(
            dir.path(),
            "base",
            "snap-stale",
            "scope",
            "2026-01-02T00:00:00Z",
            &[("a.txt", b"hello"), ("b.txt", b"world")],
            true,
        );
        let cache = ManifestCache::default();
        let discovery = discover_snapshots(&cache, dir.path().to_str().unwrap()).unwrap();
        assert_eq!(discovery.snapshots.len(), 1);
        assert_eq!(discovery.snapshots[0].file_count, 2);
        assert_eq!(discovery.snapshots[0].total_bytes, 10);
    }

    #[test]
    fn unsupported_summary_version_is_ignored() {
        let dir = tempfile::tempdir().unwrap();
        let manifest_path = write_snapshot(
            dir.path(),
            "base",
            "snap-version",
            "scope",
            "2026-01-02T00:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let summary_path = write_summary(&manifest_path);
        let mut value: serde_json::Value =
            serde_json::from_slice(&fs::read(&summary_path).unwrap()).unwrap();
        value["version"] = serde_json::json!(999);
        fs::write(&summary_path, serde_json::to_vec(&value).unwrap()).unwrap();
        let cache = ManifestCache::default();
        let discovery = discover_snapshots(&cache, dir.path().to_str().unwrap()).unwrap();
        assert_eq!(discovery.snapshots.len(), 1);
        assert_eq!(discovery.snapshots[0].snapshot_id, "snap-version");
    }

    #[test]
    fn missing_snapshot_file_fails_item_and_leaves_no_temp() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("restore");
        fs::create_dir_all(&destination).unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-missing-file",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("keep.txt", b"keep"), ("gone.txt", b"gone")],
            true,
        );
        fs::remove_file(manifest_path.parent().unwrap().join("gone.txt")).unwrap();
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-missing-file", &destination, None);
        let summary = run(&request, &cache).unwrap();
        assert_eq!(summary.restored_files, 1);
        assert_eq!(summary.failed_files, 1);
        assert!(destination.join("keep.txt").exists());
        assert!(!destination.join("gone.txt").exists());
        let leftovers: Vec<_> = fs::read_dir(&destination)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.contains("lattice-restore") || name.ends_with(".part"))
            .collect();
        assert!(
            leftovers.is_empty(),
            "temp files left behind: {leftovers:?}"
        );
    }

    #[test]
    fn refuses_destination_that_is_a_file() {
        let workspace = tempfile::tempdir().unwrap();
        let destination = workspace.path().join("not-a-folder");
        fs::write(&destination, b"i am a file").unwrap();
        let manifest_path = write_snapshot(
            workspace.path(),
            "Group",
            "snap-file-destination",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"hello")],
            true,
        );
        let cache = ManifestCache::default();
        let request = restore_request(&manifest_path, "snap-file-destination", &destination, None);
        let error = run(&request, &cache).unwrap_err();
        assert!(error.contains("不是文件夹"), "unexpected error: {error}");
    }

    #[test]
    fn discovery_warns_about_corrupted_manifest() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        write_snapshot(
            root,
            "Group",
            "snap-ok",
            "scope",
            "2026-01-01T10:00:00Z",
            &[("a.txt", b"ok")],
            true,
        );
        let broken_dir = root.join("Group").join("snap-broken");
        fs::create_dir_all(&broken_dir).unwrap();
        fs::write(broken_dir.join(SNAPSHOT_MANIFEST_FILE), b"{ not valid json").unwrap();
        let cache = ManifestCache::default();
        let discovery = discover_snapshots(&cache, root.to_str().unwrap()).unwrap();
        assert_eq!(discovery.snapshots.len(), 1);
        assert_eq!(discovery.snapshots[0].snapshot_id, "snap-ok");
        assert!(discovery
            .warnings
            .iter()
            .any(|warning| warning.contains("已跳过快照")));
    }
}
