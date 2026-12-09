import { ArchiveRestore, AlertTriangle, Check, FolderOpen, LoaderCircle, ScanSearch } from "lucide-react";
import { useMemo } from "react";
import {
  formatCount,
  translateMessage,
  translateUiText,
  useUiLanguage
} from "../i18n";
import { basename, formatBytes, formatDate, shortPath } from "../lib/format";
import { humanizeError } from "../lib/errors";
import type {
  BackupSummary,
  RestoreDiscovery,
  RestoreSnapshotDescriptor
} from "../types";
import { PanelHeading } from "./ui";

export function SnapshotSourcePanel({
  historyItems,
  sourcePath,
  onSourcePathChange,
  discovery,
  discovering,
  discoverError,
  selectedManifestPath,
  onSelectSnapshot,
  onScan,
  onChooseFolder,
  disabled,
  eyebrow = "RESTORE SOURCE",
  title = "选择备份来源"
}: {
  historyItems: BackupSummary[];
  sourcePath: string;
  onSourcePathChange: (value: string) => void;
  discovery: RestoreDiscovery | null;
  discovering: boolean;
  discoverError: string;
  selectedManifestPath: string | null;
  onSelectSnapshot: (snapshot: RestoreSnapshotDescriptor) => void;
  onScan: (path: string) => void;
  onChooseFolder: () => void;
  disabled: boolean;
  eyebrow?: string;
  title?: string;
}) {
  const language = useUiLanguage();
  const quickPicks = useMemo(() => {
    const seen = new Set<string>();
    const picks: Array<{ manifestPath: string; root: string; createdAt: string }> = [];
    for (const item of historyItems) {
      for (const target of item.destinations) {
        if (!target.snapshotManifestPath || seen.has(target.snapshotManifestPath)) continue;
        seen.add(target.snapshotManifestPath);
        picks.push({
          manifestPath: target.snapshotManifestPath,
          root: target.root,
          createdAt: item.finishedAt
        });
        if (picks.length >= 8) return picks;
      }
    }
    return picks;
  }, [historyItems]);

  return (
    <section className="panel restore-source-panel">
      <PanelHeading
        eyebrow={eyebrow}
        title={translateUiText(title, language)}
        action={
          <button
            className="secondary-button"
            onClick={onChooseFolder}
            disabled={disabled || discovering}
          >
            {discovering ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <FolderOpen size={16} />
            )}
            {translateUiText("选择备份目录", language)}
          </button>
        }
      />
      <div className="restore-quick-picks">
        <span className="restore-quick-label">{translateUiText("最近备份", language)}</span>
        {quickPicks.length === 0 ? (
          <small>{translateUiText("完成一次备份后，可在这里快速选择。", language)}</small>
        ) : (
          quickPicks.map((pick) => (
            <button
              key={pick.manifestPath}
              className={`restore-quick-pick ${
                selectedManifestPath === pick.manifestPath ? "selected" : ""
              }`}
              onClick={() => {
                onSourcePathChange(pick.manifestPath);
                onScan(pick.manifestPath);
              }}
              disabled={disabled || discovering}
              title={pick.manifestPath}
            >
              <ArchiveRestore size={14} />
              <span dir="ltr">{shortPath(pick.root, 42)}</span>
              <small>{formatDate(pick.createdAt, language)}</small>
            </button>
          ))
        )}
      </div>
      <div className="restore-source-row">
        <label className="restore-path-field">
          <span>{translateUiText("备份目录或清单文件", language)}</span>
          <input
            dir="ltr"
            value={sourcePath}
            onChange={(event) => onSourcePathChange(event.target.value)}
            placeholder={translateUiText(
              "备份目录、快照目录或 .lattice-snapshot.json 路径",
              language
            )}
            onKeyDown={(event) => {
              if (event.key === "Enter") onScan(sourcePath);
            }}
            disabled={disabled}
          />
        </label>
        <button
          className="primary-button compact"
          onClick={() => onScan(sourcePath)}
          disabled={!sourcePath.trim() || discovering || disabled}
        >
          {discovering ? <LoaderCircle size={16} className="spin" /> : <ScanSearch size={16} />}
          {translateUiText("扫描快照", language)}
        </button>
      </div>
      {discoverError && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{humanizeError(discoverError, language)}</span>
        </div>
      )}
      {discovery && discovery.snapshots.length > 0 && (
        <>
          <div className="restore-discovery-meta">
            <span>
              {translateMessage(language, "restoreSnapshotsFound", {
                count: discovery.snapshots.length
              })}
            </span>
            <small dir="ltr" title={discovery.scannedPath}>
              {shortPath(discovery.scannedPath, 90)}
            </small>
          </div>
          {discovery.warnings.length > 0 && (
            <div className="inline-note warning-note">
              <AlertTriangle size={16} />
              <span>{discovery.warnings.join(" · ")}</span>
            </div>
          )}
          <div className="restore-snapshot-list">
            {discovery.snapshots.map((snapshot) => (
              <button
                key={snapshot.manifestPath}
                className={`restore-snapshot-row ${
                  snapshot.manifestPath === selectedManifestPath ? "selected" : ""
                }`}
                onClick={() => {
                  if (disabled) return;
                  onSelectSnapshot(snapshot);
                }}
                disabled={disabled}
              >
                <span className="restore-snapshot-check">
                  {snapshot.manifestPath === selectedManifestPath && <Check size={13} />}
                </span>
                <span className="restore-snapshot-copy">
                  <strong dir="ltr">{snapshot.snapshotId}</strong>
                  <small>
                    {formatDate(snapshot.createdAt, language)} ·{" "}
                    {formatCount(language, "files", snapshot.fileCount)} ·{" "}
                    {formatBytes(snapshot.totalBytes, language)}
                  </small>
                  <em dir="ltr">
                    {snapshot.sourceRoots
                      .map((root) => root.label || basename(root.path))
                      .join(" · ")}
                  </em>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
