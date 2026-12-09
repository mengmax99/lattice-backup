import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Activity,
  AlertTriangle,
  ArchiveRestore,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleStop,
  Clock3,
  Copy,
  Cpu,
  Database,
  Download,
  FileCheck2,
  FileText,
  Fingerprint,
  FolderOpen,
  FolderTree,
  Film,
  Gauge,
  Github,
  HardDrive,
  History,
  Home,
  Info,
  Layers3,
  Languages,
  LoaderCircle,
  LockKeyhole,
  Network,
  Pause,
  Pencil,
  Plus,
  Play,
  RefreshCw,
  ScanSearch,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UploadCloud,
  Wifi,
  X,
  Zap
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  defaultUiPreferences,
  formatCount,
  formatWeekday,
  installDomTranslation,
  isRtlLanguage,
  translateMessage,
  translateUiText,
  UiLanguageContext,
  uiLanguageOptions,
  useUiLanguage,
  type UiLanguage,
  type UiPreferences
} from "../i18n";
import { humanizeError } from "../lib/errors";
import {
  basename,
  formatBytes,
  formatDate,
  formatDuration,
  formatNumberForLocale,
  formatSpeed,
  shortPath
} from "../lib/format";
import {
  AUTHOR_HOMEPAGE,
  AUTHOR_NAME,
  defaultSettings,
  defaultTaskSchedule,
  estimateBackupTime,
  hashAlgorithmLabels,
  normalizeBackupSummary,
  normalizeRemoteProfile,
  normalizeTaskTemplate,
  nextTaskRunAt,
  reportLanguageLabels,
  uniquePaths,
  type BackupTimeEstimate
} from "../lib/domain";
import {
  localizedBackupProgressMessage,
  localizedRemoteProgressMessage,
  localizedScanProgressMessage
} from "../lib/progress";
import {
  RunProgress,
  StatCard,
  PanelHeading,
  PipelineStep,
  HardwareRow,
  Toggle,
  ChoiceCard,
  SettingRow,
  InfoTile
} from "../components/ui";
import { SnapshotSourcePanel } from "../components/SnapshotSourcePanel";
import type {
  BackupProgress,
  BackupSummary,
  BackupTaskTemplate,
  DestinationProfile,
  HashAlgorithm,
  JobProgressSnapshot,
  JobSettings,
  Page,
  RemoteConnectionInfo,
  RemoteProfile,
  RemoteProtocol,
  RemoteTransferProgress,
  RemoteTransferSummary,
  RestoreDiscovery,
  RestoreFileEntry,
  RestoreFileListRequest,
  RestoreFilePage,
  RestoreProgress,
  RestoreSummary,
  ScanProgress,
  ScanSummary,
  TaskSchedule
} from "../types";

export function RestoreView({
  historyItems,
  progress,
  result,
  restoring,
  paused,
  onStart,
  onCancel,
  onTogglePause,
  onOpenPath,
  onDismissResult
}: {
  historyItems: BackupSummary[];
  progress: RestoreProgress | null;
  result: RestoreSummary | null;
  restoring: boolean;
  paused: boolean;
  onStart: (request: {
    manifestPath: string;
    snapshotId: string;
    destination: string;
    backupPaths: string[] | null;
    verifyAfterCopy: boolean;
    preserveTimestamps: boolean;
  }) => Promise<void>;
  onCancel: () => Promise<void>;
  onTogglePause: () => Promise<void>;
  onOpenPath: (path: string) => Promise<void>;
  onDismissResult: () => void;
}) {
  const language = useUiLanguage();
  const [sourcePath, setSourcePath] = useState("");
  const [discovery, setDiscovery] = useState<RestoreDiscovery | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [selectedManifestPath, setSelectedManifestPath] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState<"all" | "custom">("all");
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [selectedSizes, setSelectedSizes] = useState<Record<string, number>>({});
  const [destination, setDestination] = useState("");
  const [verifyAfterCopy, setVerifyAfterCopy] = useState(true);
  const [preserveTimestamps, setPreserveTimestamps] = useState(true);
  const [formError, setFormError] = useState("");

  const selectedSnapshot =
    discovery?.snapshots.find((snapshot) => snapshot.manifestPath === selectedManifestPath) ??
    null;
  const customSelectedBytes = selectedPaths.reduce(
    (sum, path) => sum + (selectedSizes[path] ?? 0),
    0
  );

  const verifyFactor = (result?.verifyAfterCopy ?? verifyAfterCopy) ? 2 : 1;
  const totalWorkBytes = (progress?.totalBytes ?? 0) * verifyFactor;
  const doneWorkBytes = progress ? progress.copiedBytes + progress.verifiedBytes : 0;
  const progressPercent = progress
    ? progress.phase === "complete"
      ? 100
      : totalWorkBytes > 0
        ? Math.min(100, (doneWorkBytes / totalWorkBytes) * 100)
        : progress.totalFiles > 0
          ? Math.min(100, (progress.processedFiles / progress.totalFiles) * 100)
          : 0
    : 0;
  const remainingWorkBytes = Math.max(0, totalWorkBytes - doneWorkBytes);
  const progressEtaMs =
    progress && progress.speedBytesPerSecond > 0 && remainingWorkBytes > 0
      ? (remainingWorkBytes / progress.speedBytesPerSecond) * 1000
      : null;
  const progressTitle = !progress
    ? translateMessage(language, "progressRestorePreparing")
    : progress.phase === "preparing"
      ? translateMessage(language, "progressRestorePreparing")
      : progress.phase === "complete"
        ? translateMessage(language, "progressRestoreComplete")
        : progress.phase === "cancelled"
          ? translateMessage(language, "progressRestoreCancelled")
          : translateMessage(language, "progressRestoreCopying");

  async function runDiscovery(rawPath: string) {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      setDiscoverError(translateUiText("请输入快照目录或清单文件路径", language));
      return;
    }
    setDiscovering(true);
    setDiscoverError("");
    try {
      const discovered = await invoke<RestoreDiscovery>("discover_restore_snapshots", {
        path: trimmed
      });
      setDiscovery(discovered);
      setFormError("");
      onDismissResult();
      setSelectedManifestPath(discovered.snapshots[0]?.manifestPath ?? null);
      setSelectedPaths([]);
      setSelectedSizes({});
      setSelectionMode("all");
      if (discovered.snapshots.length === 0) {
        setDiscoverError(translateUiText("在所选位置未找到可恢复的完整快照。", language));
      }
    } catch (error) {
      setDiscovery(null);
      setSelectedManifestPath(null);
      setDiscoverError(String(error));
    } finally {
      setDiscovering(false);
    }
  }

  async function chooseBackupFolder() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: translateUiText("选择备份目标或快照目录", language)
      });
      if (!selected) return;
      const path = Array.isArray(selected) ? selected[0] : selected;
      setSourcePath(path);
      await runDiscovery(path);
    } catch (error) {
      setDiscoverError(String(error));
    }
  }

  async function chooseDestination() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: translateUiText("选择恢复目标文件夹", language)
      });
      if (!selected) return;
      setDestination(Array.isArray(selected) ? selected[0] : selected);
    } catch (error) {
      setFormError(String(error));
    }
  }

  function startRestore() {
    if (!selectedSnapshot) {
      setFormError(translateUiText("请先选择一个快照。", language));
      return;
    }
    if (!destination.trim()) {
      setFormError(translateUiText("请选择恢复目标文件夹。", language));
      return;
    }
    if (selectionMode === "custom" && selectedPaths.length === 0) {
      setFormError(translateUiText("请至少勾选一个文件。", language));
      return;
    }
    setFormError("");
    void onStart({
      manifestPath: selectedSnapshot.manifestPath,
      snapshotId: selectedSnapshot.snapshotId,
      destination: destination.trim(),
      backupPaths: selectionMode === "custom" ? selectedPaths : null,
      verifyAfterCopy,
      preserveTimestamps
    });
  }

  return (
    <div className="restore-stack">
      <SnapshotSourcePanel
        historyItems={historyItems}
        sourcePath={sourcePath}
        onSourcePathChange={setSourcePath}
        discovery={discovery}
        discovering={discovering}
        discoverError={discoverError}
        selectedManifestPath={selectedManifestPath}
        onSelectSnapshot={(snapshot) => {
          setSelectedManifestPath(snapshot.manifestPath);
          setSelectedPaths([]);
          setSelectedSizes({});
          setSelectionMode("all");
        }}
        onScan={(path) => void runDiscovery(path)}
        onChooseFolder={() => void chooseBackupFolder()}
        disabled={restoring}
      />

      {selectedSnapshot && (
        <section className="panel restore-selection-panel">
          <PanelHeading
            eyebrow="RESTORE CONTENT"
            title={translateUiText("选择恢复内容", language)}
          />
          <div className="restore-choice-grid">
            <ChoiceCard
              selected={selectionMode === "all"}
              icon={<Layers3 size={20} />}
              title={translateUiText("恢复整个快照", language)}
              copy={`${formatCount(language, "files", selectedSnapshot.fileCount)} · ${formatBytes(
                selectedSnapshot.totalBytes,
                language
              )}`}
              onClick={() => {
                if (!restoring) setSelectionMode("all");
              }}
            />
            <ChoiceCard
              selected={selectionMode === "custom"}
              icon={<FileCheck2 size={20} />}
              title={translateUiText("仅恢复勾选文件", language)}
              copy={translateUiText("从快照清单中挑选需要的文件。", language)}
              onClick={() => {
                if (!restoring) setSelectionMode("custom");
              }}
            />
          </div>
          {selectionMode === "custom" && (
            <RestoreFilePicker
              manifestPath={selectedSnapshot.manifestPath}
              selected={selectedPaths}
              onChange={setSelectedPaths}
              onPageLoaded={(files) =>
                setSelectedSizes((previous) => {
                  const next = { ...previous };
                  for (const file of files) next[file.backupPath] = file.size;
                  return next;
                })
              }
              language={language}
              disabled={restoring}
            />
          )}
        </section>
      )}

      {selectedSnapshot && (
        <section className="panel restore-destination-panel">
          <PanelHeading
            eyebrow="RESTORE DESTINATION"
            title={translateUiText("恢复目标与选项", language)}
          />
          <div className="restore-source-row">
            <label className="restore-path-field">
              <span>{translateUiText("恢复目标文件夹", language)}</span>
              <input
                dir="ltr"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                placeholder={translateUiText("选择或输入一个已存在的文件夹", language)}
                disabled={restoring}
              />
            </label>
            <button
              className="secondary-button"
              onClick={() => void chooseDestination()}
              disabled={restoring}
            >
              <FolderOpen size={16} />
              {translateUiText("选择文件夹", language)}
            </button>
          </div>
          <div className="restore-option-list">
            <SettingRow
              icon={<ShieldCheck size={18} />}
              title={translateUiText("复制后校验", language)}
              copy={translateUiText("逐文件回读并比对快照中的内容指纹。", language)}
              control={
                <Toggle
                  label=""
                  ariaLabel={translateUiText("复制后校验", language)}
                  checked={verifyAfterCopy}
                  onChange={(value) => {
                    if (!restoring) setVerifyAfterCopy(value);
                  }}
                />
              }
            />
            <SettingRow
              icon={<Clock3 size={18} />}
              title={translateUiText("保留修改时间", language)}
              copy={translateUiText("把文件修改时间恢复为备份时的值。", language)}
              control={
                <Toggle
                  label=""
                  ariaLabel={translateUiText("保留修改时间", language)}
                  checked={preserveTimestamps}
                  onChange={(value) => {
                    if (!restoring) setPreserveTimestamps(value);
                  }}
                />
              }
            />
          </div>
          <div className="restore-summary-line">
            <Info size={16} />
            <span>
              {translateMessage(language, "restoreSummaryLine", {
                count:
                  selectionMode === "custom"
                    ? selectedPaths.length
                    : selectedSnapshot.fileCount,
                size: formatBytes(
                  selectionMode === "custom"
                    ? customSelectedBytes
                    : selectedSnapshot.totalBytes,
                  language
                )
              })}
            </span>
            <small>{translateUiText("同名文件已存在时将跳过，绝不覆盖。", language)}</small>
          </div>
          {formError && (
            <div className="inline-note warning-note">
              <AlertTriangle size={16} />
              <span>{humanizeError(formError, language)}</span>
            </div>
          )}
          <div className="restore-launch-row">
            <button
              className="primary-button"
              onClick={startRestore}
              disabled={
                restoring ||
                !destination.trim() ||
                (selectionMode === "custom" && selectedPaths.length === 0)
              }
            >
              {restoring ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <ArchiveRestore size={17} />
              )}
              {translateUiText("开始恢复", language)}
            </button>
          </div>
        </section>
      )}

      {restoring && progress && (
        <RunProgress
          kind="restore"
          title={paused ? translateUiText("恢复已暂停", language) : progressTitle}
          detail={progress.currentFile || translateUiText("正在准备恢复文件", language)}
          percent={progressPercent}
          files={`${formatNumberForLocale(progress.processedFiles, language)} / ${formatNumberForLocale(
            progress.totalFiles,
            language
          )}`}
          bytes={`${formatBytes(progress.copiedBytes, language)} / ${formatBytes(
            progress.totalBytes,
            language
          )}`}
          verifyBytes={
            (result?.verifyAfterCopy ?? verifyAfterCopy)
              ? formatBytes(progress.verifiedBytes, language)
              : undefined
          }
          speed={
            progress.speedBytesPerSecond > 0
              ? formatSpeed(progress.speedBytesPerSecond, language)
              : undefined
          }
          eta={progressEtaMs !== null ? formatDuration(progressEtaMs, language) : undefined}
          target={destination || undefined}
          paused={paused}
          onTogglePause={() => void onTogglePause()}
          onCancel={() => void onCancel()}
        />
      )}

      {result && !restoring && (
        <RestoreResultCard
          result={result}
          language={language}
          onOpenPath={(path) => void onOpenPath(path)}
          onRestoreAgain={startRestore}
          onDismiss={onDismissResult}
        />
      )}
    </div>
  );
}

export function RestoreFilePicker({
  manifestPath,
  selected,
  onChange,
  onPageLoaded,
  language,
  disabled
}: {
  manifestPath: string;
  selected: string[];
  onChange: (paths: string[]) => void;
  onPageLoaded: (files: RestoreFileEntry[]) => void;
  language: UiLanguage;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<RestoreFilePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOffset(0);
  }, [debouncedQuery, manifestPath]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void invoke<RestoreFilePage>("list_restore_files", {
      request: {
        manifestPath,
        offset,
        limit: 100,
        query: debouncedQuery
      }
    })
      .then((result) => {
        if (active) {
          setPage(result);
          onPageLoaded(result.files);
        }
      })
      .catch((reason) => {
        if (active) {
          setPage(null);
          setError(String(reason));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [manifestPath, offset, debouncedQuery]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const pageFiles = page?.files ?? [];
  const pagePaths = pageFiles.map((file) => file.backupPath);
  const allPageSelected =
    pagePaths.length > 0 && pagePaths.every((path) => selectedSet.has(path));
  const limit = page?.limit ?? 100;
  const total = page?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  function toggle(path: string) {
    onChange(
      selectedSet.has(path)
        ? selected.filter((item) => item !== path)
        : [...selected, path]
    );
  }

  function togglePage() {
    if (allPageSelected) {
      onChange(selected.filter((path) => !pagePaths.includes(path)));
    } else {
      onChange([...selected, ...pagePaths.filter((path) => !selectedSet.has(path))]);
    }
  }

  return (
    <div className="restore-file-picker">
      <div className="restore-file-toolbar">
        <label className="restore-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={translateUiText("搜索文件路径", language)}
            disabled={disabled}
          />
        </label>
        <span className="restore-selected-count">
          {translateMessage(language, "restoreSelectedCount", { count: selected.length })}
        </span>
        <button className="text-button" onClick={togglePage} disabled={disabled || pageFiles.length === 0}>
          <Check size={14} /> {translateUiText("全选本页", language)}
        </button>
        <button
          className="text-button"
          onClick={() => onChange([])}
          disabled={disabled || selected.length === 0}
        >
          <X size={14} /> {translateUiText("清空", language)}
        </button>
      </div>
      {error && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{humanizeError(error, language)}</span>
        </div>
      )}
      <div className="restore-file-list">
        {loading && !page ? (
          <div className="restore-file-empty">
            <LoaderCircle size={18} className="spin" /> {translateUiText("正在加载文件列表…", language)}
          </div>
        ) : pageFiles.length === 0 ? (
          <div className="restore-file-empty">
            {translateUiText("没有匹配的文件。", language)}
          </div>
        ) : (
          pageFiles.map((file) => (
            <label
              key={file.backupPath}
              className={`restore-file-row ${selectedSet.has(file.backupPath) ? "selected" : ""}`}
            >
              <input
                type="checkbox"
                checked={selectedSet.has(file.backupPath)}
                onChange={() => toggle(file.backupPath)}
                disabled={disabled}
              />
              <span className="restore-file-path" dir="ltr" title={file.sourcePath}>
                {shortPath(file.backupPath, 86)}
              </span>
              <span className="restore-file-meta" dir="ltr">
                {formatBytes(file.size, language)}
              </span>
            </label>
          ))
        )}
      </div>
      <div className="restore-pagination">
        <button
          className="icon-button"
          onClick={() => setOffset(Math.max(0, offset - limit))}
          disabled={disabled || offset === 0}
          aria-label={translateUiText("上一页", language)}
        >
          <ChevronLeft size={16} />
        </button>
        <span dir="ltr">
          {translateMessage(language, "restorePageOf", { page: currentPage, pages })}
        </span>
        <button
          className="icon-button"
          onClick={() => setOffset(offset + limit)}
          disabled={disabled || offset + limit >= total}
          aria-label={translateUiText("下一页", language)}
        >
          <ChevronRight size={16} />
        </button>
        {loading && <LoaderCircle size={14} className="spin" />}
      </div>
    </div>
  );
}

export function RestoreResultCard({
  result,
  language,
  onOpenPath,
  onRestoreAgain,
  onDismiss
}: {
  result: RestoreSummary;
  language: UiLanguage;
  onOpenPath: (path: string) => void;
  onRestoreAgain: () => void;
  onDismiss: () => void;
}) {
  const cancelled = result.status === "cancelled";
  const completed = result.status === "completed";
  const title = cancelled
    ? translateUiText("恢复已取消，已完成文件保留", language)
    : completed
      ? translateUiText("恢复完成，文件已就绪", language)
      : translateUiText("恢复完成，请检查跳过与失败项", language);
  return (
    <section className={`backup-result restore-result ${result.status}`}>
      <div className="result-banner">
        <div className="result-seal">
          {completed ? <ShieldCheck size={29} /> : <AlertTriangle size={29} />}
        </div>
        <div>
          <div className="eyebrow">RESTORE REPORT</div>
          <h2>{title}</h2>
          <p>
            {formatCount(language, "files", result.totalFiles)} ·{" "}
            {formatBytes(result.totalBytes, language)} · {formatDuration(result.elapsedMs, language)}
          </p>
        </div>
      </div>
      <div className="restore-result-stats">
        <div>
          <span>{translateUiText("已恢复", language)}</span>
          <strong>{formatNumberForLocale(result.restoredFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("已校验", language)}</span>
          <strong>{formatNumberForLocale(result.verifiedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("已跳过", language)}</span>
          <strong>{formatNumberForLocale(result.skippedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("失败", language)}</span>
          <strong>{formatNumberForLocale(result.failedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("已恢复数据", language)}</span>
          <strong>{formatBytes(result.restoredBytes, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("用时", language)}</span>
          <strong>{formatDuration(result.elapsedMs, language)}</strong>
        </div>
      </div>
      {result.issues.length > 0 && (
        <div className="restore-issues">
          <h3>{translateUiText("跳过与失败明细", language)}</h3>
          {result.issues.map((issue, index) => (
            <div className="restore-issue-row" key={`${issue.backupPath}-${index}`}>
              <span className={`restore-issue-status ${issue.status}`}>
                {issue.status === "skippedExisting"
                  ? translateUiText("目标已存在", language)
                  : translateUiText("失败", language)}
              </span>
              <span className="restore-issue-path" dir="ltr" title={issue.destinationPath || issue.backupPath}>
                {shortPath(issue.backupPath, 86)}
              </span>
              <span className="restore-issue-error">{issue.error ?? ""}</span>
            </div>
          ))}
          {result.issuesTruncated && (
            <small>
              {translateMessage(language, "restoreIssuesMore", {
                count: result.issues.length
              })}
            </small>
          )}
        </div>
      )}
      {result.warnings.length > 0 && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{result.warnings.join(" · ")}</span>
        </div>
      )}
      <div className="report-actions">
        <div>
          <FolderOpen size={17} />
          <span dir="ltr" title={result.destination}>
            {shortPath(result.destination, 86)}
          </span>
        </div>
        <div>
          <button className="secondary-button" onClick={() => onOpenPath(result.destination)}>
            <FolderOpen size={16} /> {translateUiText("打开恢复目录", language)}
          </button>
          <button className="secondary-button" onClick={() => onOpenPath(result.manifestPath)}>
            <Layers3 size={16} /> {translateUiText("快照清单", language)}
          </button>
          <button className="secondary-button" onClick={onDismiss}>
            {translateUiText("完成", language)}
          </button>
          <button className="primary-button compact" onClick={onRestoreAgain}>
            <RefreshCw size={16} /> {translateUiText("再次恢复", language)}
          </button>
        </div>
      </div>
    </section>
  );
}
