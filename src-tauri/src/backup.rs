//! Multi-destination backup orchestration, safe copy, and verification flow.

use crate::models::{
    BackupProgress, BackupRequest, BackupSummary, DestinationSummary, FileOutcome,
    FileTargetResult, ReportDocument, ReportLanguage, ScanManifest, ScanSummary,
};
use crate::report;
use crate::scanner::hash_file_with_pause;
use crate::snapshots;
use crate::sync_ext::{into_inner_recover, MutexRecover};
use crate::system::{inspect_path, paths_overlap};
use fs2::available_space;
use std::collections::{HashMap, HashSet};
use std::fs::{self, File, FileTimes, OpenOptions};
use std::io::{BufReader, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};
use uuid::Uuid;

pub struct BackupJobContext {
    pub scan_summary: ScanSummary,
    pub manifest: ScanManifest,
}

struct ProgressTracker {
    total_files: u64,
    total_bytes: u64,
    processed_files: AtomicU64,
    transferred_bytes: AtomicU64,
    copied_bytes: AtomicU64,
    verified_bytes: AtomicU64,
    started: Instant,
    last_emit: Mutex<Instant>,
    current_file: Mutex<String>,
    active_target: Mutex<String>,
    emit: Arc<dyn Fn(BackupProgress) + Send + Sync>,
}

impl ProgressTracker {
    fn new(
        total_files: u64,
        total_bytes: u64,
        emit: Arc<dyn Fn(BackupProgress) + Send + Sync>,
    ) -> Self {
        Self {
            total_files,
            total_bytes,
            processed_files: AtomicU64::new(0),
            transferred_bytes: AtomicU64::new(0),
            copied_bytes: AtomicU64::new(0),
            verified_bytes: AtomicU64::new(0),
            started: Instant::now(),
            last_emit: Mutex::new(Instant::now() - Duration::from_secs(1)),
            current_file: Mutex::new(String::new()),
            active_target: Mutex::new(String::new()),
            emit,
        }
    }

    fn set_current(&self, target: &str, file: &str) {
        *self.current_file.lock_recover() = file.to_string();
        *self.active_target.lock_recover() = target.to_string();
    }

    fn add_copied(&self, bytes: u64) {
        self.copied_bytes.fetch_add(bytes, Ordering::Relaxed);
        self.transferred_bytes.fetch_add(bytes, Ordering::Relaxed);
        self.maybe_emit(false, "正在复制并写入目标磁盘");
    }

    fn add_verified(&self, bytes: u64) {
        self.verified_bytes.fetch_add(bytes, Ordering::Relaxed);
        self.transferred_bytes.fetch_add(bytes, Ordering::Relaxed);
    }

    fn finish_file(&self, bytes: u64) {
        self.processed_files.fetch_add(1, Ordering::Relaxed);
        if bytes > 0 && self.transferred_bytes.load(Ordering::Relaxed) == 0 {
            self.transferred_bytes.fetch_add(bytes, Ordering::Relaxed);
        }
        self.maybe_emit(true, "正在校验并完成文件");
    }

    fn maybe_emit(&self, force: bool, message: &str) {
        let now = Instant::now();
        let should_emit = {
            let mut last = self.last_emit.lock_recover();
            if force || now.duration_since(*last) >= Duration::from_millis(150) {
                *last = now;
                true
            } else {
                false
            }
        };
        if !should_emit {
            return;
        }
        let elapsed_ms = self.started.elapsed().as_millis();
        let transferred = self.transferred_bytes.load(Ordering::Relaxed);
        let speed = if elapsed_ms == 0 {
            0.0
        } else {
            transferred as f64 * 1000.0 / elapsed_ms as f64
        };
        (self.emit)(BackupProgress {
            phase: "copying".into(),
            processed_files: self.processed_files.load(Ordering::Relaxed),
            total_files: self.total_files,
            copied_bytes: self.copied_bytes.load(Ordering::Relaxed),
            verified_bytes: self.verified_bytes.load(Ordering::Relaxed),
            total_bytes: self.total_bytes,
            speed_bytes_per_second: speed,
            elapsed_ms,
            current_file: self.current_file.lock_recover().clone(),
            active_target: self.active_target.lock_recover().clone(),
            message: message.into(),
        });
    }
}

#[derive(Default)]
struct DestinationCounters {
    copied_files: u64,
    skipped_files: u64,
    added_files: u64,
    modified_files: u64,
    reused_files: u64,
    hardlink_files: u64,
    copy_fallback_files: u64,
    deleted_candidates: u64,
    conflict_files: u64,
    failed_files: u64,
    verified_files: u64,
    copied_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ChangeKind {
    Added,
    Modified,
    Reused,
    DeletedCandidate,
}

impl ChangeKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Added => "added",
            Self::Modified => "modified",
            Self::Reused => "reused",
            Self::DeletedCandidate => "deletedCandidate",
        }
    }
}

#[derive(Debug, Clone)]
struct PreviousFile {
    size: u64,
    hash: String,
    path: PathBuf,
}

pub fn run_backup(
    context: BackupJobContext,
    request: &BackupRequest,
    cancel: Arc<AtomicBool>,
    emit: Arc<dyn Fn(BackupProgress) + Send + Sync>,
    pause: Arc<AtomicBool>,
) -> Result<BackupSummary, String> {
    if request.targets.is_empty() {
        return Err("请至少添加一个目标目录".into());
    }

    let started_at = chrono::Utc::now().to_rfc3339();
    let report_id = Uuid::new_v4().to_string();
    let started = Instant::now();
    let selected: Vec<_> = context
        .manifest
        .files
        .iter()
        .filter(|file| file.selected)
        .cloned()
        .collect();
    if selected.is_empty() {
        return Err("扫描结果中没有可备份文件".into());
    }

    let mut unique_targets = Vec::new();
    let mut canonical_targets = Vec::new();
    for target in &request.targets {
        let path = PathBuf::from(target);
        let canonical = std::fs::canonicalize(&path)
            .map_err(|error| format!("目标目录不可访问 {}：{error}", path.display()))?;
        if !canonical.is_dir() {
            return Err(format!("目标不是目录：{}", path.display()));
        }
        if context
            .manifest
            .roots
            .iter()
            .any(|root| paths_overlap(&root.path, &canonical))
        {
            return Err(format!(
                "目标目录不能位于源目录内部：{}",
                canonical.display()
            ));
        }
        if canonical_targets
            .iter()
            .any(|existing: &PathBuf| existing == &canonical)
        {
            continue;
        }
        canonical_targets.push(canonical);
        unique_targets.push(path);
    }

    let folder_name = sanitize_folder_name(&request.folder_name, &report_id);
    let hash_algorithm = context.manifest.hash_algorithm;
    let selected_bytes: u64 = selected.iter().map(|file| file.size).sum();
    let total_operations = selected.len() as u64 * unique_targets.len() as u64;
    let total_bytes = selected_bytes.saturating_mul(unique_targets.len() as u64);
    let tracker = Arc::new(ProgressTracker::new(total_operations, total_bytes, emit));
    tracker.maybe_emit(true, "正在准备多目标写入");

    let outcomes = Mutex::new(Vec::<FileOutcome>::new());
    let fatal_errors = Mutex::new(Vec::<String>::new());
    let summaries = Mutex::new(Vec::<DestinationSummary>::new());
    let report_id_ref = &report_id;

    std::thread::scope(|scope| {
        let mut handles = Vec::new();
        for target in &unique_targets {
            let selected_ref = &selected;
            let manifest_ref = &context.manifest;
            let folder_ref = &folder_name;
            let tracker_ref = Arc::clone(&tracker);
            let cancel_ref = Arc::clone(&cancel);
            let pause_ref = Arc::clone(&pause);
            let outcomes_ref = &outcomes;
            let fatal_ref = &fatal_errors;
            let summaries_ref = &summaries;
            handles.push(scope.spawn(move || {
                let result = run_destination(
                    target,
                    selected_ref,
                    manifest_ref,
                    folder_ref,
                    report_id_ref,
                    request,
                    &cancel_ref,
                    &pause_ref,
                    &tracker_ref,
                    outcomes_ref,
                    hash_algorithm,
                );
                match result {
                    Ok(summary) => summaries_ref.lock_recover().push(summary),
                    Err(error) => fatal_ref
                        .lock_recover()
                        .push(format!("{}：{error}", target.display())),
                }
            }));
        }
        for handle in handles {
            if let Err(error) = handle.join() {
                fatal_errors
                    .lock_recover()
                    .push(format!("目标工作线程异常退出：{error:?}"));
            }
        }
    });

    if cancel.load(Ordering::Relaxed) {
        return Err("备份已取消".into());
    }
    let mut warnings = context.scan_summary.warnings.clone();
    warnings.extend(into_inner_recover(fatal_errors));
    let mut destination_summaries = into_inner_recover(summaries);
    destination_summaries.sort_by(|a, b| a.root.cmp(&b.root));
    for destination in &destination_summaries {
        warnings.extend(destination.warnings.iter().cloned());
    }
    let mut file_outcomes = into_inner_recover(outcomes);
    file_outcomes.sort_by(|a, b| a.source_path.cmp(&b.source_path));

    let elapsed_ms = started.elapsed().as_millis();
    let finished_at = chrono::Utc::now().to_rfc3339();
    let has_failures = destination_summaries.len() != unique_targets.len()
        || destination_summaries
            .iter()
            .any(|summary| summary.failed_files > 0 || summary.conflict_files > 0);
    let mut final_status = if has_failures {
        "completedWithWarnings"
    } else {
        "completed"
    };

    let document = ReportDocument {
        report_id: &report_id,
        started_at: &started_at,
        finished_at: &finished_at,
        status: final_status,
        scan: &context.scan_summary,
        destinations: &destination_summaries,
        files: &file_outcomes,
        warnings: &warnings,
        verify_after_copy: request.verify_after_copy,
        media_frame_count: request.media_frame_count.clamp(1, 10),
        report_language: request.report_language,
        report_logo_path: request.report_logo_path.as_deref(),
    };
    let artifacts = match report::write_reports(&document, &destination_summaries) {
        Ok(artifacts) => artifacts,
        Err(error) => {
            warnings.push(match request.report_language {
                ReportLanguage::ZhCn => format!("数据已安全写入，但完整报告生成失败：{error}"),
                _ => {
                    format!("Data was written safely, but full report generation failed: {error}")
                }
            });
            final_status = "completedWithWarnings";
            Vec::new()
        }
    };

    (tracker.emit)(BackupProgress {
        phase: "complete".into(),
        processed_files: total_operations,
        total_files: total_operations,
        copied_bytes: tracker.copied_bytes.load(Ordering::Relaxed),
        verified_bytes: tracker.verified_bytes.load(Ordering::Relaxed),
        total_bytes,
        speed_bytes_per_second: if elapsed_ms > 0 {
            tracker.transferred_bytes.load(Ordering::Relaxed) as f64 * 1000.0 / elapsed_ms as f64
        } else {
            0.0
        },
        elapsed_ms,
        current_file: String::new(),
        active_target: String::new(),
        message: "备份、校验与报告均已完成".into(),
    });

    Ok(BackupSummary {
        report_id,
        started_at,
        finished_at,
        status: final_status.into(),
        source_count: context.manifest.roots.len(),
        selected_files: selected.len(),
        selected_bytes,
        duplicate_files: context.scan_summary.duplicate_count,
        duplicate_bytes: context.scan_summary.duplicate_bytes,
        destination_count: unique_targets.len(),
        elapsed_ms,
        hash_algorithm: context.scan_summary.hash_algorithm.clone(),
        verify_after_copy: request.verify_after_copy,
        destinations: destination_summaries,
        artifacts,
        warnings,
    })
}

#[allow(clippy::too_many_arguments)]
fn run_destination(
    target: &Path,
    files: &[crate::models::FileRecord],
    manifest: &ScanManifest,
    folder_name: &str,
    report_id: &str,
    request: &BackupRequest,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    tracker: &Arc<ProgressTracker>,
    outcomes: &Mutex<Vec<FileOutcome>>,
    hash_algorithm: crate::models::HashAlgorithm,
) -> Result<DestinationSummary, String> {
    let destination_started = Instant::now();
    let profile = inspect_path(&target.display().to_string());
    let snapshot_workspace = snapshots::prepare_workspace(target, folder_name, manifest)?;
    let previous_files = build_previous_file_map(&snapshot_workspace);
    let total_bytes = files.iter().map(|file| file.size).sum::<u64>();
    let incremental_bytes = files
        .iter()
        .filter(|file| {
            let key = snapshots::path_key(&snapshots::backup_relative_path(manifest, file));
            !previous_files.get(&key).is_some_and(|previous| {
                previous.size == file.size && previous.hash == file.hash && previous.path.is_file()
            })
        })
        .map(|file| file.size)
        .sum::<u64>();
    let required = if profile.transport == "local" {
        incremental_bytes
    } else {
        total_bytes
    }
    .saturating_add(16 * 1024 * 1024);
    if available_space(target).map_err(|error| format!("无法读取目标可用空间：{error}"))? < required
    {
        return Err(format!(
            "目标可用空间不足，需要至少 {}",
            format_bytes(required)
        ));
    }

    let job_root = snapshot_workspace.work_root.clone();
    let current_keys = files
        .iter()
        .map(|file| snapshots::path_key(&snapshots::backup_relative_path(manifest, file)))
        .collect::<HashSet<_>>();

    let counters = Arc::new(Mutex::new(DestinationCounters::default()));
    let next = Arc::new(AtomicUsize::new(0));
    let worker_count = profile.recommended_workers.min(files.len()).max(1);
    let target_label = target.display().to_string();
    let job_root_ref = &job_root;
    let manifest_ref = manifest;
    let previous_files_ref = &previous_files;
    let counters_ref = Arc::clone(&counters);
    let next_ref = Arc::clone(&next);
    let tracker_ref = Arc::clone(tracker);
    let target_label_ref = &target_label;

    std::thread::scope(|scope| {
        for _ in 0..worker_count {
            let counters_worker = Arc::clone(&counters_ref);
            let next_worker = Arc::clone(&next_ref);
            let tracker_worker = Arc::clone(&tracker_ref);
            scope.spawn(move || loop {
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                let index = next_worker.fetch_add(1, Ordering::Relaxed);
                if index >= files.len() {
                    break;
                }
                let file = &files[index];
                let target_path = build_target_path(job_root_ref, manifest_ref, file);
                let relative_key =
                    snapshots::path_key(&snapshots::backup_relative_path(manifest_ref, file));
                let previous_file = previous_files_ref.get(&relative_key);
                let change_kind = match previous_file {
                    Some(previous) if previous.size == file.size && previous.hash == file.hash => {
                        ChangeKind::Reused
                    }
                    Some(_) => ChangeKind::Modified,
                    None => ChangeKind::Added,
                };
                tracker_worker
                    .set_current(target_label_ref, &file.absolute_path.display().to_string());
                let (target_result, reuse_method) = process_destination_file(
                    file,
                    &target_path,
                    change_kind,
                    previous_file,
                    request,
                    cancel,
                    pause,
                    &tracker_worker,
                    profile.recommended_buffer_bytes,
                    &counters_worker,
                    hash_algorithm,
                    target_label_ref,
                );
                outcomes.lock_recover().push(FileOutcome {
                    source_root: file.source_root.display().to_string(),
                    source_path: file.absolute_path.display().to_string(),
                    relative_path: file.relative_path.display().to_string(),
                    size: file.size,
                    source_hash: file.hash.clone(),
                    change_kind: change_kind.as_str().into(),
                    reuse_method,
                    targets: vec![target_result],
                    media: file.media.clone(),
                });
                tracker_worker.finish_file(file.size);
            });
        }
    });
    if cancel.load(Ordering::Relaxed) {
        return Err("备份已取消".into());
    }

    let mut counters = counters.lock_recover().clone_values();
    let complete = counters.failed_files == 0 && counters.conflict_files == 0;
    let finalized =
        snapshots::finalize_workspace(&snapshot_workspace, report_id, manifest, files, complete)?;
    remap_outcome_paths(
        outcomes,
        &target_label,
        &snapshot_workspace.work_root,
        &finalized.job_root,
    );
    if complete {
        if let Some(previous) = &snapshot_workspace.previous {
            let previous_root = snapshot_workspace
                .previous_root
                .as_ref()
                .expect("previous root with manifest");
            for file in &previous.files {
                let key = snapshots::path_key(Path::new(&file.backup_path));
                if current_keys.contains(&key) {
                    continue;
                }
                counters.deleted_candidates += 1;
                outcomes.lock_recover().push(FileOutcome {
                    source_root: file.source_root.clone(),
                    source_path: file.source_path.clone(),
                    relative_path: file.backup_path.clone(),
                    size: file.size,
                    source_hash: file.hash.clone(),
                    change_kind: ChangeKind::DeletedCandidate.as_str().into(),
                    reuse_method: None,
                    targets: vec![FileTargetResult {
                        target_root: target_label.clone(),
                        target_path: previous_root.join(&file.backup_path).display().to_string(),
                        status: "deletedCandidate".into(),
                        change_kind: ChangeKind::DeletedCandidate.as_str().into(),
                        reuse_method: None,
                        verified_hash: None,
                        error: None,
                        attempts: 0,
                        resumed_bytes: 0,
                    }],
                    media: None,
                });
            }
        }
    }
    let mut retention_deleted = Vec::new();
    let mut destination_warnings = Vec::new();
    if complete && request.retention_enabled {
        let (removed, mut warnings) = snapshots::prune_snapshots(
            &snapshot_workspace.base_root,
            &snapshot_workspace.scope_id,
            request.retention_keep_snapshots,
            &finalized.snapshot_id,
        );
        retention_deleted = removed;
        destination_warnings.append(&mut warnings);
    }
    let elapsed_ms = destination_started.elapsed().as_millis();
    Ok(DestinationSummary {
        root: target.display().to_string(),
        job_root: finalized.job_root.display().to_string(),
        snapshot_id: finalized.snapshot_id,
        snapshot_manifest_path: finalized.manifest_path.display().to_string(),
        previous_snapshot_id: finalized.previous_snapshot_id,
        transport: profile.transport,
        workers: worker_count,
        buffer_bytes: profile.recommended_buffer_bytes,
        copied_files: counters.copied_files,
        skipped_files: counters.skipped_files,
        added_files: counters.added_files,
        modified_files: counters.modified_files,
        reused_files: counters.reused_files,
        hardlink_files: counters.hardlink_files,
        copy_fallback_files: counters.copy_fallback_files,
        deleted_candidates: counters.deleted_candidates,
        retention_deleted_snapshots: retention_deleted,
        warnings: destination_warnings,
        conflict_files: counters.conflict_files,
        failed_files: counters.failed_files,
        verified_files: counters.verified_files,
        copied_bytes: counters.copied_bytes,
        elapsed_ms,
        average_speed_bytes_per_second: if elapsed_ms > 0 {
            counters.copied_bytes as f64 * 1000.0 / elapsed_ms as f64
        } else {
            0.0
        },
    })
}

impl DestinationCounters {
    fn clone_values(&self) -> Self {
        Self {
            copied_files: self.copied_files,
            skipped_files: self.skipped_files,
            added_files: self.added_files,
            modified_files: self.modified_files,
            reused_files: self.reused_files,
            hardlink_files: self.hardlink_files,
            copy_fallback_files: self.copy_fallback_files,
            deleted_candidates: self.deleted_candidates,
            conflict_files: self.conflict_files,
            failed_files: self.failed_files,
            verified_files: self.verified_files,
            copied_bytes: self.copied_bytes,
        }
    }
}

fn build_previous_file_map(
    workspace: &snapshots::SnapshotWorkspace,
) -> HashMap<String, PreviousFile> {
    let (Some(previous), Some(root)) = (&workspace.previous, &workspace.previous_root) else {
        return HashMap::new();
    };
    previous
        .files
        .iter()
        .map(|file| {
            (
                snapshots::path_key(Path::new(&file.backup_path)),
                PreviousFile {
                    size: file.size,
                    hash: file.hash.clone(),
                    path: root.join(&file.backup_path),
                },
            )
        })
        .collect()
}

#[allow(clippy::too_many_arguments)]
fn process_destination_file(
    file: &crate::models::FileRecord,
    target_path: &Path,
    change_kind: ChangeKind,
    previous_file: Option<&PreviousFile>,
    request: &BackupRequest,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    tracker: &ProgressTracker,
    buffer_bytes: u64,
    counters: &Mutex<DestinationCounters>,
    hash_algorithm: crate::models::HashAlgorithm,
    target_label: &str,
) -> (FileTargetResult, Option<String>) {
    match change_kind {
        ChangeKind::Added | ChangeKind::Modified => {
            {
                let mut values = counters.lock_recover();
                if change_kind == ChangeKind::Added {
                    values.added_files += 1;
                } else {
                    values.modified_files += 1;
                }
            }
            match copy_one_file(
                file,
                target_path,
                request,
                cancel,
                pause,
                tracker,
                buffer_bytes,
                counters,
                hash_algorithm,
            ) {
                Ok((status, verified_hash, attempts, resumed_bytes)) => (
                    FileTargetResult {
                        target_root: target_label.into(),
                        target_path: target_path.display().to_string(),
                        status,
                        change_kind: change_kind.as_str().into(),
                        reuse_method: None,
                        verified_hash,
                        error: None,
                        attempts,
                        resumed_bytes,
                    },
                    None,
                ),
                Err(error) => {
                    counters.lock_recover().failed_files += 1;
                    (
                        failed_target_result(target_label, target_path, change_kind, None, error),
                        None,
                    )
                }
            }
        }
        ChangeKind::Reused => {
            match reuse_unchanged_file(
                file,
                target_path,
                previous_file,
                request,
                cancel,
                pause,
                tracker,
                buffer_bytes,
                counters,
                hash_algorithm,
            ) {
                Ok((status, verified_hash, attempts, resumed_bytes, method)) => {
                    if status != "conflict" {
                        let mut values = counters.lock_recover();
                        values.reused_files += 1;
                        match method.as_str() {
                            "hardLink" => values.hardlink_files += 1,
                            "copyFallback" | "sourceCopy" => {
                                values.copy_fallback_files += 1;
                            }
                            _ => {}
                        }
                    }
                    (
                        FileTargetResult {
                            target_root: target_label.into(),
                            target_path: target_path.display().to_string(),
                            status,
                            change_kind: change_kind.as_str().into(),
                            reuse_method: Some(method.clone()),
                            verified_hash,
                            error: None,
                            attempts,
                            resumed_bytes,
                        },
                        Some(method),
                    )
                }
                Err(error) => {
                    counters.lock_recover().failed_files += 1;
                    (
                        failed_target_result(target_label, target_path, change_kind, None, error),
                        None,
                    )
                }
            }
        }
        ChangeKind::DeletedCandidate => unreachable!("deleted candidates have no source operation"),
    }
}

fn failed_target_result(
    target_label: &str,
    target_path: &Path,
    change_kind: ChangeKind,
    reuse_method: Option<String>,
    error: String,
) -> FileTargetResult {
    FileTargetResult {
        target_root: target_label.into(),
        target_path: target_path.display().to_string(),
        status: "failed".into(),
        change_kind: change_kind.as_str().into(),
        reuse_method,
        verified_hash: None,
        error: Some(error),
        attempts: 4,
        resumed_bytes: 0,
    }
}

#[allow(clippy::too_many_arguments)]
fn reuse_unchanged_file(
    file: &crate::models::FileRecord,
    target_path: &Path,
    previous_file: Option<&PreviousFile>,
    request: &BackupRequest,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    tracker: &ProgressTracker,
    buffer_bytes: u64,
    counters: &Mutex<DestinationCounters>,
    hash_algorithm: crate::models::HashAlgorithm,
) -> Result<(String, Option<String>, u32, u64, String), String> {
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建 {}：{error}", parent.display()))?;
    }

    if target_path.is_file() {
        let size = fs::metadata(target_path)
            .map_err(|error| format!("无法检查续传文件：{error}"))?
            .len();
        if size == file.size {
            if request.verify_after_copy {
                let hash =
                    hash_file_with_pause(target_path, hash_algorithm, Some(cancel), Some(pause))?;
                if hash == file.hash {
                    tracker.add_verified(file.size);
                    let mut values = counters.lock_recover();
                    values.skipped_files += 1;
                    values.verified_files += 1;
                    return Ok((
                        "reusedResumedVerified".into(),
                        Some(hash),
                        1,
                        0,
                        "resumedExisting".into(),
                    ));
                }
                fs::remove_file(target_path)
                    .map_err(|error| format!("无法替换校验失败的续传文件：{error}"))?;
            } else {
                let mut values = counters.lock_recover();
                values.skipped_files += 1;
                return Ok((
                    "reusedResumedUnverified".into(),
                    None,
                    1,
                    0,
                    "resumedExisting".into(),
                ));
            }
        } else {
            fs::remove_file(target_path)
                .map_err(|error| format!("无法替换不完整的续传文件：{error}"))?;
        }
    }

    if let Some(previous) = previous_file
        .filter(|item| item.size == file.size && item.hash == file.hash && item.path.is_file())
    {
        if fs::hard_link(&previous.path, target_path).is_ok() {
            return Ok(("reusedHardLink".into(), None, 1, 0, "hardLink".into()));
        }

        let mut reuse_record = file.clone();
        reuse_record.absolute_path = previous.path.clone();
        let result = copy_one_file(
            &reuse_record,
            target_path,
            request,
            cancel,
            pause,
            tracker,
            buffer_bytes,
            counters,
            hash_algorithm,
        );
        return match result {
            Ok((status, verified_hash, attempts, resumed_bytes)) => {
                let mapped = match status.as_str() {
                    "copiedVerified" | "verifiedExisting" => "reusedCopyFallbackVerified",
                    "conflict" => "conflict",
                    _ => "reusedCopyFallbackUnverified",
                };
                Ok((
                    mapped.into(),
                    verified_hash,
                    attempts,
                    resumed_bytes,
                    "copyFallback".into(),
                ))
            }
            Err(error) => Err(error),
        };
    }

    match copy_one_file(
        file,
        target_path,
        request,
        cancel,
        pause,
        tracker,
        buffer_bytes,
        counters,
        hash_algorithm,
    ) {
        Ok((status, verified_hash, attempts, resumed_bytes)) => {
            let mapped = match status.as_str() {
                "copiedVerified" | "verifiedExisting" => "reusedSourceCopyVerified",
                "conflict" => "conflict",
                _ => "reusedSourceCopyUnverified",
            };
            Ok((
                mapped.into(),
                verified_hash,
                attempts,
                resumed_bytes,
                "sourceCopy".into(),
            ))
        }
        Err(error) => Err(error),
    }
}

fn remap_outcome_paths(
    outcomes: &Mutex<Vec<FileOutcome>>,
    target_label: &str,
    work_root: &Path,
    final_root: &Path,
) {
    let mut outcomes = outcomes.lock_recover();
    for outcome in outcomes.iter_mut() {
        for target in &mut outcome.targets {
            if target.target_root != target_label {
                continue;
            }
            if let Ok(relative) = Path::new(&target.target_path).strip_prefix(work_root) {
                target.target_path = final_root.join(relative).display().to_string();
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn copy_one_file(
    file: &crate::models::FileRecord,
    target_path: &Path,
    request: &BackupRequest,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    tracker: &ProgressTracker,
    buffer_bytes: u64,
    counters: &Mutex<DestinationCounters>,
    hash_algorithm: crate::models::HashAlgorithm,
) -> Result<(String, Option<String>, u32, u64), String> {
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建 {}：{error}", parent.display()))?;
    }

    if target_path.is_file() {
        let destination_size = fs::metadata(target_path)
            .map_err(|error| format!("无法检查已存在文件：{error}"))?
            .len();
        if destination_size == file.size {
            if request.verify_after_copy {
                let destination_hash =
                    hash_file_with_pause(target_path, hash_algorithm, Some(cancel), Some(pause))?;
                if destination_hash == file.hash {
                    tracker.add_verified(file.size);
                    let mut values = counters.lock_recover();
                    values.skipped_files += 1;
                    values.verified_files += 1;
                    return Ok(("verifiedExisting".into(), Some(destination_hash), 1, 0));
                }
            } else {
                let mut values = counters.lock_recover();
                values.skipped_files += 1;
                return Ok(("existingUnverified".into(), None, 1, 0));
            }
        }
        counters.lock_recover().conflict_files += 1;
        return Ok(("conflict".into(), None, 1, 0));
    }
    if target_path.exists() {
        counters.lock_recover().conflict_files += 1;
        return Ok(("conflict".into(), None, 1, 0));
    }

    let file_name = target_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("file");
    let temporary_path = target_path.with_file_name(format!(".{file_name}.lattice-part"));
    let mut last_error = None;
    let mut recovered_bytes = 0_u64;

    for attempt in 0..4 {
        wait_while_paused(pause, cancel)?;
        if cancel.load(Ordering::Relaxed) {
            return Err("备份已取消".into());
        }
        let source_size = fs::metadata(&file.absolute_path)
            .map_err(|error| format!("无法读取源文件信息：{error}"))?
            .len();
        if source_size != file.size {
            let _ = fs::remove_file(&temporary_path);
            return Err("源文件在扫描后发生变化，请重新扫描后再备份".into());
        }

        let existing_bytes = fs::metadata(&temporary_path)
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        if existing_bytes > file.size {
            let _ = fs::remove_file(&temporary_path);
        } else if existing_bytes > 0 && attempt == 0 {
            // Account for bytes recovered from an interrupted transfer.
            tracker.add_copied(existing_bytes);
            recovered_bytes = existing_bytes;
        }

        match copy_stream(
            &file.absolute_path,
            &temporary_path,
            buffer_bytes,
            cancel,
            pause,
            tracker,
        ) {
            Ok(()) => {
                let destination_hash = if request.verify_after_copy {
                    match hash_file_with_pause(
                        &temporary_path,
                        hash_algorithm,
                        Some(cancel),
                        Some(pause),
                    ) {
                        Ok(hash) if hash == file.hash => {
                            tracker.add_verified(file.size);
                            Some(hash)
                        }
                        Ok(_) => {
                            let _ = fs::remove_file(&temporary_path);
                            last_error = Some("内容指纹校验不一致，准备重新传输".to_string());
                            if attempt < 3 {
                                std::thread::sleep(Duration::from_millis(
                                    300 * (attempt + 1) as u64,
                                ));
                                continue;
                            }
                            break;
                        }
                        Err(error) => {
                            last_error = Some(format!("副本校验失败：{error}"));
                            if attempt < 3 {
                                std::thread::sleep(Duration::from_millis(
                                    300 * (attempt + 1) as u64,
                                ));
                                continue;
                            }
                            break;
                        }
                    }
                } else {
                    None
                };

                if request.preserve_timestamps {
                    if let Some(modified_ms) = file.modified_unix_ms {
                        if let Some(modified) = SystemTime::UNIX_EPOCH
                            .checked_add(Duration::from_millis(modified_ms as u64))
                        {
                            if let Ok(handle) = OpenOptions::new().write(true).open(&temporary_path)
                            {
                                let _ = handle.set_times(FileTimes::new().set_modified(modified));
                            }
                        }
                    }
                }
                if let Err(error) = publish_temp_file(&temporary_path, target_path) {
                    last_error = Some(format!("无法完成副本重命名：{error}"));
                    if attempt < 3 {
                        std::thread::sleep(Duration::from_millis(300 * (attempt + 1) as u64));
                        continue;
                    }
                    break;
                }
                let mut values = counters.lock_recover();
                values.copied_files += 1;
                values.copied_bytes += file.size;
                if destination_hash.is_some() {
                    values.verified_files += 1;
                }
                return Ok((
                    if destination_hash.is_some() {
                        "copiedVerified".into()
                    } else {
                        "copiedUnverified".into()
                    },
                    destination_hash,
                    attempt as u32 + 1,
                    recovered_bytes,
                ));
            }
            Err(error) => {
                last_error = Some(error);
                if attempt < 3 {
                    std::thread::sleep(Duration::from_millis(300 * (attempt + 1) as u64));
                }
            }
        }
    }

    Err(format!(
        "文件传输失败，已保留断点供下次续传：{}",
        last_error.unwrap_or_else(|| "未知错误".into())
    ))
}

fn wait_while_paused(pause: &AtomicBool, cancel: &AtomicBool) -> Result<(), String> {
    while pause.load(Ordering::Relaxed) {
        if cancel.load(Ordering::Relaxed) {
            return Err("备份已取消".into());
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("备份已取消".into());
    }
    Ok(())
}

fn copy_stream(
    source: &Path,
    destination: &Path,
    buffer_bytes: u64,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    tracker: &ProgressTracker,
) -> Result<(), String> {
    let input =
        File::open(source).map_err(|error| format!("无法读取 {}：{error}", source.display()))?;
    let existing_bytes = fs::metadata(destination)
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let mut input = input;
    input
        .seek(SeekFrom::Start(existing_bytes))
        .map_err(|error| format!("无法恢复断点位置：{error}"))?;
    let output = OpenOptions::new()
        .append(true)
        .create(true)
        .open(destination)
        .map_err(|error| format!("无法创建临时副本 {}：{error}", destination.display()))?;
    let mut reader = BufReader::with_capacity(buffer_bytes as usize, input);
    let mut writer = BufWriter::with_capacity(buffer_bytes as usize, output);
    let mut buffer = vec![0_u8; buffer_bytes as usize];
    let mut bytes_since_sync = 0_u64;
    const SYNC_INTERVAL: u64 = 256 * 1024 * 1024;
    loop {
        wait_while_paused(pause, cancel)?;
        if cancel.load(Ordering::Relaxed) {
            return Err("备份已取消".into());
        }
        let read = reader
            .read(&mut buffer)
            .map_err(|error| format!("读取源文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        writer
            .write_all(&buffer[..read])
            .map_err(|error| format!("写入目标文件失败：{error}"))?;
        tracker.add_copied(read as u64);
        bytes_since_sync += read as u64;
        if bytes_since_sync >= SYNC_INTERVAL {
            writer
                .flush()
                .map_err(|error| format!("刷新断点数据失败：{error}"))?;
            writer
                .get_ref()
                .sync_data()
                .map_err(|error| format!("写入磁盘断点失败：{error}"))?;
            bytes_since_sync = 0;
        }
    }
    writer
        .flush()
        .map_err(|error| format!("刷新目标文件失败：{error}"))?;
    writer
        .get_ref()
        .sync_all()
        .map_err(|error| format!("同步目标磁盘失败：{error}"))?;
    Ok(())
}

fn build_target_path(
    job_root: &Path,
    manifest: &ScanManifest,
    file: &crate::models::FileRecord,
) -> PathBuf {
    if manifest.roots.len() == 1 {
        job_root.join(&file.relative_path)
    } else {
        job_root.join(&file.source_label).join(&file.relative_path)
    }
}

/// Publish a fully synced temporary copy under its final name.
///
/// On Windows `fs::rename` does not flush the directory entry, so a crash
/// shortly after a "successful" backup could still lose the new name. The
/// write-through move closes that window; other platforms already make rename
/// durable enough for the snapshot workflow.
fn publish_temp_file(from: &Path, to: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};
        let from_wide: Vec<u16> = from
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let to_wide: Vec<u16> = to
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let result =
            unsafe { MoveFileExW(from_wide.as_ptr(), to_wide.as_ptr(), MOVEFILE_WRITE_THROUGH) };
        if result == 0 {
            return Err(std::io::Error::last_os_error());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        fs::rename(from, to)
    }
}

fn sanitize_folder_name(value: &str, report_id: &str) -> String {
    let provided = value.trim();
    let base = if provided.is_empty() {
        format!(
            "Lattice Backup {}",
            chrono::Local::now().format("%Y-%m-%d %H-%M")
        )
    } else {
        provided.to_string()
    };
    let sanitized: String = base
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '\0' => '_',
            control if control.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = sanitized.trim().trim_end_matches('.');
    if trimmed.is_empty() {
        format!("Lattice Backup {}", &report_id[..8])
    } else {
        trimmed.chars().take(120).collect()
    }
}

fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    format!("{value:.1} {}", UNITS[unit])
}

#[cfg(test)]
mod tests {
    use super::{run_backup, BackupJobContext};
    use crate::models::{
        BackupRequest, DuplicatePolicy, FileRecord, HashAlgorithm, ReportLanguage, ScanRequest,
    };
    use crate::scanner::scan_job;
    use crate::sync_ext::MutexRecover;
    use std::fs;
    use std::io::{Read, Seek};
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    #[test]
    fn scans_deduplicates_copies_and_verifies_to_two_targets() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("source");
        let target_one = workspace.path().join("target-one");
        let target_two = workspace.path().join("target-two");
        fs::create_dir_all(source.join("nested")).unwrap();
        fs::create_dir_all(&target_one).unwrap();
        fs::create_dir_all(&target_two).unwrap();
        fs::write(source.join("first.txt"), b"same content").unwrap();
        fs::write(source.join("nested").join("second.txt"), b"same content").unwrap();
        fs::write(source.join("unique.txt"), b"a different file").unwrap();

        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        assert_eq!(scan_summary.file_count, 3);
        assert_eq!(scan_summary.duplicate_count, 1);

        let request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![
                target_one.display().to_string(),
                target_two.display().to_string(),
            ],
            folder_name: "verified-backup".into(),
            verify_after_copy: true,
            preserve_timestamps: true,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let summary = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &request,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();

        assert_eq!(summary.destination_count, 2);
        assert_eq!(summary.destinations.len(), 2);
        assert!(summary
            .destinations
            .iter()
            .all(|destination| destination.copied_files == 2
                && destination.verified_files == 2
                && destination.failed_files == 0));
        assert!(Path::new(&summary.destinations[0].job_root)
            .join("unique.txt")
            .is_file());
        assert!(!Path::new(&summary.destinations[1].job_root)
            .join("nested")
            .join("second.txt")
            .is_file());
        assert!(summary.artifacts.iter().all(|artifact| {
            Path::new(&artifact.html_path).is_file()
                && Path::new(&artifact.json_path).is_file()
                && Path::new(&artifact.csv_path).is_file()
                && Path::new(&artifact.pdf_path).is_file()
                && Path::new(&artifact.xlsx_path).is_file()
        }));
        let first_artifact = &summary.artifacts[0];
        let html = fs::read_to_string(&first_artifact.html_path).unwrap();
        assert!(html.contains("备份完整性报告"));
        let csv = fs::read_to_string(&first_artifact.csv_path).unwrap();
        assert!(csv.starts_with("\u{feff}变更,状态,复用方式,源文件,目标文件"));
    }

    #[test]
    fn media_report_contains_frame_sequence_pdf_and_spreadsheet() {
        if !crate::media::ffmpeg_tools_available() {
            eprintln!("FFmpeg unavailable; skipping media report test");
            return;
        }

        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("media-source");
        let target = workspace.path().join("media-target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        let video = source.join("clip.mp4");
        let status = std::process::Command::new(crate::media::resolve_tool("ffmpeg"))
            .args([
                "-nostdin",
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=320x180:rate=25",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:sample_rate=48000",
                "-t",
                "3",
                "-c:v",
                "mpeg4",
                "-c:a",
                "aac",
            ])
            .arg(&video)
            .status()
            .unwrap();
        assert!(status.success());

        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        assert_eq!(scan_summary.media_count, 1);
        assert_eq!(scan_summary.video_count, 1);
        assert_eq!(scan_summary.audio_count, 0);
        assert!(manifest.files[0]
            .media
            .as_ref()
            .and_then(|media| media.audio.as_ref())
            .is_some());

        let request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: "media-report".into(),
            verify_after_copy: true,
            preserve_timestamps: true,
            media_frame_count: 5,
            report_language: ReportLanguage::EnUs,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let summary = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &request,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        let artifact = &summary.artifacts[0];
        assert!(Path::new(&artifact.pdf_path).is_file());
        assert!(Path::new(&artifact.xlsx_path).is_file());
        assert_eq!(&fs::read(&artifact.pdf_path).unwrap()[..4], b"%PDF");
        assert_eq!(&fs::read(&artifact.xlsx_path).unwrap()[..2], b"PK");

        let html = fs::read_to_string(&artifact.html_path).unwrap();
        assert!(html.contains("Backup Integrity Report"));
        assert!(html.contains("Snapshot reuse"));
        assert!(!html.contains("删除候选"));
        assert!(html.contains("Media"));
        assert!(html.contains("<img"));
        assert!(html.contains("frame-grid"));
        assert!(html.contains("5 consecutive frames"));
        assert!(html.contains("class=\"lightbox\""));
        assert!(html.contains("data-caption"));
        let csv = fs::read_to_string(&artifact.csv_path).unwrap();
        assert!(csv.starts_with("\u{feff}Change,Status,Reuse method,Source,Target"));
        assert!(csv.contains("Verified"));
        assert!(csv.contains("Video"));
        let json: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&artifact.json_path).unwrap()).unwrap();
        assert_eq!(json["thumbnailsGenerated"], 5);
        assert_eq!(json["mediaFiles"], 1);

        if std::env::var_os("LATTICE_KEEP_REPORT").is_some() {
            let output = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tmp/test-media-report");
            fs::create_dir_all(&output).unwrap();
            fs::copy(&artifact.pdf_path, output.join("report.pdf")).unwrap();
            fs::copy(&artifact.xlsx_path, output.join("report.xlsx")).unwrap();
            fs::copy(&artifact.html_path, output.join("report.html")).unwrap();
            fs::copy(&artifact.csv_path, output.join("report.csv")).unwrap();
            fs::copy(&artifact.json_path, output.join("report.json")).unwrap();
            let report_root = Path::new(&artifact.html_path).parent().unwrap();
            let source_assets = report_root.join("assets");
            let output_assets = output.join("assets");
            fs::create_dir_all(&output_assets).unwrap();
            for entry in fs::read_dir(source_assets).unwrap() {
                let entry = entry.unwrap();
                if entry.path().is_file() {
                    fs::copy(entry.path(), output_assets.join(entry.file_name())).unwrap();
                }
            }
        }
    }

    #[test]
    #[ignore = "manual large-file stability test"]
    fn manual_large_file_stability() {
        let size_gb = std::env::var("LATTICE_STRESS_SIZE_GB")
            .ok()
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(1)
            .max(1);
        let stress_root = std::env::var_os("LATTICE_STRESS_ROOT")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        fs::create_dir_all(&stress_root).unwrap();
        let workspace = tempfile::Builder::new()
            .prefix(&format!("lattice-stress-{size_gb}gb-"))
            .tempdir_in(&stress_root)
            .unwrap();
        let source = workspace.path().join("source");
        let target = workspace.path().join("target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();

        let expected_bytes = size_gb * 1024 * 1024 * 1024;
        let source_file_path = source.join(format!("large-{size_gb}gb.bin"));
        let mut source_file = fs::File::create(&source_file_path).unwrap();
        source_file.set_len(expected_bytes).unwrap();
        std::io::Write::write_all(&mut source_file, b"LATTICE-LARGE-FILE-STRESS-BEGIN").unwrap();
        source_file.seek(std::io::SeekFrom::End(-32)).unwrap();
        std::io::Write::write_all(&mut source_file, b"LATTICE-LARGE-FILE-STRESS-END").unwrap();
        source_file.sync_all().unwrap();

        let scan_started = std::time::Instant::now();
        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let scan_bucket = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let scan_progress = Arc::clone(&scan_bucket);
        let (scan_summary, manifest) = scan_job(
            &scan_request,
            Arc::new(AtomicBool::new(false)),
            move |progress| {
                let percent = progress
                    .processed_bytes
                    .saturating_mul(100)
                    .checked_div(progress.total_bytes)
                    .unwrap_or(0) as usize;
                let bucket = percent / 10;
                let previous = scan_progress.swap(bucket, std::sync::atomic::Ordering::Relaxed);
                if bucket > previous {
                    eprintln!(
                        "LARGE_FILE_SCAN size_gb={size_gb} progress={}% bytes={}",
                        bucket * 10,
                        progress.processed_bytes
                    );
                }
            },
        )
        .unwrap();
        let scan_elapsed = scan_started.elapsed();
        assert_eq!(scan_summary.file_count, 1);
        assert_eq!(scan_summary.total_bytes, expected_bytes);
        assert_eq!(scan_summary.unique_bytes, expected_bytes);
        let source_hash = manifest.files[0].hash.clone();

        let request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: format!("stress-{size_gb}gb"),
            verify_after_copy: true,
            preserve_timestamps: true,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let backup_started = std::time::Instant::now();
        let backup_bucket = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let backup_progress = Arc::clone(&backup_bucket);
        let emit: Arc<dyn Fn(crate::models::BackupProgress) + Send + Sync> = Arc::new(
            move |progress| {
                let processed_bytes = progress
                    .copied_bytes
                    .saturating_add(progress.verified_bytes);
                let percent = processed_bytes
                    .saturating_mul(100)
                    .checked_div(progress.total_bytes)
                    .unwrap_or(0) as usize;
                let bucket = percent.min(100) / 10;
                let previous = backup_progress.swap(bucket, std::sync::atomic::Ordering::Relaxed);
                if bucket > previous {
                    eprintln!(
                        "LARGE_FILE_BACKUP size_gb={size_gb} progress={}% copied={} verified={} speed_mbps={:.2}",
                        bucket * 10,
                        progress.copied_bytes,
                        progress.verified_bytes,
                        progress.speed_bytes_per_second / 1024.0 / 1024.0
                    );
                }
            },
        );
        let summary = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &request,
            Arc::new(AtomicBool::new(false)),
            emit,
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        let backup_elapsed = backup_started.elapsed();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.destinations.len(), 1);
        assert_eq!(summary.destinations[0].copied_bytes, expected_bytes);
        assert_eq!(summary.destinations[0].verified_files, 1);
        assert_eq!(summary.destinations[0].failed_files, 0);
        assert_eq!(summary.destinations[0].conflict_files, 0);

        let target_file = walkdir::WalkDir::new(&target)
            .max_depth(3)
            .into_iter()
            .filter_map(Result::ok)
            .find(|entry| {
                entry.file_type().is_file()
                    && entry.file_name() == source_file_path.file_name().unwrap()
            })
            .expect("target large file")
            .into_path();
        assert_eq!(fs::metadata(&target_file).unwrap().len(), expected_bytes);
        let independent_hash = if std::env::var_os("LATTICE_STRESS_SKIP_REHASH").is_some() {
            "skipped"
        } else {
            let target_hash = crate::scanner::hash_file(&target_file, None).unwrap();
            assert_eq!(source_hash, target_hash);
            "verified"
        };
        eprintln!(
            "LARGE_FILE_RESULT size_gb={size_gb} scan_ms={} backup_ms={} speed_mbps={:.2} sha256={} independent_hash={} temp_root={}",
            scan_elapsed.as_millis(),
            backup_elapsed.as_millis(),
            expected_bytes as f64 / backup_elapsed.as_secs_f64() / 1024.0 / 1024.0,
            source_hash,
            independent_hash,
            workspace.path().display()
        );
    }

    #[test]
    fn resumes_partial_large_file_and_verifies_it() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("large.bin");
        let target = workspace.path().join("backup").join("large.bin");
        let partial = target.with_file_name(".large.bin.lattice-part");
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        let source_file = fs::File::create(&source).unwrap();
        source_file.set_len(16 * 1024 * 1024).unwrap();

        let source_hash = crate::scanner::hash_file(&source, None).unwrap();
        let mut input = fs::File::open(&source).unwrap();
        let mut partial_output = fs::File::create(&partial).unwrap();
        std::io::copy(
            &mut input.by_ref().take(5 * 1024 * 1024),
            &mut partial_output,
        )
        .unwrap();
        assert_eq!(fs::metadata(&partial).unwrap().len(), 5 * 1024 * 1024);

        let record = FileRecord {
            source_root: workspace.path().to_path_buf(),
            source_label: "fixture".into(),
            absolute_path: source.clone(),
            relative_path: "large.bin".into(),
            size: 16 * 1024 * 1024,
            modified_unix_ms: None,
            hash: source_hash.clone(),
            selected: true,
            duplicate_of: None,
            media: None,
        };
        let request = BackupRequest {
            session_id: "resume-test".into(),
            targets: vec![workspace.path().join("backup").display().to_string()],
            folder_name: "".into(),
            verify_after_copy: true,
            preserve_timestamps: false,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let tracker = Arc::new(super::ProgressTracker::new(
            1,
            record.size,
            Arc::new(|_| {}),
        ));
        let counters = std::sync::Mutex::new(super::DestinationCounters::default());
        let result = super::copy_one_file(
            &record,
            &target,
            &request,
            &AtomicBool::new(false),
            &AtomicBool::new(false),
            &tracker,
            1024 * 1024,
            &counters,
            HashAlgorithm::Sha256,
        )
        .unwrap();

        assert_eq!(result.0, "copiedVerified");
        assert!(!partial.exists());
        assert_eq!(fs::metadata(&target).unwrap().len(), record.size);
        assert_eq!(
            crate::scanner::hash_file(&target, None).unwrap(),
            source_hash
        );
    }

    #[test]
    fn can_skip_copy_verification_to_reduce_delivery_time() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("fast-copy.txt");
        let target = workspace.path().join("backup").join("fast-copy.txt");
        fs::write(&source, b"fast copy without target verification").unwrap();
        let hash = crate::scanner::hash_file(&source, None).unwrap();
        let record = FileRecord {
            source_root: workspace.path().to_path_buf(),
            source_label: "fixture".into(),
            absolute_path: source.clone(),
            relative_path: "fast-copy.txt".into(),
            size: fs::metadata(&source).unwrap().len(),
            modified_unix_ms: None,
            hash,
            selected: true,
            duplicate_of: None,
            media: None,
        };
        let request = BackupRequest {
            session_id: "no-verify-test".into(),
            targets: vec![workspace.path().join("backup").display().to_string()],
            folder_name: "".into(),
            verify_after_copy: false,
            preserve_timestamps: false,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let tracker = Arc::new(super::ProgressTracker::new(
            1,
            record.size,
            Arc::new(|_| {}),
        ));
        let counters = std::sync::Mutex::new(super::DestinationCounters::default());
        let result = super::copy_one_file(
            &record,
            &target,
            &request,
            &AtomicBool::new(false),
            &AtomicBool::new(false),
            &tracker,
            1024 * 1024,
            &counters,
            HashAlgorithm::Sha256,
        )
        .unwrap();

        assert_eq!(result.0, "copiedUnverified");
        assert!(result.1.is_none());
        assert!(target.is_file());
        assert_eq!(counters.lock_recover().verified_files, 0);
    }

    #[test]
    fn creates_incremental_snapshot_with_reuse_and_change_report() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("incremental-source");
        let target = workspace.path().join("incremental-target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(source.join("keep.txt"), b"unchanged content").unwrap();
        fs::write(source.join("modified.txt"), b"version one").unwrap();
        fs::write(source.join("deleted.txt"), b"old candidate").unwrap();

        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: false,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let first_request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: "Incremental".into(),
            verify_after_copy: true,
            preserve_timestamps: true,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let first = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &first_request,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        assert_eq!(first.destinations[0].added_files, 3);
        assert_eq!(first.destinations[0].reused_files, 0);
        let first_root = Path::new(&first.destinations[0].job_root).to_path_buf();

        fs::write(source.join("modified.txt"), b"version two").unwrap();
        fs::write(source.join("added.txt"), b"new content").unwrap();
        fs::remove_file(source.join("deleted.txt")).unwrap();
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let second_request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: "Incremental".into(),
            verify_after_copy: true,
            preserve_timestamps: true,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let second = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &second_request,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        let destination = &second.destinations[0];
        assert!(destination.previous_snapshot_id.is_some());
        assert_eq!(destination.added_files, 1);
        assert_eq!(destination.modified_files, 1);
        assert_eq!(destination.reused_files, 1);
        assert_eq!(destination.hardlink_files, 1);
        assert_eq!(destination.deleted_candidates, 1);
        assert!(destination
            .previous_snapshot_id
            .as_ref()
            .is_some_and(|value| value == &first.destinations[0].snapshot_id));
        assert!(Path::new(&destination.snapshot_manifest_path).is_file());
        assert!(first_root.is_dir());
        assert_ne!(first_root, Path::new(&destination.job_root));

        let artifact = &second.artifacts[0];
        let html = fs::read_to_string(&artifact.html_path).unwrap();
        assert!(html.contains("快照复用"));
        assert!(html.contains("删除候选"));
        let csv = fs::read_to_string(&artifact.csv_path).unwrap();
        assert!(csv.contains("\"新增\""));
        assert!(csv.contains("\"修改\""));
        assert!(csv.contains("\"复用\""));
        assert!(csv.contains("\"删除候选\""));

        if std::env::var_os("LATTICE_KEEP_INCREMENTAL_REPORT").is_some() {
            let output =
                Path::new(env!("CARGO_MANIFEST_DIR")).join("../tmp/incremental-snapshot-report");
            fs::create_dir_all(&output).unwrap();
            for (source, name) in [
                (&artifact.pdf_path, "report.pdf"),
                (&artifact.xlsx_path, "report.xlsx"),
                (&artifact.html_path, "report.html"),
                (&artifact.csv_path, "report.csv"),
                (&artifact.json_path, "report.json"),
            ] {
                fs::copy(source, output.join(name)).unwrap();
            }
        }
    }

    #[test]
    fn snapshot_retention_is_disabled_by_default_and_prunes_when_enabled() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("retention-source");
        let target = workspace.path().join("retention-target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(source.join("file.txt"), b"retention fixture").unwrap();
        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: false,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };

        let run_once = |retention_enabled: bool, keep: usize| {
            let (scan_summary, manifest) =
                scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
            let request = BackupRequest {
                session_id: scan_summary.session_id.clone(),
                targets: vec![target.display().to_string()],
                folder_name: "Retention".into(),
                verify_after_copy: false,
                preserve_timestamps: false,
                media_frame_count: 1,
                report_language: ReportLanguage::ZhCn,
                report_logo_path: None,
                retention_enabled,
                retention_keep_snapshots: keep,
            };
            run_backup(
                super::BackupJobContext {
                    scan_summary,
                    manifest,
                },
                &request,
                Arc::new(AtomicBool::new(false)),
                Arc::new(|_| {}),
                Arc::new(AtomicBool::new(false)),
            )
            .unwrap()
        };

        let first = run_once(false, 5);
        let second = run_once(false, 5);
        assert!(first.destinations[0].retention_deleted_snapshots.is_empty());
        assert!(second.destinations[0]
            .retention_deleted_snapshots
            .is_empty());
        let base = target.join("Retention");
        let completed_count = fs::read_dir(&base)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| {
                entry.path().is_dir()
                    && !entry.file_name().to_string_lossy().starts_with('.')
                    && entry
                        .path()
                        .join(super::snapshots::SNAPSHOT_MANIFEST_FILE)
                        .is_file()
            })
            .count();
        assert_eq!(completed_count, 2);

        let third = run_once(true, 1);
        assert!(!third.destinations[0].retention_deleted_snapshots.is_empty());
        let remaining_count = fs::read_dir(&base)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| {
                entry.path().is_dir()
                    && !entry.file_name().to_string_lossy().starts_with('.')
                    && entry
                        .path()
                        .join(super::snapshots::SNAPSHOT_MANIFEST_FILE)
                        .is_file()
            })
            .count();
        assert_eq!(remaining_count, 1);
    }

    #[test]
    fn falls_back_to_a_full_copy_when_previous_file_cannot_be_linked() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("fallback-source.txt");
        let target = workspace.path().join("fallback-target").join("file.txt");
        fs::write(&source, b"fallback content").unwrap();
        let hash = crate::scanner::hash_file(&source, None).unwrap();
        let record = FileRecord {
            source_root: workspace.path().to_path_buf(),
            source_label: "fixture".into(),
            absolute_path: source.clone(),
            relative_path: "file.txt".into(),
            size: fs::metadata(&source).unwrap().len(),
            modified_unix_ms: None,
            hash: hash.clone(),
            selected: true,
            duplicate_of: None,
            media: None,
        };
        let previous = super::PreviousFile {
            size: record.size,
            hash: hash.clone(),
            path: workspace.path().join("missing-previous-snapshot-file"),
        };
        let request = BackupRequest {
            session_id: "fallback-test".into(),
            targets: vec![workspace
                .path()
                .join("fallback-target")
                .display()
                .to_string()],
            folder_name: "".into(),
            verify_after_copy: true,
            preserve_timestamps: false,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let tracker = Arc::new(super::ProgressTracker::new(
            1,
            record.size,
            Arc::new(|_| {}),
        ));
        let counters = std::sync::Mutex::new(super::DestinationCounters::default());
        let (status, verified_hash, _, _, method) = super::reuse_unchanged_file(
            &record,
            &target,
            Some(&previous),
            &request,
            &AtomicBool::new(false),
            &AtomicBool::new(false),
            &tracker,
            1024 * 1024,
            &counters,
            HashAlgorithm::Sha256,
        )
        .unwrap();
        assert_eq!(status, "reusedSourceCopyVerified");
        assert_eq!(method, "sourceCopy");
        assert_eq!(verified_hash.as_deref(), Some(hash.as_str()));
        assert_eq!(crate::scanner::hash_file(&target, None).unwrap(), hash);
    }

    fn contains_snapshot_manifest(dir: &Path) -> bool {
        let mut stack = vec![dir.to_path_buf()];
        while let Some(current) = stack.pop() {
            let entries = match fs::read_dir(&current) {
                Ok(entries) => entries,
                Err(_) => continue,
            };
            for entry in entries.flatten() {
                let file_type = match entry.file_type() {
                    Ok(file_type) => file_type,
                    Err(_) => continue,
                };
                if file_type.is_dir() {
                    stack.push(entry.path());
                } else if entry.file_name() == ".lattice-snapshot.json" {
                    return true;
                }
            }
        }
        false
    }

    fn small_backup_fixture(
        workspace: &Path,
    ) -> (PathBuf, PathBuf, BackupJobContext, BackupRequest) {
        let source = workspace.join("source");
        let target = workspace.join("target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        for index in 0..4 {
            fs::write(
                source.join(format!("f{index}.bin")),
                vec![index as u8; 256 * 1024],
            )
            .unwrap();
        }
        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: "cancel-backup".into(),
            verify_after_copy: false,
            preserve_timestamps: false,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        (
            source,
            target,
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            request,
        )
    }

    #[test]
    fn cancelled_backup_leaves_resumable_work_without_finalized_snapshot() {
        let workspace = tempfile::tempdir().unwrap();
        let (_, target, context, request) = small_backup_fixture(workspace.path());
        let cancel = Arc::new(AtomicBool::new(false));
        let cancel_for_emit = Arc::clone(&cancel);
        let emit: Arc<dyn Fn(crate::models::BackupProgress) + Send + Sync> =
            Arc::new(move |progress| {
                if progress.phase == "copying" {
                    cancel_for_emit.store(true, Ordering::Relaxed);
                }
            });
        let result = run_backup(
            context,
            &request,
            cancel,
            emit,
            Arc::new(AtomicBool::new(false)),
        );
        let error = result.unwrap_err();
        assert!(error.contains("取消"), "unexpected error: {error}");
        assert!(!contains_snapshot_manifest(&target));
        let base = target.join("cancel-backup");
        assert!(base.is_dir());
        let work_dirs: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .flatten()
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(".lattice-work-")
            })
            .collect();
        assert!(!work_dirs.is_empty());
    }

    #[test]
    fn rejects_target_inside_source_tree() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("source");
        fs::create_dir_all(&source).unwrap();
        fs::write(source.join("a.txt"), b"payload").unwrap();
        let target = source.join("nested-target");
        fs::create_dir_all(&target).unwrap();
        let scan_request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: true,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (scan_summary, manifest) =
            scan_job(&scan_request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let request = BackupRequest {
            session_id: scan_summary.session_id.clone(),
            targets: vec![target.display().to_string()],
            folder_name: "nested".into(),
            verify_after_copy: false,
            preserve_timestamps: false,
            media_frame_count: 1,
            report_language: ReportLanguage::ZhCn,
            report_logo_path: None,
            retention_enabled: false,
            retention_keep_snapshots: 5,
        };
        let result = run_backup(
            super::BackupJobContext {
                scan_summary,
                manifest,
            },
            &request,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
            Arc::new(AtomicBool::new(false)),
        );
        let error = result.unwrap_err();
        assert!(error.contains("源目录内部"), "unexpected error: {error}");
    }
}
