//! Immutable snapshot manifests, hard-link reuse, and explicit retention.

use crate::models::{FileRecord, MediaInfo, ScanManifest};
use fs2::FileExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::path::{Path, PathBuf};

pub const SNAPSHOT_MANIFEST_FILE: &str = ".lattice-snapshot.json";
pub const SNAPSHOT_SUMMARY_FILE: &str = ".lattice-snapshot-summary.json";
const SNAPSHOT_MANIFEST_VERSION: u32 = 1;
const SNAPSHOT_SUMMARY_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotRoot {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotFile {
    pub source_root: String,
    pub source_label: String,
    pub source_path: String,
    pub backup_path: String,
    pub size: u64,
    pub hash: String,
    pub modified_unix_ms: Option<u64>,
    pub media: Option<MediaInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotManifest {
    pub version: u32,
    pub snapshot_id: String,
    pub report_id: String,
    pub scope_id: String,
    pub created_at: String,
    pub complete: bool,
    pub source_roots: Vec<SnapshotRoot>,
    pub files: Vec<SnapshotFile>,
}

/// Cheap sidecar written next to the manifest so snapshot discovery does not
/// have to parse the full manifest for every snapshot.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotSummary {
    pub version: u32,
    pub snapshot_id: String,
    pub report_id: String,
    pub scope_id: String,
    pub created_at: String,
    pub complete: bool,
    pub file_count: u64,
    pub total_bytes: u64,
    pub source_roots: Vec<SnapshotRoot>,
    pub manifest_size: u64,
    pub manifest_modified_unix_ms: Option<u64>,
}

#[derive(Debug)]
pub struct SnapshotWorkspace {
    pub base_root: PathBuf,
    pub work_root: PathBuf,
    pub scope_id: String,
    pub previous: Option<SnapshotManifest>,
    pub previous_root: Option<PathBuf>,
    _lock_file: File,
}

#[derive(Debug, Clone)]
pub struct FinalizedSnapshot {
    pub snapshot_id: String,
    pub job_root: PathBuf,
    pub manifest_path: PathBuf,
    pub previous_snapshot_id: Option<String>,
}

pub fn prepare_workspace(
    target: &Path,
    folder_name: &str,
    manifest: &ScanManifest,
) -> Result<SnapshotWorkspace, String> {
    let base_name = sanitize_base_name(folder_name);
    let base_root = target.join(base_name);
    fs::create_dir_all(&base_root)
        .map_err(|error| format!("无法创建快照组目录 {}：{error}", base_root.display()))?;
    let scope_id = snapshot_scope_id(manifest);
    let scope_prefix = scope_id.get(..16).unwrap_or(scope_id.as_str());
    let work_root = base_root.join(format!(".lattice-work-{scope_prefix}"));
    let lock_file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(base_root.join(format!(".lattice-lock-{scope_prefix}")))
        .map_err(|error| format!("无法创建快照锁文件：{error}"))?;
    lock_file.try_lock_exclusive().map_err(|_| {
        format!(
            "同一目标已有备份任务正在写入，请等待当前任务完成：{}",
            base_root.display()
        )
    })?;
    fs::create_dir_all(&work_root)
        .map_err(|error| format!("无法创建快照工作目录 {}：{error}", work_root.display()))?;
    let (previous, previous_root) = discover_previous_snapshot(&base_root, &scope_id)?;
    Ok(SnapshotWorkspace {
        base_root,
        work_root,
        scope_id,
        previous,
        previous_root,
        _lock_file: lock_file,
    })
}

pub fn finalize_workspace(
    workspace: &SnapshotWorkspace,
    report_id: &str,
    manifest: &ScanManifest,
    files: &[FileRecord],
    complete: bool,
) -> Result<FinalizedSnapshot, String> {
    let short_report = report_id.get(..8).unwrap_or(report_id);
    let snapshot_id = if complete {
        format!(
            "{}-{}",
            chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"),
            short_report
        )
    } else {
        format!("pending-{short_report}")
    };
    let snapshot_manifest = build_manifest(
        snapshot_id.clone(),
        report_id.to_string(),
        workspace.scope_id.clone(),
        complete,
        manifest,
        files,
    );
    let serialized = serde_json::to_vec_pretty(&snapshot_manifest)
        .map_err(|error| format!("无法序列化快照清单：{error}"))?;
    let pending_manifest = workspace
        .work_root
        .join(format!("{SNAPSHOT_MANIFEST_FILE}.tmp"));
    {
        use std::io::Write;
        let mut output = fs::File::create(&pending_manifest)
            .map_err(|error| format!("无法创建快照清单 {}：{error}", pending_manifest.display()))?;
        output
            .write_all(&serialized)
            .map_err(|error| format!("无法写入快照清单：{error}"))?;
        output
            .sync_all()
            .map_err(|error| format!("无法同步快照清单：{error}"))?;
    }
    fs::rename(
        &pending_manifest,
        workspace.work_root.join(SNAPSHOT_MANIFEST_FILE),
    )
    .map_err(|error| format!("无法完成快照清单：{error}"))?;

    write_snapshot_summary(workspace, &snapshot_manifest);

    let (job_root, manifest_path) = if complete {
        let mut snapshot_root = workspace.base_root.join(&snapshot_id);
        let mut suffix = 2;
        while snapshot_root.exists() {
            snapshot_root = workspace.base_root.join(format!("{snapshot_id}-{suffix}"));
            suffix += 1;
        }
        fs::rename(&workspace.work_root, &snapshot_root)
            .map_err(|error| format!("无法提交不可变快照 {}：{error}", snapshot_root.display()))?;
        let manifest_path = snapshot_root.join(SNAPSHOT_MANIFEST_FILE);
        (snapshot_root, manifest_path)
    } else {
        (
            workspace.work_root.clone(),
            workspace.work_root.join(SNAPSHOT_MANIFEST_FILE),
        )
    };

    Ok(FinalizedSnapshot {
        snapshot_id,
        job_root,
        manifest_path,
        previous_snapshot_id: workspace
            .previous
            .as_ref()
            .map(|item| item.snapshot_id.clone()),
    })
}

fn write_snapshot_summary(workspace: &SnapshotWorkspace, manifest: &SnapshotManifest) {
    if let Err(error) = write_snapshot_summary_inner(workspace, manifest) {
        crate::diagnostics::log(format!("快照摘要写入失败：{error}"));
    }
}

fn write_snapshot_summary_inner(
    workspace: &SnapshotWorkspace,
    manifest: &SnapshotManifest,
) -> Result<(), String> {
    let manifest_path = workspace.work_root.join(SNAPSHOT_MANIFEST_FILE);
    let metadata = fs::metadata(&manifest_path)
        .map_err(|error| format!("无法读取快照清单信息 {}：{error}", manifest_path.display()))?;
    let summary = build_summary(manifest, &metadata);
    let serialized = serde_json::to_vec_pretty(&summary)
        .map_err(|error| format!("无法序列化快照摘要：{error}"))?;
    let pending_summary = workspace
        .work_root
        .join(format!("{SNAPSHOT_SUMMARY_FILE}.tmp"));
    {
        use std::io::Write;
        let mut output = fs::File::create(&pending_summary)
            .map_err(|error| format!("无法创建快照摘要 {}：{error}", pending_summary.display()))?;
        output
            .write_all(&serialized)
            .map_err(|error| format!("无法写入快照摘要：{error}"))?;
        output
            .sync_all()
            .map_err(|error| format!("无法同步快照摘要：{error}"))?;
    }
    fs::rename(
        &pending_summary,
        workspace.work_root.join(SNAPSHOT_SUMMARY_FILE),
    )
    .map_err(|error| format!("无法完成快照摘要：{error}"))
}

fn build_summary(manifest: &SnapshotManifest, metadata: &fs::Metadata) -> SnapshotSummary {
    let total_bytes = manifest
        .files
        .iter()
        .fold(0u64, |sum, file| sum.saturating_add(file.size));
    SnapshotSummary {
        version: SNAPSHOT_SUMMARY_VERSION,
        snapshot_id: manifest.snapshot_id.clone(),
        report_id: manifest.report_id.clone(),
        scope_id: manifest.scope_id.clone(),
        created_at: manifest.created_at.clone(),
        complete: manifest.complete,
        file_count: manifest.files.len() as u64,
        total_bytes,
        source_roots: manifest.source_roots.clone(),
        manifest_size: metadata.len(),
        manifest_modified_unix_ms: modified_unix_ms(metadata),
    }
}

fn modified_unix_ms(metadata: &fs::Metadata) -> Option<u64> {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
}

/// Reads the sidecar summary for a manifest and verifies it still describes the
/// manifest on disk. Returns `None` when the summary is missing, stale, or not
/// marked complete, so callers can fall back to parsing the full manifest.
pub fn load_snapshot_summary(manifest_path: &Path) -> Option<SnapshotSummary> {
    let directory = manifest_path.parent()?;
    let text = fs::read_to_string(directory.join(SNAPSHOT_SUMMARY_FILE)).ok()?;
    let summary = serde_json::from_str::<SnapshotSummary>(&text).ok()?;
    if summary.version != SNAPSHOT_SUMMARY_VERSION || !summary.complete {
        return None;
    }
    if summary.snapshot_id.trim().is_empty() || summary.created_at.trim().is_empty() {
        return None;
    }
    let metadata = fs::metadata(manifest_path).ok()?;
    if metadata.len() != summary.manifest_size {
        return None;
    }
    if let Some(expected) = summary.manifest_modified_unix_ms {
        if modified_unix_ms(&metadata) != Some(expected) {
            return None;
        }
    }
    Some(summary)
}

pub fn prune_snapshots(
    base_root: &Path,
    scope_id: &str,
    keep_snapshots: usize,
    current_snapshot_id: &str,
) -> (Vec<String>, Vec<String>) {
    let keep = keep_snapshots.max(1);
    let mut snapshots = match read_complete_snapshots(base_root, scope_id) {
        Ok(items) => items,
        Err(error) => return (Vec::new(), vec![error]),
    };
    snapshots.sort_by(|left, right| right.0.created_at.cmp(&left.0.created_at));
    let mut removed = Vec::new();
    let mut warnings = Vec::new();
    for (manifest, path) in snapshots.into_iter().skip(keep) {
        if manifest.snapshot_id == current_snapshot_id {
            continue;
        }
        if !path.starts_with(base_root) {
            warnings.push(format!("拒绝删除快照组之外的目录：{}", path.display()));
            continue;
        }
        match fs::remove_dir_all(&path) {
            Ok(()) => removed.push(manifest.snapshot_id),
            Err(error) => warnings.push(format!("无法删除旧快照 {}：{error}", path.display())),
        }
    }
    (removed, warnings)
}

pub fn backup_relative_path(manifest: &ScanManifest, file: &FileRecord) -> PathBuf {
    if manifest.roots.len() == 1 {
        file.relative_path.clone()
    } else {
        Path::new(&file.source_label).join(&file.relative_path)
    }
}

pub fn path_key(path: &Path) -> String {
    let normalized = path.to_string_lossy().replace('\\', "/");
    if cfg!(windows) {
        normalized.to_lowercase()
    } else {
        normalized
    }
}

pub fn parse_snapshot_manifest(manifest_path: &Path) -> Result<SnapshotManifest, String> {
    let text = fs::read_to_string(manifest_path)
        .map_err(|error| format!("无法读取快照清单 {}：{error}", manifest_path.display()))?;
    serde_json::from_str::<SnapshotManifest>(&text)
        .map_err(|error| format!("无法解析快照清单 {}：{error}", manifest_path.display()))
}

pub fn manifest_is_restorable(manifest: &SnapshotManifest) -> bool {
    manifest.complete && manifest.version == SNAPSHOT_MANIFEST_VERSION
}

pub fn load_restorable_manifest(manifest_path: &Path) -> Result<SnapshotManifest, String> {
    let manifest = parse_snapshot_manifest(manifest_path)?;
    if manifest.version != SNAPSHOT_MANIFEST_VERSION {
        return Err(format!(
            "快照清单版本不受支持（{}）：{}",
            manifest.version,
            manifest_path.display()
        ));
    }
    if !manifest.complete {
        return Err(format!(
            "快照未完整完成，无法恢复：{}",
            manifest_path.display()
        ));
    }
    Ok(manifest)
}

fn discover_previous_snapshot(
    base_root: &Path,
    scope_id: &str,
) -> Result<(Option<SnapshotManifest>, Option<PathBuf>), String> {
    let mut snapshots = read_complete_snapshots(base_root, scope_id)?;
    snapshots.sort_by(|left, right| right.0.created_at.cmp(&left.0.created_at));
    Ok(match snapshots.into_iter().next() {
        Some((manifest, path)) => (Some(manifest), Some(path)),
        None => (None, None),
    })
}

fn read_complete_snapshots(
    base_root: &Path,
    scope_id: &str,
) -> Result<Vec<(SnapshotManifest, PathBuf)>, String> {
    let entries = fs::read_dir(base_root)
        .map_err(|error| format!("无法读取快照组 {}：{error}", base_root.display()))?;
    let mut snapshots = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => continue,
        };
        let path = entry.path();
        if !path.is_dir() || entry.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        let manifest_path = path.join(SNAPSHOT_MANIFEST_FILE);
        let manifest = match parse_snapshot_manifest(&manifest_path) {
            Ok(manifest) => manifest,
            Err(_) => continue,
        };
        if manifest_is_restorable(&manifest) && manifest.scope_id == scope_id {
            snapshots.push((manifest, path));
        }
    }
    Ok(snapshots)
}

fn build_manifest(
    snapshot_id: String,
    report_id: String,
    scope_id: String,
    complete: bool,
    manifest: &ScanManifest,
    files: &[FileRecord],
) -> SnapshotManifest {
    let source_roots = manifest
        .roots
        .iter()
        .map(|root| SnapshotRoot {
            path: root.path.display().to_string(),
            label: root.label.clone(),
        })
        .collect();
    let snapshot_files = files
        .iter()
        .map(|file| SnapshotFile {
            source_root: file.source_root.display().to_string(),
            source_label: file.source_label.clone(),
            source_path: file.absolute_path.display().to_string(),
            backup_path: backup_relative_path(manifest, file)
                .to_string_lossy()
                .to_string(),
            size: file.size,
            hash: file.hash.clone(),
            modified_unix_ms: file
                .modified_unix_ms
                .and_then(|value| u64::try_from(value).ok()),
            media: file.media.clone(),
        })
        .collect();
    SnapshotManifest {
        version: SNAPSHOT_MANIFEST_VERSION,
        snapshot_id,
        report_id,
        scope_id,
        created_at: chrono::Utc::now().to_rfc3339(),
        complete,
        source_roots,
        files: snapshot_files,
    }
}

fn snapshot_scope_id(manifest: &ScanManifest) -> String {
    let mut roots = manifest
        .roots
        .iter()
        .map(|root| format!("{}\0{}", root.path.to_string_lossy(), root.label))
        .collect::<Vec<_>>();
    roots.sort();
    let algorithm = manifest.hash_algorithm.label();
    let mut hasher = Sha256::new();
    hasher.update(b"lattice-snapshot-scope-v1\0");
    hasher.update(algorithm.as_bytes());
    for root in roots {
        hasher.update(b"\0");
        hasher.update(root.as_bytes());
    }
    format!("{:x}", hasher.finalize())
}

fn sanitize_base_name(value: &str) -> String {
    let trimmed = value.trim();
    let base = if trimmed.is_empty() {
        "Lattice Snapshots"
    } else {
        trimmed
    };
    let sanitized: String = base
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '\0' => '_',
            control if control.is_control() => '_',
            other => other,
        })
        .collect();
    let cleaned = sanitized.trim().trim_end_matches('.');
    if cleaned.is_empty() {
        "Lattice Snapshots".into()
    } else {
        cleaned.chars().take(120).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::{path_key, prepare_workspace};
    use crate::models::{DuplicatePolicy, HashAlgorithm, RootRecord, ScanManifest, ScanRequest};
    use crate::scanner::scan_job;
    use std::fs;
    use std::path::Path;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;

    #[test]
    fn finalize_writes_summary_sidecar() {
        let workspace_dir = tempfile::tempdir().unwrap();
        let source = workspace_dir.path().join("source");
        let target = workspace_dir.path().join("target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(source.join("a.txt"), b"data").unwrap();
        let request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: false,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (_, manifest) = scan_job(&request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let workspace = prepare_workspace(&target, "", &manifest).unwrap();
        let finalized =
            super::finalize_workspace(&workspace, "report-1234", &manifest, &[], true).unwrap();
        assert!(finalized.snapshot_id.starts_with("20"));
        let summary_path = finalized.job_root.join(super::SNAPSHOT_SUMMARY_FILE);
        let summary: super::SnapshotSummary =
            serde_json::from_str(&fs::read_to_string(&summary_path).unwrap()).unwrap();
        assert_eq!(summary.version, super::SNAPSHOT_SUMMARY_VERSION);
        assert!(summary.complete);
        assert_eq!(summary.snapshot_id, finalized.snapshot_id);
        assert_eq!(summary.report_id, "report-1234");
        assert_eq!(summary.file_count, 0);
        assert_eq!(summary.total_bytes, 0);
        assert_eq!(summary.source_roots.len(), 1);
        assert!(summary.manifest_size > 0);
        assert!(summary.manifest_modified_unix_ms.is_some());
    }

    #[test]
    fn snapshot_scope_is_stable_for_same_sources() {
        let workspace = tempfile::tempdir().unwrap();
        let source = workspace.path().join("source");
        let target = workspace.path().join("target");
        fs::create_dir_all(&source).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(source.join("a.txt"), b"same").unwrap();
        let request = ScanRequest {
            sources: vec![source.display().to_string()],
            include_hidden: false,
            skip_empty: false,
            duplicate_policy: DuplicatePolicy::Skip,
            hash_algorithm: HashAlgorithm::Sha256,
            exclude_globs: Vec::new(),
            skip_system_dirs: true,
            max_file_size_bytes: None,
        };
        let (_, manifest) = scan_job(&request, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
        let first = prepare_workspace(&target, "", &manifest).unwrap();
        let second = prepare_workspace(&target, "Different folder label", &manifest).unwrap();
        assert_eq!(first.scope_id, second.scope_id);
        assert_ne!(first.base_root, second.base_root);
    }

    #[test]
    fn path_keys_are_stable_for_nested_paths() {
        let key = path_key(Path::new("nested/folder/file.txt"));
        assert_eq!(key, "nested/folder/file.txt");
        let manifest = ScanManifest {
            roots: vec![RootRecord {
                path: Path::new("root").to_path_buf(),
                label: "root".into(),
            }],
            files: Vec::new(),
            hash_algorithm: HashAlgorithm::Sha256,
        };
        assert_eq!(manifest.roots.len(), 1);
    }
}
