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

export function HistoryView({
  items,
  english,
  onOpenReport,
  onStart,
  onClear
}: {
  items: BackupSummary[];
  english: boolean;
  onOpenReport: (path: string) => void;
  onStart: () => void;
  onClear: () => void;
}) {
  const language = useUiLanguage();
  return (
    <div className="history-stack">
      <div className="history-toolbar">
        <span>{formatCount(language, "records", items.length)}</span>
        {items.length > 0 && (
          <button className="secondary-button" onClick={onClear}>
            <Trash2 size={15} /> 清空本地记录
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <section className="panel large-empty">
          <div className="empty-icon-large">
            <History size={32} />
          </div>
          <h2>还没有任务记录</h2>
          <p>完成备份后，报告路径、目标速度与校验结果会保存在这里。</p>
          <button className="primary-button" onClick={onStart}>
            创建备份 <ArrowRight size={16} />
          </button>
        </section>
      ) : (
        items.map((item) => {
          const copiedBytes = item.destinations.reduce(
            (sum, destination) => sum + destination.copiedBytes,
            0
          );
          const verifiedFiles = item.destinations.reduce(
            (sum, destination) => sum + destination.verifiedFiles,
            0
          );
          const unresolvedFiles = item.destinations.reduce(
            (sum, destination) => sum + destination.failedFiles + destination.conflictFiles,
            0
          );
          const reusedFiles = item.destinations.reduce(
            (sum, destination) => sum + destination.reusedFiles,
            0
          );
          const deletedCandidates = item.destinations.reduce(
            (sum, destination) => sum + destination.deletedCandidates,
            0
          );
          const effectiveSpeed =
            item.elapsedMs > 0 ? (copiedBytes * 1000) / item.elapsedMs : 0;
          return (
            <section className="panel history-card" key={item.reportId}>
              <div className="history-card-head">
                <div className="history-main">
                  <div className={`result-icon ${item.status === "completed" ? "success" : "warn"}`}>
                    {item.status === "completed" ? <Check size={20} /> : <AlertTriangle size={20} />}
                  </div>
                  <div>
                    <h3>
                      {formatCount(language, "sourceFolders", item.sourceCount)} →{" "}
                      {formatCount(language, "targets", item.destinationCount)}
                    </h3>
                    <p>
                      {formatDate(item.finishedAt, language)} · {formatCount(language, "sourceFiles", item.selectedFiles)} ·{" "}
                      {formatBytes(item.selectedBytes, language)} 源数据
                    </p>
                  </div>
                </div>
                <div className="history-head-metrics">
                  <span className="history-duration">
                    <Clock3 size={15} /> 总耗时 {formatDuration(item.elapsedMs, language)}
                  </span>
                  <span className="history-hash" dir="ltr">
                    {item.hashAlgorithm ? item.hashAlgorithm.toUpperCase() : "SHA-256"}
                  </span>
                  <span className={`history-status ${item.status}`}>
                    {item.status === "completed" ? "全部完成" : "需要检查"}
                  </span>
                </div>
              </div>
              <div className="history-stat-grid">
                <div>
                  <span>源文件</span>
                  <strong>{formatNumberForLocale(item.selectedFiles, language)}</strong>
                </div>
                <div>
                  <span>实际写入</span>
                  <strong>{formatBytes(copiedBytes, language)}</strong>
                </div>
                <div>
                  <span>已验证</span>
                  <strong>{verifiedFiles}</strong>
                </div>
                <div>
                  <span>平均有效吞吐</span>
                  <strong>{formatSpeed(effectiveSpeed, language)}</strong>
                </div>
                <div>
                  <span>{english ? "Duplicates skipped" : "重复跳过"}</span>
                  <strong>{formatNumberForLocale(item.duplicateFiles, language)}</strong>
                </div>
                <div>
                  <span>{english ? "Snapshot reuse" : "快照复用"}</span>
                  <strong>{reusedFiles}</strong>
                </div>
                <div>
                  <span>{english ? "Deleted candidates" : "删除候选"}</span>
                  <strong>{deletedCandidates}</strong>
                </div>
                <div>
                  <span>冲突 / 失败</span>
                  <strong className={unresolvedFiles > 0 ? "history-warning-value" : ""}>
                    {unresolvedFiles}
                  </strong>
                </div>
              </div>
              <div className="history-footer">
                <div className="destination-chips">
                  {item.destinations.map((destination) => (
                    <span key={destination.root} title={destination.root} dir="ltr">
                      <HardDrive size={13} /> {basename(destination.root)} ·{" "}
                      {formatCount(language, "reusedFiles", destination.reusedFiles)} ·{" "}
                      {formatSpeed(destination.averageSpeedBytesPerSecond, language)} ·{" "}
                      {formatDuration(destination.elapsedMs, language)}
                    </span>
                  ))}
                </div>
                <div className="history-actions">
                  {item.artifacts[0] && (
                    <>
                      <button
                        className="secondary-button"
                        onClick={() => onOpenReport(item.artifacts[0].htmlPath)}
                      >
                        <FileText size={15} /> HTML
                      </button>
                      <button
                        className="secondary-button"
                        onClick={() => onOpenReport(item.artifacts[0].pdfPath)}
                      >
                        PDF
                      </button>
                      <button
                        className="secondary-button"
                        onClick={() => onOpenReport(item.artifacts[0].xlsxPath)}
                      >
                        Excel
                      </button>
                      <button
                        className="text-button"
                        onClick={() => onOpenReport(item.artifacts[0].jsonPath)}
                      >
                        JSON <ChevronRight size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
