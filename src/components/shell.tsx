import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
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
import { GithubMark } from "./brand-icons";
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
  AUTHOR_GITEE,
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

const navItems: Array<{ id: Page; label: string; icon: typeof Home; hint: string }> = [
  { id: "overview", label: "总览", icon: Home, hint: "状态与快捷入口" },
  { id: "backup", label: "新建备份", icon: UploadCloud, hint: "扫描、复制、校验" },
  { id: "restore", label: "恢复备份", icon: ArchiveRestore, hint: "从快照还原文件" },
  { id: "verify", label: "验证备份", icon: ShieldCheck, hint: "复检快照完整性" },
  { id: "history", label: "任务历史", icon: History, hint: "报告与执行记录" },
  { id: "tasks", label: "备份任务", icon: CalendarClock, hint: "模板、计划与自动执行" },
  { id: "remote", label: "远程传输", icon: UploadCloud, hint: "SFTP、FTPS 与 FTP" },
  { id: "settings", label: "偏好设置", icon: Settings, hint: "扫描与校验策略" }
];

export function InterfaceControls({
  preferences,
  onChange
}: {
  preferences: UiPreferences;
  onChange: (preferences: UiPreferences) => void;
}) {
  const english = preferences.language !== "zh-CN";
  const terminal = preferences.theme === "terminal";
  const standardLabel = english
    ? translateUiText("Standard", preferences.language)
    : "标准界面";
  const terminalLabel = english
    ? translateUiText("Terminal", preferences.language)
    : "终端界面";
  return (
    <div className="interface-controls" data-no-i18n>
      <div className="language-switch" role="group" aria-label="Interface language">
        <Languages size={15} />
        <select
          value={preferences.language}
          aria-label="Interface language"
          onChange={(event) =>
            onChange({
              ...preferences,
              language: event.target.value as UiPreferences["language"]
            })
          }
        >
          {uiLanguageOptions.map((option) => (
            <option value={option.value} key={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <button
        className={`theme-switch ${terminal ? "active" : ""}`}
        onClick={() =>
          onChange({
            ...preferences,
            theme: terminal ? "lattice" : "terminal"
          })
        }
        title={terminal ? (english ? "Use standard UI" : "切换标准界面") : english ? "Use terminal UI" : "切换终端界面"}
      >
        <Terminal size={15} />
        <span>
          {terminal ? standardLabel : terminalLabel}
        </span>
      </button>
    </div>
  );
}

function GiteeMark({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="5.2" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M15.6 9.4a4.15 4.15 0 1 0 .25 5h-4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Sidebar({
  page,
  onNavigate,
  latestRun,
  onNetwork,
  onAuthor,
  onGitee
}: {
  page: Page;
  onNavigate: (page: Page) => void;
  latestRun: BackupSummary | null;
  onNetwork: () => void;
  onAuthor: () => void;
  onGitee: () => void;
}) {
  const language = useUiLanguage();
  const [appVersion, setAppVersion] = useState("");
  useEffect(() => {
    void getVersion()
      .then(setAppVersion)
      .catch(() => undefined);
  }, []);
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <span />
          <span />
          <span />
        </div>
        <div>
          <strong>LATTICE</strong>
          <small>DEVELOPMENT PREVIEW</small>
        </div>
      </div>

      <button
        className="brand-author"
        onClick={onAuthor}
        data-no-i18n
        title={AUTHOR_HOMEPAGE}
        aria-label={`Open ${AUTHOR_NAME} GitHub profile`}
      >
        <GithubMark size={14} />
        <span>
          <strong>{AUTHOR_NAME}</strong>
          <small>github.com/mengmax99</small>
        </span>
        <ArrowRight size={12} />
      </button>

      <button
        className="brand-author brand-mirror"
        onClick={onGitee}
        title={AUTHOR_GITEE}
        aria-label="Open Lattice Backup on Gitee"
      >
        <GiteeMark size={14} />
        <span>
          <strong>Gitee 国内镜像</strong>
          <small>gitee.com/max-zzz99/lattice-backup</small>
        </span>
        <ArrowRight size={12} />
      </button>

      <nav className="nav-list">
        <div className="nav-caption">工作区</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
              {page === item.id && <ChevronRight size={15} className="nav-chevron" />}
            </button>
          );
        })}
      </nav>

      <button className="network-card" onClick={onNetwork}>
        <div className="network-icon">
          <Wifi size={20} />
        </div>
        <div>
          <strong>连接局域网位置</strong>
          <small>SMB / UNC / 已映射网络卷</small>
        </div>
        <ArrowRight size={16} />
      </button>

      <div className="sidebar-footer">
        <div className="health-line">
          <span className="live-dot" />
          <div>
            <strong>保护引擎正常</strong>
            <small>断点续传与哈希引擎可用</small>
          </div>
        </div>
        {latestRun ? (
          <div className="last-run">
            最近完成 · {formatDate(latestRun.finishedAt, language)}
          </div>
        ) : (
          <div className="last-run">尚未创建备份任务</div>
        )}
        <div className="version">
          Lattice {appVersion} · <span>开发预览</span>
        </div>
      </div>
    </aside>
  );
}
