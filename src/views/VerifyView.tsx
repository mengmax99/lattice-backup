import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  FolderOpen,
  Layers3,
  LoaderCircle,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { useState } from "react";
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
  formatDuration,
  formatNumberForLocale,
  formatSpeed,
  shortPath
} from "../lib/format";
import type {
  BackupSummary,
  RestoreDiscovery,
  RestoreSnapshotDescriptor,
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
              disabled={verifying}
            >
              {verifying ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <ShieldCheck size={17} />
              )}
              {translateUiText("开始验证", language)}
            </button>
          </div>
        </section>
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
  unknownPath: "清单中不存在"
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
      {result.issues.length > 0 && (
        <div className="restore-issues">
          <h3>{translateUiText("异常明细", language)}</h3>
          {result.issues.map((issue, index) => (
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
