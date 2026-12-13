//! Re-hash snapshot files to prove that an archive still matches its manifest.

use crate::models::{HashAlgorithm, VerifyIssue, VerifyProgress, VerifyRequest, VerifySummary};
use crate::restore::{validate_backup_path, wait_while_paused};
use crate::scanner::hash_file_with_pause_progress;
use crate::snapshots::{SnapshotFile, SnapshotManifest};
use crate::sync_ext::MutexRecover;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const MAX_VERIFY_ISSUES: usize = 500;
const EMIT_INTERVAL: Duration = Duration::from_millis(150);
const CANCELLED: &str = "验证已取消";

pub type VerifyEmit = Arc<dyn Fn(VerifyProgress) + Send + Sync>;

pub(crate) struct VerifyTracker {
    job_id: String,
    total_files: u64,
    total_bytes: u64,
    processed_files: AtomicU64,
    hashed_bytes: AtomicU64,
    in_flight_bytes: AtomicU64,
    verified_files: AtomicU64,
    failed_files: AtomicU64,
    last_emit: Mutex<Instant>,
    started: Instant,
}

impl VerifyTracker {
    pub(crate) fn new(job_id: String, total_files: u64, total_bytes: u64) -> Self {
        Self {
            job_id,
            total_files,
            total_bytes,
            processed_files: AtomicU64::new(0),
            hashed_bytes: AtomicU64::new(0),
            in_flight_bytes: AtomicU64::new(0),
            verified_files: AtomicU64::new(0),
            failed_files: AtomicU64::new(0),
            last_emit: Mutex::new(Instant::now() - EMIT_INTERVAL),
            started: Instant::now(),
        }
    }

    pub(crate) fn snapshot(
        &self,
        phase: &str,
        current_file: &str,
        message: &str,
    ) -> VerifyProgress {
        let hashed_bytes = (self.hashed_bytes.load(Ordering::Relaxed)
            + self.in_flight_bytes.load(Ordering::Relaxed))
        .min(self.total_bytes);
        let elapsed = self.started.elapsed();
        let speed = if elapsed.as_millis() >= 200 {
            hashed_bytes as f64 / elapsed.as_secs_f64().max(0.001)
        } else {
            0.0
        };
        VerifyProgress {
            job_id: self.job_id.clone(),
            phase: phase.to_string(),
            processed_files: self.processed_files.load(Ordering::Relaxed),
            total_files: self.total_files,
            hashed_bytes,
            total_bytes: self.total_bytes,
            verified_files: self.verified_files.load(Ordering::Relaxed),
            failed_files: self.failed_files.load(Ordering::Relaxed),
            speed_bytes_per_second: speed,
            elapsed_ms: elapsed.as_millis(),
            current_file: current_file.to_string(),
            message: message.to_string(),
        }
    }

    pub(crate) fn add_in_flight(&self, delta: u64) {
        self.in_flight_bytes.fetch_add(delta, Ordering::Relaxed);
    }

    pub(crate) fn reset_in_flight(&self) {
        self.in_flight_bytes.store(0, Ordering::Relaxed);
    }

    /// Counts a finished file; its declared size moves into the hashed total.
    pub(crate) fn record_file(&self, size: u64, verified: bool) {
        self.hashed_bytes.fetch_add(size, Ordering::Relaxed);
        self.processed_files.fetch_add(1, Ordering::Relaxed);
        if verified {
            self.verified_files.fetch_add(1, Ordering::Relaxed);
        } else {
            self.failed_files.fetch_add(1, Ordering::Relaxed);
        }
    }

    pub(crate) fn verified_file_count(&self) -> u64 {
        self.verified_files.load(Ordering::Relaxed)
    }

    pub(crate) fn failed_file_count(&self) -> u64 {
        self.failed_files.load(Ordering::Relaxed)
    }

    pub(crate) fn emit(
        &self,
        emit: &VerifyEmit,
        phase: &str,
        current_file: &str,
        message: &str,
        force: bool,
    ) {
        {
            let mut last = self.last_emit.lock_recover();
            if !force && last.elapsed() < EMIT_INTERVAL {
                return;
            }
            *last = Instant::now();
        }
        emit(self.snapshot(phase, current_file, message));
    }
}

pub fn run_verify(
    request: &VerifyRequest,
    manifest: &SnapshotManifest,
    cancel: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
    emit: VerifyEmit,
) -> Result<VerifySummary, String> {
    if manifest.snapshot_id != request.snapshot_id {
        return Err(format!(
            "快照标识不匹配：清单为 {}，请求为 {}",
            manifest.snapshot_id, request.snapshot_id
        ));
    }
    let manifest_path = PathBuf::from(&request.manifest_path);
    let snapshot_dir = manifest_path
        .parent()
        .ok_or_else(|| "快照清单缺少所在目录".to_string())?
        .to_path_buf();
    let mut issues = Vec::new();
    let mut issues_truncated = false;
    let mut warnings = Vec::new();
    let files = select_files(
        manifest,
        request.backup_paths.as_deref(),
        &mut issues,
        &mut issues_truncated,
        &mut warnings,
    )?;
    let total_files = files.len() as u64;
    let total_bytes: u64 = files.iter().map(|file| file.size).sum();
    let tracker = VerifyTracker::new(request.job_id.clone(), total_files, total_bytes);
    tracker.emit(
        &emit,
        "preparing",
        "",
        &format!("准备校验 {total_files} 个文件"),
        true,
    );

    let started = Instant::now();
    let started_at = chrono::Utc::now().to_rfc3339();
    let mut cancelled = false;
    for file in &files {
        if wait_while_paused(&pause, &cancel).is_err() {
            cancelled = true;
            break;
        }
        tracker.emit(
            &emit,
            "verifying",
            &file.backup_path,
            "正在校验快照文件",
            false,
        );
        let mut on_progress = |delta: u64| {
            tracker.in_flight_bytes.fetch_add(delta, Ordering::Relaxed);
            tracker.emit(
                &emit,
                "verifying",
                &file.backup_path,
                "正在校验快照文件",
                false,
            );
        };
        let result = verify_file(&snapshot_dir, file, &cancel, &pause, &mut on_progress);
        tracker.in_flight_bytes.store(0, Ordering::Relaxed);
        match result {
            Ok(()) => {
                tracker.hashed_bytes.fetch_add(file.size, Ordering::Relaxed);
                tracker.verified_files.fetch_add(1, Ordering::Relaxed);
            }
            Err(VerifyProblem::Cancelled) => {
                cancelled = true;
                break;
            }
            Err(VerifyProblem::Issue(kind, detail)) => {
                tracker.hashed_bytes.fetch_add(file.size, Ordering::Relaxed);
                tracker.failed_files.fetch_add(1, Ordering::Relaxed);
                push_issue(
                    &mut issues,
                    &mut issues_truncated,
                    file.backup_path.clone(),
                    &kind,
                    detail,
                );
            }
        }
        tracker.processed_files.fetch_add(1, Ordering::Relaxed);
        tracker.emit(
            &emit,
            "verifying",
            &file.backup_path,
            "正在校验快照文件",
            false,
        );
    }
    if cancel.load(Ordering::Relaxed) {
        cancelled = true;
    }
    let finished_at = chrono::Utc::now().to_rfc3339();
    let elapsed_ms = started.elapsed().as_millis();
    let checked_files = tracker.processed_files.load(Ordering::Relaxed);
    let checked_bytes = tracker.hashed_bytes.load(Ordering::Relaxed);
    let verified_files = tracker.verified_files.load(Ordering::Relaxed);
    let failed_files = tracker.failed_files.load(Ordering::Relaxed);
    let status = if cancelled {
        "cancelled"
    } else if issues.is_empty() {
        "completed"
    } else {
        "completedWithWarnings"
    };
    tracker.emit(
        &emit,
        if cancelled { "cancelled" } else { "complete" },
        "",
        if cancelled {
            CANCELLED
        } else {
            "快照校验完成"
        },
        true,
    );
    let hash_algorithm = manifest
        .files
        .first()
        .and_then(|file| HashAlgorithm::from_digest(&file.hash))
        .map(|algorithm| algorithm.label().to_string())
        .unwrap_or_else(|| "SHA-256".to_string());
    Ok(VerifySummary {
        job_id: request.job_id.clone(),
        status: status.to_string(),
        snapshot_id: manifest.snapshot_id.clone(),
        manifest_path: request.manifest_path.clone(),
        started_at,
        finished_at,
        elapsed_ms,
        total_files,
        total_bytes,
        checked_files,
        checked_bytes,
        verified_files,
        failed_files,
        hash_algorithm,
        issues,
        issues_truncated,
        warnings,
    })
}

fn select_files<'a>(
    manifest: &'a SnapshotManifest,
    requested: Option<&[String]>,
    issues: &mut Vec<VerifyIssue>,
    issues_truncated: &mut bool,
    warnings: &mut Vec<String>,
) -> Result<Vec<&'a SnapshotFile>, String> {
    match requested {
        None => Ok(manifest.files.iter().collect()),
        Some(paths) => {
            if paths.is_empty() {
                return Err("未选择任何文件".to_string());
            }
            let mut selected = Vec::new();
            let mut seen = HashSet::new();
            let mut unknown = 0_u64;
            for raw in paths {
                if let Err(error) = validate_backup_path(raw) {
                    push_issue(issues, issues_truncated, raw.clone(), "unsafePath", error);
                    continue;
                }
                match manifest.files.iter().find(|file| file.backup_path == *raw) {
                    Some(file) => {
                        if seen.insert(raw.clone()) {
                            selected.push(file);
                        }
                    }
                    None => {
                        unknown += 1;
                        push_issue(
                            issues,
                            issues_truncated,
                            raw.clone(),
                            "unknownPath",
                            "快照清单中不存在该文件".to_string(),
                        );
                    }
                }
            }
            if unknown > 0 {
                warnings.push(format!("有 {unknown} 个所选路径不在快照清单中，已忽略"));
            }
            Ok(selected)
        }
    }
}

enum VerifyProblem {
    Cancelled,
    Issue(String, String),
}

fn verify_file<F: FnMut(u64)>(
    snapshot_dir: &Path,
    file: &SnapshotFile,
    cancel: &AtomicBool,
    pause: &AtomicBool,
    mut on_progress: F,
) -> Result<(), VerifyProblem> {
    let relative = validate_backup_path(&file.backup_path)
        .map_err(|error| VerifyProblem::Issue("unsafePath".into(), error))?;
    let path = snapshot_dir.join(relative);
    let metadata = fs::metadata(&path).map_err(|error| {
        VerifyProblem::Issue("missing".into(), format!("无法读取快照文件：{error}"))
    })?;
    if !metadata.is_file() {
        return Err(VerifyProblem::Issue(
            "missing".into(),
            "快照项不是普通文件".into(),
        ));
    }
    if metadata.len() != file.size {
        return Err(VerifyProblem::Issue(
            "sizeMismatch".into(),
            format!(
                "大小不一致：清单 {} 字节，实际 {} 字节",
                file.size,
                metadata.len()
            ),
        ));
    }
    let algorithm = HashAlgorithm::from_digest(&file.hash).ok_or_else(|| {
        VerifyProblem::Issue("unsupportedHash".into(), "无法识别内容指纹算法".into())
    })?;
    match hash_file_with_pause_progress(
        &path,
        algorithm,
        Some(cancel),
        Some(pause),
        &mut on_progress,
    ) {
        Ok(hash) if hash.eq_ignore_ascii_case(&file.hash) => Ok(()),
        Ok(_) => Err(VerifyProblem::Issue(
            "hashMismatch".into(),
            "内容哈希与快照清单不一致".into(),
        )),
        Err(error) => {
            if cancel.load(Ordering::Relaxed) {
                Err(VerifyProblem::Cancelled)
            } else {
                Err(VerifyProblem::Issue(
                    "unreadable".into(),
                    format!("读取或计算哈希失败：{error}"),
                ))
            }
        }
    }
}

fn push_issue(
    issues: &mut Vec<VerifyIssue>,
    truncated: &mut bool,
    backup_path: String,
    kind: &str,
    detail: String,
) {
    if issues.len() >= MAX_VERIFY_ISSUES {
        *truncated = true;
        return;
    }
    issues.push(VerifyIssue {
        backup_path,
        kind: kind.to_string(),
        detail,
    });
}

#[cfg(test)]
mod tests {
    use super::run_verify;
    use crate::models::HashAlgorithm;
    use crate::snapshots::{SnapshotFile, SnapshotManifest, SnapshotRoot, SNAPSHOT_MANIFEST_FILE};
    use sha2::{Digest, Sha256};
    use std::fs;
    use std::path::Path;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    fn write_snapshot(root: &Path, files: &[(&str, &[u8])]) -> SnapshotManifest {
        let mut entries = Vec::new();
        for (relative, content) in files {
            let target = root.join(relative);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(&target, content).unwrap();
            entries.push(SnapshotFile {
                source_root: "C:/verify-source".into(),
                source_label: "verify-source".into(),
                source_path: format!("C:/verify-source/{}", relative.replace('/', "\\")),
                backup_path: relative.replace('/', "\\"),
                size: content.len() as u64,
                hash: format!("{:x}", Sha256::digest(content)),
                modified_unix_ms: None,
                media: None,
            });
        }
        let manifest = SnapshotManifest {
            version: 1,
            snapshot_id: "snap-verify".into(),
            report_id: "report-verify".into(),
            scope_id: "scope-verify".into(),
            created_at: "2026-12-09T00:00:00Z".into(),
            complete: true,
            source_roots: vec![SnapshotRoot {
                path: "C:/verify-source".into(),
                label: "verify-source".into(),
            }],
            files: entries,
        };
        fs::write(
            root.join(SNAPSHOT_MANIFEST_FILE),
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();
        manifest
    }

    fn verify(
        root: &Path,
        manifest: &SnapshotManifest,
        paths: Option<Vec<&str>>,
        cancel: Arc<AtomicBool>,
    ) -> Result<crate::models::VerifySummary, String> {
        let request = crate::models::VerifyRequest {
            job_id: "verify-job".into(),
            manifest_path: root.join(SNAPSHOT_MANIFEST_FILE).display().to_string(),
            snapshot_id: manifest.snapshot_id.clone(),
            backup_paths: paths.map(|items| items.into_iter().map(str::to_string).collect()),
        };
        run_verify(
            &request,
            manifest,
            cancel,
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
    }

    #[test]
    fn verifies_intact_snapshot() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(
            root,
            &[("docs/a.txt", b"alpha"), ("photos/b.txt", b"bravo")],
        );
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.checked_files, 2);
        assert_eq!(summary.verified_files, 2);
        assert_eq!(summary.failed_files, 0);
        assert!(summary.issues.is_empty());
        assert_eq!(summary.hash_algorithm, "SHA-256");
    }

    #[test]
    fn detects_corruption_and_missing_files() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(
            root,
            &[("docs/a.txt", b"alpha"), ("photos/b.txt", b"bravo")],
        );
        fs::write(root.join("docs/a.txt"), b"ALPHA").unwrap();
        fs::remove_file(root.join("photos/b.txt")).unwrap();
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completedWithWarnings");
        assert_eq!(summary.checked_files, 2);
        assert_eq!(summary.verified_files, 0);
        assert_eq!(summary.failed_files, 2);
        let kinds: Vec<&str> = summary
            .issues
            .iter()
            .map(|issue| issue.kind.as_str())
            .collect();
        assert!(kinds.contains(&"hashMismatch"));
        assert!(kinds.contains(&"missing"));
    }

    #[test]
    fn verifies_selected_files_and_warns_about_unknown_paths() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(
            root,
            &[("docs/a.txt", b"alpha"), ("photos/b.txt", b"bravo")],
        );
        let summary = verify(
            root,
            &manifest,
            Some(vec!["docs\\a.txt", "missing\\nope.txt"]),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        assert_eq!(summary.total_files, 1);
        assert_eq!(summary.checked_files, 1);
        assert_eq!(summary.verified_files, 1);
        assert_eq!(summary.status, "completedWithWarnings");
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "unknownPath"));
    }

    #[test]
    fn rejects_snapshot_mismatch_and_empty_selection() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(root, &[("docs/a.txt", b"alpha")]);
        let mut request = crate::models::VerifyRequest {
            job_id: "verify-job".into(),
            manifest_path: root.join(SNAPSHOT_MANIFEST_FILE).display().to_string(),
            snapshot_id: "other-snapshot".into(),
            backup_paths: None,
        };
        let error = run_verify(
            &request,
            &manifest,
            Arc::new(AtomicBool::new(false)),
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .unwrap_err();
        assert!(error.contains("快照标识不匹配"));
        request.snapshot_id = manifest.snapshot_id.clone();
        request.backup_paths = Some(Vec::new());
        let error = run_verify(
            &request,
            &manifest,
            Arc::new(AtomicBool::new(false)),
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .unwrap_err();
        assert!(error.contains("未选择任何文件"));
    }

    #[test]
    fn stops_when_cancelled() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(root, &[("docs/a.txt", b"alpha")]);
        let cancel = Arc::new(AtomicBool::new(true));
        let summary = verify(root, &manifest, None, cancel).unwrap();
        assert_eq!(summary.status, "cancelled");
        assert_eq!(summary.checked_files, 0);
    }

    #[test]
    fn verifies_md5_and_sha1_manifests() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let mut manifest = write_snapshot(
            root,
            &[("md5.txt", b"md5 content"), ("sha1.txt", b"sha1 content")],
        );
        manifest.files[0].hash = format!("{:x}", md5::Md5::digest(b"md5 content"));
        manifest.files[1].hash = format!("{:x}", sha1::Sha1::digest(b"sha1 content"));
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.checked_files, 2);
        assert_eq!(summary.hash_algorithm, "MD5");
    }

    #[test]
    fn verifies_xxh3_manifests() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let mut manifest = write_snapshot(root, &[("xxh3.bin", b"xxh3 content")]);
        for file in manifest.files.iter_mut() {
            let absolute = root.join(
                file.backup_path
                    .replace('\\', std::path::MAIN_SEPARATOR_STR),
            );
            file.hash =
                crate::scanner::hash_file_with(&absolute, HashAlgorithm::Xxh3, None).unwrap();
        }
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.verified_files, 1);
        assert_eq!(summary.hash_algorithm, "XXH3-64");
    }

    #[test]
    fn verifies_unicode_and_deep_paths() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let deep = format!("{}leaf.txt", "nested/".repeat(20));
        let manifest = write_snapshot(
            root,
            &[
                ("中文 目录/笔记 文件.txt", "多语言内容".as_bytes()),
                (deep.as_str(), b"deep"),
            ],
        );
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.verified_files, 2);
    }

    #[test]
    fn verifies_zero_byte_files() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let manifest = write_snapshot(root, &[("empty.bin", b"" as &[u8])]);
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completed");
        assert_eq!(summary.verified_files, 1);
    }

    #[test]
    fn flags_unknown_hash_algorithm() {
        let workspace = tempfile::tempdir().unwrap();
        let root = workspace.path();
        let mut manifest = write_snapshot(root, &[("a.txt", b"alpha")]);
        manifest.files[0].hash = "not-a-digest".into();
        let summary = verify(root, &manifest, None, Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(summary.status, "completedWithWarnings");
        assert_eq!(summary.failed_files, 1);
        assert!(summary
            .issues
            .iter()
            .any(|issue| issue.kind == "unsupportedHash"));
    }
}
