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

export function Overview({
  historyItems,
  onStart,
  onHistory,
  onNetwork
}: {
  historyItems: BackupSummary[];
  onStart: () => void;
  onHistory: () => void;
  onNetwork: () => void;
}) {
  const language = useUiLanguage();
  const totalFiles = historyItems.reduce((sum, item) => sum + item.selectedFiles, 0);
  const verifiedFiles = historyItems.reduce(
    (sum, item) =>
      sum + item.destinations.reduce((sumTarget, dest) => sumTarget + dest.verifiedFiles, 0),
    0
  );
  const totalBytes = historyItems.reduce(
    (sum, item) =>
      sum + item.destinations.reduce((sumTarget, dest) => sumTarget + dest.copiedBytes, 0),
    0
  );
  const duplicates = historyItems.reduce((sum, item) => sum + item.duplicateFiles, 0);

  return (
    <div className="overview-stack">
      <section className="hero-card">
        <div className="hero-orbit orbit-one" />
        <div className="hero-orbit orbit-two" />
        <div className="hero-content">
          <div className="hero-kicker">
            <ShieldCheck size={15} />
            CONTENT-ADDRESSED BACKUP
          </div>
          <h2>
            让每一份文件，
            <br />
            都有<span>可靠的副本。</span>
          </h2>
          <p>
            扫描重复内容，按硬件吞吐自动调节并发，并按任务选择的内容指纹算法执行校验。
          </p>
          <div className="hero-actions">
            <button className="primary-button light" onClick={onStart}>
              开始第一次备份 <ArrowRight size={17} />
            </button>
            <button className="ghost-button" onClick={onNetwork}>
              <Network size={17} /> 添加网络目标
            </button>
          </div>
        </div>
        <div className="hero-integrity">
          <div className="integrity-core">
            <ShieldCheck size={35} />
          </div>
          <strong>完整性优先</strong>
          <span>复制 → 回读 → 比对</span>
          <div className="integrity-track">
            <i />
          </div>
        </div>
      </section>

      <section className="stats-grid">
        <StatCard
          icon={<Database size={19} />}
          label="已保护文件"
          value={formatNumberForLocale(totalFiles, language)}
          note={formatCount(language, "runs", historyItems.length)}
          tone="mint"
        />
        <StatCard
          icon={<FileCheck2 size={19} />}
          label="通过校验"
          value={formatNumberForLocale(verifiedFiles, language)}
          note="按所选算法校验"
          tone="blue"
        />
        <StatCard
          icon={<HardDrive size={19} />}
          label="累计写入"
          value={formatBytes(totalBytes, language)}
          note="含所有备份目标"
          tone="violet"
        />
        <StatCard
          icon={<Copy size={19} />}
          label="识别重复"
          value={formatNumberForLocale(duplicates, language)}
          note="可在扫描后跳过"
          tone="amber"
        />
      </section>

      <div className="overview-columns">
        <section className="panel workflow-panel">
          <PanelHeading
            eyebrow="PIPELINE"
            title="四步完成可靠备份"
            action={
              <button className="text-button" onClick={onStart}>
                进入工作台 <ChevronRight size={15} />
              </button>
            }
          />
          <div className="pipeline">
            <PipelineStep
              number="01"
              icon={<FolderTree size={21} />}
              title="选择路径"
              copy="一个或多个源目录"
            />
            <PipelineStep
              number="02"
              icon={<ScanSearch size={21} />}
              title="扫描查重"
              copy="大小预筛 + 内容指纹"
            />
            <PipelineStep
              number="03"
              icon={<Zap size={21} />}
              title="并行复制"
              copy="自动匹配硬件策略"
            />
            <PipelineStep
              number="04"
              icon={<FileText size={21} />}
              title="校验报告"
              copy="HTML / PDF / Excel / JSON / CSV"
            />
          </div>
        </section>

        <section className="panel quick-panel">
          <PanelHeading eyebrow="OPTIMIZATION" title="为真实硬件调优" />
          <div className="hardware-list">
            <HardwareRow
              icon={<Cpu size={18} />}
              title="本地 SSD / NVMe"
              detail="3 路并发 · 8 MB 缓冲"
            />
            <HardwareRow
              icon={<HardDrive size={18} />}
              title="外接移动盘"
              detail="2 路并发 · 4 MB 缓冲"
            />
            <HardwareRow
              icon={<Network size={18} />}
              title="SMB / 局域网"
              detail="2 路并发 · 1 MB 缓冲"
            />
          </div>
          <div className="tip-box">
            <Sparkles size={17} />
            <span>大文件分块流式写入，每 256 MB 落盘断点；异常自动重试 3 次。</span>
          </div>
        </section>
      </div>

      <section className="panel recent-panel">
        <PanelHeading
          eyebrow="RECENT"
          title="最近任务"
          action={
            historyItems.length > 0 ? (
              <button className="text-button" onClick={onHistory}>
                查看全部 <ChevronRight size={15} />
              </button>
            ) : undefined
          }
        />
        {historyItems.length === 0 ? (
          <div className="empty-inline">
            <div className="empty-glyph">
              <Clock3 size={25} />
            </div>
            <div>
              <strong>还没有备份记录</strong>
              <p>第一次任务完成后，速度、校验结果和报告会出现在这里。</p>
            </div>
          </div>
        ) : (
          <div className="recent-list">
            {historyItems.slice(0, 3).map((item) => (
              <div className="recent-row" key={item.reportId}>
                <div className="result-icon success">
                  <Check size={18} />
                </div>
                <div className="recent-main">
                  <strong>{formatCount(language, "destinationBackups", item.destinationCount)}</strong>
                  <span>
                    {formatCount(language, "files", item.selectedFiles)} · {formatBytes(item.selectedBytes, language)} ·{" "}
                    {formatDate(item.finishedAt, language)}
                  </span>
                </div>
                <span className="result-label">
                  {item.status === "completed" ? "已校验" : "需检查"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
