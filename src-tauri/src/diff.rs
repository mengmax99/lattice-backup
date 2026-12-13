//! Comparison between two immutable snapshots of the same scope.

use crate::models::{SnapshotDiffEntry, SnapshotDiffSummary};
use crate::snapshots::SnapshotManifest;
use std::collections::HashMap;

const DIFF_PREVIEW_LIMIT: usize = 500;

pub fn compare_manifests(
    base: &SnapshotManifest,
    compare: &SnapshotManifest,
    base_manifest_path: &str,
    compare_manifest_path: &str,
) -> SnapshotDiffSummary {
    let mut warnings = Vec::new();
    if base.scope_id != compare.scope_id {
        warnings.push(
            "两个快照来自不同的源目录范围，差异结果可能包含大量无关的新增与删除。".to_string(),
        );
    }
    if !base.complete || !compare.complete {
        warnings.push("其中一个快照未完整写入，差异结果仅供参考。".to_string());
    }
    if base.snapshot_id == compare.snapshot_id {
        warnings.push("两次选择的是同一份快照。".to_string());
    }

    let base_index: HashMap<&str, _> = base
        .files
        .iter()
        .map(|file| (file.backup_path.as_str(), file))
        .collect();
    let compare_index: HashMap<&str, ()> = compare
        .files
        .iter()
        .map(|file| (file.backup_path.as_str(), ()))
        .collect();

    let mut added = Vec::new();
    let mut modified = Vec::new();
    let mut unchanged_count = 0usize;
    for file in &compare.files {
        match base_index.get(file.backup_path.as_str()) {
            None => added.push(diff_entry(file, None)),
            Some(previous) => {
                if previous.hash != file.hash || previous.size != file.size {
                    modified.push(diff_entry(file, Some(previous.size)));
                } else {
                    unchanged_count += 1;
                }
            }
        }
    }
    let mut removed = Vec::new();
    for file in &base.files {
        if !compare_index.contains_key(file.backup_path.as_str()) {
            removed.push(diff_entry(file, None));
        }
    }

    added.sort_by(|left, right| left.backup_path.cmp(&right.backup_path));
    modified.sort_by(|left, right| left.backup_path.cmp(&right.backup_path));
    removed.sort_by(|left, right| left.backup_path.cmp(&right.backup_path));

    let added_count = added.len();
    let modified_count = modified.len();
    let removed_count = removed.len();
    let added_bytes: u64 = added.iter().map(|entry| entry.size).sum();
    let removed_bytes: u64 = removed.iter().map(|entry| entry.size).sum();
    let modified_bytes: u64 = modified.iter().map(|entry| entry.size).sum();
    let truncated = added_count > DIFF_PREVIEW_LIMIT
        || modified_count > DIFF_PREVIEW_LIMIT
        || removed_count > DIFF_PREVIEW_LIMIT;
    added.truncate(DIFF_PREVIEW_LIMIT);
    modified.truncate(DIFF_PREVIEW_LIMIT);
    removed.truncate(DIFF_PREVIEW_LIMIT);

    SnapshotDiffSummary {
        base_snapshot_id: base.snapshot_id.clone(),
        compare_snapshot_id: compare.snapshot_id.clone(),
        base_created_at: base.created_at.clone(),
        compare_created_at: compare.created_at.clone(),
        base_manifest_path: base_manifest_path.to_string(),
        compare_manifest_path: compare_manifest_path.to_string(),
        added_count,
        modified_count,
        removed_count,
        unchanged_count,
        added_bytes,
        modified_bytes,
        removed_bytes,
        added,
        modified,
        removed,
        truncated,
        warnings,
    }
}

fn diff_entry(
    file: &crate::snapshots::SnapshotFile,
    previous_size: Option<u64>,
) -> SnapshotDiffEntry {
    SnapshotDiffEntry {
        backup_path: file.backup_path.clone(),
        source_path: file.source_path.clone(),
        size: file.size,
        previous_size,
    }
}

#[cfg(test)]
mod tests {
    use super::compare_manifests;
    use crate::snapshots::{SnapshotFile, SnapshotManifest, SnapshotRoot};

    fn file(path: &str, size: u64, hash: &str) -> SnapshotFile {
        SnapshotFile {
            source_root: "C:/src".into(),
            source_label: "src".into(),
            source_path: format!("C:/src/{path}"),
            backup_path: path.into(),
            size,
            hash: hash.into(),
            modified_unix_ms: None,
            media: None,
        }
    }

    fn manifest(id: &str, scope: &str, files: Vec<SnapshotFile>) -> SnapshotManifest {
        SnapshotManifest {
            version: 1,
            snapshot_id: id.into(),
            report_id: "report".into(),
            scope_id: scope.into(),
            created_at: "2026-12-13T00:00:00Z".into(),
            complete: true,
            source_roots: vec![SnapshotRoot {
                path: "C:/src".into(),
                label: "src".into(),
            }],
            files,
        }
    }

    #[test]
    fn compares_added_modified_and_removed_files() {
        let base = manifest(
            "snap-a",
            "scope",
            vec![
                file("keep.txt", 4, "aa"),
                file("change.txt", 4, "bb"),
                file("gone.txt", 3, "cc"),
            ],
        );
        let compare = manifest(
            "snap-b",
            "scope",
            vec![
                file("keep.txt", 4, "aa"),
                file("change.txt", 8, "dd"),
                file("new.txt", 5, "ee"),
            ],
        );
        let diff = compare_manifests(&base, &compare, "a.json", "b.json");
        assert_eq!(diff.added_count, 1);
        assert_eq!(diff.modified_count, 1);
        assert_eq!(diff.removed_count, 1);
        assert_eq!(diff.unchanged_count, 1);
        assert_eq!(diff.added[0].backup_path, "new.txt");
        assert_eq!(diff.modified[0].backup_path, "change.txt");
        assert_eq!(diff.modified[0].previous_size, Some(4));
        assert_eq!(diff.removed[0].backup_path, "gone.txt");
        assert_eq!(diff.added_bytes, 5);
        assert_eq!(diff.removed_bytes, 3);
        assert!(diff.warnings.is_empty());
    }

    #[test]
    fn warns_when_scopes_differ_or_snapshot_repeats() {
        let base = manifest("snap-a", "scope-a", vec![file("one.txt", 1, "aa")]);
        let same = manifest("snap-a", "scope-b", vec![file("one.txt", 1, "aa")]);
        let diff = compare_manifests(&base, &same, "a.json", "b.json");
        assert_eq!(diff.added_count, 0);
        assert_eq!(diff.removed_count, 0);
        assert_eq!(diff.unchanged_count, 1);
        assert!(diff
            .warnings
            .iter()
            .any(|warning| warning.contains("不同的源目录范围")));
        assert!(diff
            .warnings
            .iter()
            .any(|warning| warning.contains("同一份快照")));
    }
}
