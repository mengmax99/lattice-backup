import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  FolderOpen,
  Layers3,
  LoaderCircle,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  formatCount,
  translateMessage,
  translateUiText,
  useUiLanguage,
  type UiLanguage
} from "../i18n";
import { humanizeError } from "../lib/errors";
import {
  formatBytes,
  formatDate,
  formatDuration,
  formatNumberForLocale,
  formatSpeed,
  shortPath
} from "../lib/format";
import type {
  BackupSummary,
  MhlExportResult,
  MhlVerifySummary,
  RestoreDiscovery,
  RestoreSnapshotDescriptor,
  SnapshotDiffSummary,
  VerifyIssue,
  VerifyProgress,
  VerifySummary
} from "../types";
import { SnapshotSourcePanel } from "../components/SnapshotSourcePanel";
import { PanelHeading, RunProgress } from "../components/ui";

export function VerifyView({
  historyItems,
  progress,
  result,
  verifying,
  paused,
  onStart,
  onCancel,
  onTogglePause,
  onOpenPath,
  onDismissResult
}: {
  historyItems: BackupSummary[];
  progress: VerifyProgress | null;
  result: VerifySummary | null;
  verifying: boolean;
  paused: boolean;
  onStart: (request: {
    manifestPath: string;
    snapshotId: string;
    backupPaths: string[] | null;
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
  const [formError, setFormError] = useState("");
  const [mhlProgress, setMhlProgress] = useState<VerifyProgress | null>(null);
  const [mhlExporting, setMhlExporting] = useState(false);
  const [mhlVerifying, setMhlVerifying] = useState(false);
  const [mhlPaused, setMhlPaused] = useState(false);
  const [mhlExport, setMhlExport] = useState<MhlExportResult | null>(null);
  const [mhlVerify, setMhlVerify] = useState<MhlVerifySummary | null>(null);
  const [mhlError, setMhlError] = useState("");
  const mhlJobRef = useRef<string | null>(null);
  const mhlBusy = mhlExporting || mhlVerifying;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<VerifyProgress>("mhl-progress", (event) => {
      if (event.payload.jobId === mhlJobRef.current) {
        setMhlProgress(event.payload);
      }
    }).then((stop) => {
      if (disposed) {
        stop();
      } else {
        unlisten = stop;
      }
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  function resetMhlOutput() {
    setMhlProgress(null);
    setMhlPaused(false);
    setMhlError("");
    setMhlExport(null);
    setMhlVerify(null);
  }

  async function startMhlExport() {
    if (!selectedSnapshot || mhlBusy || verifying) return;
    const jobId = crypto.randomUUID();
    mhlJobRef.current = jobId;
    resetMhlOutput();
    setMhlExporting(true);
    try {
      const result = await invoke<MhlExportResult>("export_mhl", {
        request: {
          jobId,
          snapshotManifestPath: selectedSnapshot.manifestPath
        }
      });
      setMhlExport(result);
    } catch (error) {
      setMhlError(String(error));
    } finally {
      setMhlExporting(false);
      mhlJobRef.current = null;
    }
  }

  async function runMhlVerify(mhlPath: string) {
    if (mhlBusy) return;
    const jobId = crypto.randomUUID();
    mhlJobRef.current = jobId;
    resetMhlOutput();
    setMhlVerifying(true);
    try {
      const summary = await invoke<MhlVerifySummary>("verify_mhl", {
        request: { jobId, mhlPath, rootPath: null }
      });
      setMhlVerify(summary);
    } catch (error) {
      setMhlError(String(error));
    } finally {
      setMhlVerifying(false);
      mhlJobRef.current = null;
    }
  }

  async function chooseMhlFile() {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "ASC MHL", extensions: ["mhl"] }],
        title: translateUiText("选择 ASC MHL 文件", language)
      });
      if (!selected) return;
      const path = Array.isArray(selected) ? selected[0] : selected;
      await runMhlVerify(path);
    } catch (error) {
      setMhlError(String(error));
    }
  }

  async function toggleMhlPause() {
    const jobId = mhlJobRef.current;
    if (!jobId) return;
    const next = !mhlPaused;
    setMhlPaused(next);
    try {
      await invoke("set_mhl_paused", { jobId, paused: next });
    } catch {
      setMhlPaused(!next);
    }
  }

  async function cancelMhl() {
    const jobId = mhlJobRef.current;
    if (!jobId) return;
    try {
      await invoke("cancel_mhl", { jobId });
    } catch {
      /* the job may already have finished */
    }
  }

  const selectedSnapshot =
    discovery?.snapshots.find((snapshot) => snapshot.manifestPath === selectedManifestPath) ??
    null;
  const totalBytes = progress?.totalBytes ?? 0;
  const progressPercent = progress
    ? progress.phase === "complete"
      ? 100
      : totalBytes > 0
        ? Math.min(100, (progress.hashedBytes / totalBytes) * 100)
        : progress.totalFiles > 0
          ? Math.min(100, (progress.processedFiles / progress.totalFiles) * 100)
          : 0
    : 0;
  const remainingBytes = Math.max(0, totalBytes - (progress?.hashedBytes ?? 0));
  const progressEtaMs =
    progress && progress.speedBytesPerSecond > 0 && remainingBytes > 0
      ? (remainingBytes / progress.speedBytesPerSecond) * 1000
      : null;
  const progressTitle = !progress
    ? translateMessage(language, "progressVerifyPreparing")
    : progress.phase === "preparing"
      ? translateMessage(language, "progressVerifyPreparing")
      : progress.phase === "complete"
        ? translateMessage(language, "progressVerifyComplete")
        : progress.phase === "cancelled"
          ? translateMessage(language, "progressVerifyCancelled")
          : translateMessage(language, "progressVerifyHashing");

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

  function startVerify() {
    if (!selectedSnapshot) {
      setFormError(translateUiText("请先选择一个快照。", language));
      return;
    }
    setFormError("");
    void onStart({
      manifestPath: selectedSnapshot.manifestPath,
      snapshotId: selectedSnapshot.snapshotId,
      backupPaths: null
    });
  }

  return (
    <div className="restore-stack verify-stack">
      <SnapshotSourcePanel
        historyItems={historyItems}
        sourcePath={sourcePath}
        onSourcePathChange={setSourcePath}
        discovery={discovery}
        discovering={discovering}
        discoverError={discoverError}
        selectedManifestPath={selectedManifestPath}
        onSelectSnapshot={(snapshot) => setSelectedManifestPath(snapshot.manifestPath)}
        onScan={(path) => void runDiscovery(path)}
        onChooseFolder={() => void chooseBackupFolder()}
        disabled={verifying}
        eyebrow="VERIFY SNAPSHOT"
        title="选择要验证的快照"
      />

      {discovery && discovery.snapshots.length >= 2 && (
        <SnapshotDiffPanel
          key={discovery.scannedPath}
          snapshots={discovery.snapshots}
          disabled={verifying}
        />
      )}
      {selectedSnapshot && (
        <section className="panel verify-panel">
          <PanelHeading
            eyebrow="VERIFY CONTENT"
            title={translateUiText("验证快照完整性", language)}
          />
          <div className="verify-scope">
            <div className="verify-scope-icon">
              <ShieldCheck size={22} />
            </div>
            <div>
              <strong dir="ltr">{selectedSnapshot.snapshotId}</strong>
              <p>
                {translateMessage(language, "verifyScopeLine", {
                  count: selectedSnapshot.fileCount,
                  size: formatBytes(selectedSnapshot.totalBytes, language)
                })}
              </p>
              <small>
                {translateUiText(
                  "将重新计算快照内每个文件的内容哈希，并与清单记录比对。",
                  language
                )}
              </small>
            </div>
          </div>
          <div className="inline-note">
            <ShieldCheck size={16} />
            <span>{translateUiText("只读校验，不会修改快照中的任何文件。", language)}</span>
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
              onClick={startVerify}
              disabled={verifying || mhlBusy}
            >
              {verifying ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <ShieldCheck size={17} />
              )}
              {translateUiText("开始验证", language)}
            </button>
            <button
              className="secondary-button"
              onClick={() => void startMhlExport()}
              disabled={verifying || mhlBusy}
            >
              {mhlExporting ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Layers3 size={16} />
              )}
              {translateUiText("导出 ASC MHL", language)}
            </button>
            <button
              className="secondary-button"
              onClick={() =>
                void runMhlVerify(snapshotDirectory(selectedSnapshot.manifestPath))
              }
              disabled={verifying || mhlBusy}
            >
              <ShieldCheck size={16} />
              {translateUiText("校验最新 MHL", language)}
            </button>
          </div>
        </section>
      )}

      <section className="panel mhl-panel">
        <PanelHeading eyebrow="ASC MHL" title={translateUiText("校验 MHL", language)} />
        <p className="diff-intro">
          {translateUiText(
            "校验 ASC MHL 交付包中的文件、目录与根哈希，清单不会被修改。",
            language
          )}
        </p>
        <div className="restore-launch-row">
          <button
            className="secondary-button"
            onClick={() => void chooseMhlFile()}
            disabled={verifying || mhlBusy}
          >
            <ShieldCheck size={16} />
            {translateUiText("选择 ASC MHL 文件", language)}
          </button>
        </div>
        {mhlError && (
          <div className="inline-note warning-note">
            <AlertTriangle size={16} />
            <span>{humanizeError(mhlError, language)}</span>
          </div>
        )}
      </section>

      {mhlBusy && (
        <RunProgress
          kind="verify"
          title={
            mhlPaused
              ? translateUiText("验证已暂停", language)
              : mhlProgress?.phase === "verifying" || mhlProgress?.phase === "hashing"
                ? translateUiText("正在计算 ASC MHL 指纹", language)
                : translateUiText("正在准备 ASC MHL", language)
          }
          detail={mhlProgress?.currentFile || translateUiText("正在准备 ASC MHL", language)}
          percent={
            mhlProgress
              ? mhlProgress.totalBytes > 0
                ? Math.min(100, (mhlProgress.hashedBytes / mhlProgress.totalBytes) * 100)
                : mhlProgress.totalFiles > 0
                  ? Math.min(100, (mhlProgress.processedFiles / mhlProgress.totalFiles) * 100)
                  : 0
              : 0
          }
          files={`${formatNumberForLocale(mhlProgress?.processedFiles ?? 0, language)} / ${formatNumberForLocale(
            mhlProgress?.totalFiles ?? 0,
            language
          )}`}
          bytes={`${formatBytes(mhlProgress?.hashedBytes ?? 0, language)} / ${formatBytes(
            mhlProgress?.totalBytes ?? 0,
            language
          )}`}
          speed={
            mhlProgress && mhlProgress.speedBytesPerSecond > 0
              ? formatSpeed(mhlProgress.speedBytesPerSecond, language)
              : undefined
          }
          paused={mhlPaused}
          onTogglePause={() => void toggleMhlPause()}
          onCancel={() => void cancelMhl()}
        />
      )}

      {mhlExport && !mhlBusy && (
        <MhlExportResultCard
          result={mhlExport}
          language={language}
          onOpenPath={(path) => void onOpenPath(path)}
          onVerify={(path) => void runMhlVerify(path)}
          onDismiss={() => setMhlExport(null)}
        />
      )}
      {mhlVerify && !mhlBusy && (
        <MhlVerifyResultCard
          result={mhlVerify}
          language={language}
          onOpenPath={(path) => void onOpenPath(path)}
          onVerifyAgain={() => void runMhlVerify(mhlVerify.mhlPath)}
          onDismiss={() => setMhlVerify(null)}
        />
      )}

      {verifying && progress && (
        <RunProgress
          kind="verify"
          title={paused ? translateUiText("验证已暂停", language) : progressTitle}
          detail={progress.currentFile || translateUiText("正在准备校验", language)}
          percent={progressPercent}
          files={`${formatNumberForLocale(progress.processedFiles, language)} / ${formatNumberForLocale(
            progress.totalFiles,
            language
          )}`}
          bytes={`${formatBytes(progress.hashedBytes, language)} / ${formatBytes(
            progress.totalBytes,
            language
          )}`}
          speed={
            progress.speedBytesPerSecond > 0
              ? formatSpeed(progress.speedBytesPerSecond, language)
              : undefined
          }
          eta={progressEtaMs !== null ? formatDuration(progressEtaMs, language) : undefined}
          paused={paused}
          onTogglePause={() => void onTogglePause()}
          onCancel={() => void onCancel()}
        />
      )}

      {result && !verifying && (
        <VerifyResultCard
          result={result}
          language={language}
          onOpenPath={(path) => void onOpenPath(path)}
          onVerifyAgain={startVerify}
          onDismiss={onDismissResult}
        />
      )}
    </div>
  );
}

function SnapshotDiffPanel({
  snapshots,
  disabled
}: {
  snapshots: RestoreSnapshotDescriptor[];
  disabled: boolean;
}) {
  const language = useUiLanguage();
  const [basePath, setBasePath] = useState(
    snapshots[1]?.manifestPath ?? snapshots[0]?.manifestPath ?? ""
  );
  const [comparePath, setComparePath] = useState(snapshots[0]?.manifestPath ?? "");
  const [diffing, setDiffing] = useState(false);
  const [result, setResult] = useState<SnapshotDiffSummary | null>(null);
  const [error, setError] = useState("");

  async function runCompare() {
    if (!basePath || !comparePath || basePath === comparePath) {
      setError(translateUiText("请选择两份不同的快照。", language));
      return;
    }
    setDiffing(true);
    setError("");
    try {
      const summary = await invoke<SnapshotDiffSummary>("compare_snapshots", {
        baseManifestPath: basePath,
        compareManifestPath: comparePath
      });
      setResult(summary);
    } catch (reason) {
      setResult(null);
      setError(String(reason));
    } finally {
      setDiffing(false);
    }
  }

  const sections = result
    ? ([
        ["added", result.added, translateUiText("新增", language)],
        ["modified", result.modified, translateUiText("修改", language)],
        ["removed", result.removed, translateUiText("删除候选", language)]
      ] as const)
    : [];

  return (
    <section className="panel diff-panel">
      <PanelHeading
        eyebrow="SNAPSHOT DIFF"
        title={translateUiText("对比两份快照", language)}
      />
      <p className="diff-intro">
        {translateUiText("选择新旧两份快照，查看新增、修改和删除的文件。", language)}
      </p>
      <div className="diff-pickers">
        <label className="restore-path-field">
          <span>{translateUiText("基准快照（旧）", language)}</span>
          <select
            value={basePath}
            onChange={(event) => {
              setBasePath(event.target.value);
              setResult(null);
            }}
            disabled={disabled || diffing}
          >
            {snapshots.map((snapshot) => (
              <option key={snapshot.manifestPath} value={snapshot.manifestPath}>
                {snapshot.snapshotId} · {formatDate(snapshot.createdAt, language)}
              </option>
            ))}
          </select>
        </label>
        <label className="restore-path-field">
          <span>{translateUiText("对比快照（新）", language)}</span>
          <select
            value={comparePath}
            onChange={(event) => {
              setComparePath(event.target.value);
              setResult(null);
            }}
            disabled={disabled || diffing}
          >
            {snapshots.map((snapshot) => (
              <option key={snapshot.manifestPath} value={snapshot.manifestPath}>
                {snapshot.snapshotId} · {formatDate(snapshot.createdAt, language)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="primary-button compact"
          onClick={() => void runCompare()}
          disabled={
            disabled || diffing || !basePath || !comparePath || basePath === comparePath
          }
        >
          {diffing ? <LoaderCircle size={16} className="spin" /> : <Layers3 size={16} />}
          {translateUiText("开始对比", language)}
        </button>
      </div>
      {error && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{humanizeError(error, language)}</span>
        </div>
      )}
      {result && (
        <>
          <div className="diff-stats">
            <div className="diff-stat added">
              <span>{translateUiText("新增", language)}</span>
              <strong>{formatNumberForLocale(result.addedCount, language)}</strong>
              <small>{formatBytes(result.addedBytes, language)}</small>
            </div>
            <div className="diff-stat modified">
              <span>{translateUiText("修改", language)}</span>
              <strong>{formatNumberForLocale(result.modifiedCount, language)}</strong>
              <small>{formatBytes(result.modifiedBytes, language)}</small>
            </div>
            <div className="diff-stat removed">
              <span>{translateUiText("删除候选", language)}</span>
              <strong>{formatNumberForLocale(result.removedCount, language)}</strong>
              <small>{formatBytes(result.removedBytes, language)}</small>
            </div>
            <div className="diff-stat unchanged">
              <span>{translateUiText("未变化", language)}</span>
              <strong>{formatNumberForLocale(result.unchangedCount, language)}</strong>
            </div>
          </div>
          <p className="diff-meta" dir="ltr">
            {result.baseSnapshotId} → {result.compareSnapshotId}
          </p>
          {sections.map(([kind, entries, label]) =>
            entries.length === 0 ? null : (
              <div className="diff-section" key={kind}>
                <h3>
                  <span className={`diff-kind ${kind}`}>{label}</span>
                  {formatCount(language, "files", entries.length)}
                </h3>
                {entries.slice(0, 50).map((entry) => (
                  <div className="diff-row" key={entry.backupPath}>
                    <span className="diff-path" dir="ltr" title={entry.backupPath}>
                      {shortPath(entry.backupPath, 88)}
                    </span>
                    <span className="diff-size">
                      {formatBytes(entry.size, language)}
                      {entry.previousSize !== null
                        ? ` ← ${formatBytes(entry.previousSize, language)}`
                        : ""}
                    </span>
                  </div>
                ))}
                {entries.length > 50 && (
                  <small>
                    {translateUiText("仅显示前 50 条，完整记录见快照清单。", language)}
                  </small>
                )}
              </div>
            )
          )}
          {result.truncated && (
            <small>{translateUiText("差异过多，每类最多显示 500 条。", language)}</small>
          )}
          {result.warnings.length > 0 && (
            <div className="inline-note warning-note">
              <AlertTriangle size={16} />
              <span>{result.warnings.join(" · ")}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function snapshotDirectory(manifestPath: string): string {
  const index = Math.max(manifestPath.lastIndexOf("\\"), manifestPath.lastIndexOf("/"));
  return index > 0 ? manifestPath.slice(0, index) : manifestPath;
}

const issueKindKeys: Record<string, string> = {
  missing: "文件缺失",
  sizeMismatch: "大小不一致",
  hashMismatch: "内容哈希不一致",
  unreadable: "无法读取",
  unsafePath: "路径不安全",
  unsupportedHash: "指纹算法未知",
  unknownPath: "清单中不存在",
  contentMismatch: "目录内容哈希不匹配",
  structureMismatch: "目录结构哈希不匹配"
};

function issueDetailText(language: UiLanguage, issue: VerifyIssue): string {
  switch (issue.kind) {
    case "missing":
      return translateMessage(language, "verifyIssueMissing");
    case "sizeMismatch": {
      const match = issue.detail.match(/清单\s*(\d+)\s*字节，实际\s*(\d+)\s*字节/);
      if (match) {
        return translateMessage(language, "verifyIssueSizeMismatch", {
          expected: formatNumberForLocale(Number(match[1]), language),
          actual: formatNumberForLocale(Number(match[2]), language)
        });
      }
      return issue.detail;
    }
    case "hashMismatch":
      return translateMessage(language, "verifyIssueHashMismatch");
    case "unreadable":
      return translateMessage(language, "verifyIssueUnreadable");
    case "unsafePath":
      return translateMessage(language, "verifyIssueUnsafePath");
    case "unsupportedHash":
      return translateMessage(language, "verifyIssueUnsupportedHash");
    case "unknownPath":
      return translateMessage(language, "verifyIssueUnknownPath");
    case "contentMismatch":
      return translateUiText("目录内容哈希不匹配", language);
    case "structureMismatch":
      return translateUiText("目录结构哈希不匹配", language);
    default:
      return issue.detail;
  }
}

function VerifyResultCard({
  result,
  language,
  onOpenPath,
  onVerifyAgain,
  onDismiss
}: {
  result: VerifySummary;
  language: UiLanguage;
  onOpenPath: (path: string) => void;
  onVerifyAgain: () => void;
  onDismiss: () => void;
}) {
  const cancelled = result.status === "cancelled";
  const completed = result.status === "completed";
  const title = cancelled
    ? translateUiText("验证已取消，已校验结果保留", language)
    : completed
      ? translateUiText("验证完成，快照完好", language)
      : translateUiText("验证完成，发现异常文件", language);
  return (
    <section className={`backup-result restore-result verify-result ${result.status}`}>
      <div className="result-banner">
        <div className="result-seal">
          {completed ? <ShieldCheck size={29} /> : <AlertTriangle size={29} />}
        </div>
        <div>
          <div className="eyebrow">VERIFY REPORT</div>
          <h2>{title}</h2>
          <p>
            {formatCount(language, "files", result.totalFiles)} ·{" "}
            {formatBytes(result.totalBytes, language)} · {formatDuration(result.elapsedMs, language)}
          </p>
        </div>
      </div>
      <div className="restore-result-stats">
        <div>
          <span>{translateUiText("已校验", language)}</span>
          <strong>{formatNumberForLocale(result.checkedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("完好", language)}</span>
          <strong>{formatNumberForLocale(result.verifiedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("异常", language)}</span>
          <strong>{formatNumberForLocale(result.failedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("校验数据", language)}</span>
          <strong>{formatBytes(result.checkedBytes, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("用时", language)}</span>
          <strong>{formatDuration(result.elapsedMs, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("算法", language)}</span>
          <strong dir="ltr">{result.hashAlgorithm}</strong>
        </div>
      </div>
      <IssueList
        issues={result.issues}
        truncated={result.issuesTruncated}
        language={language}
      />
      {result.warnings.length > 0 && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{result.warnings.join(" · ")}</span>
        </div>
      )}
      <div className="report-actions">
        <div>
          <FolderOpen size={17} />
          <span dir="ltr" title={snapshotDirectory(result.manifestPath)}>
            {shortPath(snapshotDirectory(result.manifestPath), 86)}
          </span>
        </div>
        <div>
          <button
            className="secondary-button"
            onClick={() => onOpenPath(snapshotDirectory(result.manifestPath))}
          >
            <FolderOpen size={16} /> {translateUiText("打开快照目录", language)}
          </button>
          <button className="secondary-button" onClick={() => onOpenPath(result.manifestPath)}>
            <Layers3 size={16} /> {translateUiText("快照清单", language)}
          </button>
          <button className="secondary-button" onClick={onDismiss}>
            {translateUiText("完成", language)}
          </button>
          <button className="primary-button compact" onClick={onVerifyAgain}>
            <RefreshCw size={16} /> {translateUiText("再次验证", language)}
          </button>
        </div>
      </div>
    </section>
  );
}

function IssueList({
  issues,
  truncated,
  language
}: {
  issues: VerifyIssue[];
  truncated: boolean;
  language: UiLanguage;
}) {
  if (issues.length === 0) return null;
  return (
    <div className="restore-issues">
      <h3>{translateUiText("异常明细", language)}</h3>
      {issues.map((issue, index) => (
        <div className="restore-issue-row" key={`${issue.backupPath}-${index}`}>
          <span className="restore-issue-status failed">
            {translateUiText(issueKindKeys[issue.kind] ?? "异常", language)}
          </span>
          <span className="restore-issue-path" dir="ltr" title={issue.backupPath}>
            {shortPath(issue.backupPath, 86)}
          </span>
          <span className="restore-issue-error" dir="auto" title={issue.detail}>
            {issueDetailText(language, issue)}
          </span>
        </div>
      ))}
      {truncated && (
        <small>
          {translateMessage(language, "restoreIssuesMore", {
            count: issues.length
          })}
        </small>
      )}
    </div>
  );
}

function MhlExportResultCard({
  result,
  language,
  onOpenPath,
  onVerify,
  onDismiss
}: {
  result: MhlExportResult;
  language: UiLanguage;
  onOpenPath: (path: string) => void;
  onVerify: (path: string) => void;
  onDismiss: () => void;
}) {
  return (
    <section className="panel mhl-panel">
      <PanelHeading eyebrow="ASC MHL" title={translateUiText("ASC MHL 已导出", language)} />
      <div className="restore-result-stats">
        <div>
          <span>{translateUiText("序列号", language)}</span>
          <strong>#{formatNumberForLocale(result.sequence, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("文件", language)}</span>
          <strong>{formatNumberForLocale(result.fileCount, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("已验证动作", language)}</span>
          <strong>{formatNumberForLocale(result.verifiedActions, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("失败动作", language)}</span>
          <strong>{formatNumberForLocale(result.failedActions, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("算法", language)}</span>
          <strong dir="ltr">{result.algorithms.join(" · ")}</strong>
        </div>
        <div>
          <span>{translateUiText("用时", language)}</span>
          <strong>{formatDuration(result.elapsedMs, language)}</strong>
        </div>
      </div>
      {result.warnings.length > 0 && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{result.warnings.join(" · ")}</span>
        </div>
      )}
      <div className="report-actions">
        <div>
          <Layers3 size={17} />
          <span dir="ltr" title={result.mhlPath}>
            {shortPath(result.mhlPath, 86)}
          </span>
        </div>
        <div>
          <button className="secondary-button" onClick={() => onOpenPath(result.mhlPath)}>
            <Layers3 size={16} /> {translateUiText("MHL 文件", language)}
          </button>
          <button
            className="secondary-button"
            onClick={() => onOpenPath(snapshotDirectory(result.mhlPath))}
          >
            <FolderOpen size={16} /> {translateUiText("打开 MHL 目录", language)}
          </button>
          <button className="secondary-button" onClick={onDismiss}>
            {translateUiText("完成", language)}
          </button>
          <button className="primary-button compact" onClick={() => onVerify(result.mhlPath)}>
            <ShieldCheck size={16} /> {translateUiText("校验 MHL", language)}
          </button>
        </div>
      </div>
    </section>
  );
}

function MhlVerifyResultCard({
  result,
  language,
  onOpenPath,
  onVerifyAgain,
  onDismiss
}: {
  result: MhlVerifySummary;
  language: UiLanguage;
  onOpenPath: (path: string) => void;
  onVerifyAgain: () => void;
  onDismiss: () => void;
}) {
  const cancelled = result.status === "cancelled";
  const completed = result.status === "completed";
  const title = cancelled
    ? translateUiText("ASC MHL 校验已取消", language)
    : completed
      ? translateUiText("ASC MHL 校验完成，交付内容完好", language)
      : translateUiText("ASC MHL 校验完成，发现异常", language);
  return (
    <section className={`backup-result restore-result verify-result ${result.status}`}>
      <div className="result-banner">
        <div className="result-seal">
          {completed ? <ShieldCheck size={29} /> : <AlertTriangle size={29} />}
        </div>
        <div>
          <div className="eyebrow">ASC MHL</div>
          <h2>{title}</h2>
          <p>
            {formatCount(language, "files", result.totalFiles)} ·{" "}
            {formatBytes(result.totalBytes, language)} · {formatDuration(result.elapsedMs, language)}
          </p>
        </div>
      </div>
      <div className="restore-result-stats">
        <div>
          <span>{translateUiText("已校验", language)}</span>
          <strong>{formatNumberForLocale(result.checkedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("完好", language)}</span>
          <strong>{formatNumberForLocale(result.verifiedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("异常", language)}</span>
          <strong>{formatNumberForLocale(result.failedFiles, language)}</strong>
        </div>
        <div>
          <span>{translateUiText("目录哈希", language)}</span>
          <strong>
            {formatNumberForLocale(result.directoryHashesChecked, language)}
            {result.directoryHashesFailed > 0
              ? ` / ${formatNumberForLocale(result.directoryHashesFailed, language)}`
              : ""}
          </strong>
        </div>
        <div>
          <span>{translateUiText("算法", language)}</span>
          <strong dir="ltr">{result.algorithms.join(" · ")}</strong>
        </div>
        <div>
          <span>{translateUiText("用时", language)}</span>
          <strong>{formatDuration(result.elapsedMs, language)}</strong>
        </div>
      </div>
      <IssueList
        issues={result.issues}
        truncated={result.issuesTruncated}
        language={language}
      />
      {result.warnings.length > 0 && (
        <div className="inline-note warning-note">
          <AlertTriangle size={16} />
          <span>{result.warnings.join(" · ")}</span>
        </div>
      )}
      <div className="report-actions">
        <div>
          <Layers3 size={17} />
          <span dir="ltr" title={result.rootPath}>
            {shortPath(result.rootPath, 86)}
          </span>
        </div>
        <div>
          <button className="secondary-button" onClick={() => onOpenPath(result.mhlPath)}>
            <Layers3 size={16} /> {translateUiText("MHL 文件", language)}
          </button>
          <button className="secondary-button" onClick={() => onOpenPath(result.rootPath)}>
            <FolderOpen size={16} /> {translateUiText("打开快照目录", language)}
          </button>
          <button className="secondary-button" onClick={onDismiss}>
            {translateUiText("完成", language)}
          </button>
          <button className="primary-button compact" onClick={onVerifyAgain}>
            <RefreshCw size={16} /> {translateUiText("再次验证", language)}
          </button>
        </div>
      </div>
    </section>
  );
}
