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

export function RunProgress({
  kind,
  title,
  detail,
  percent,
  files,
  bytes,
  verifyBytes,
  speed,
  eta,
  target,
  paused,
  onTogglePause,
  onCancel
}: {
  kind: "scan" | "backup" | "restore" | "verify";
  title: string;
  detail: string;
  percent: number;
  files: string;
  bytes: string;
  verifyBytes?: string;
  speed?: string;
  eta?: string;
  target?: string;
  paused?: boolean;
  onTogglePause?: () => void;
  onCancel?: () => void;
}) {
  const language = useUiLanguage();
  return (
    <section className={`run-progress ${kind}`}>
      <div className="run-progress-top">
        <div className="run-orbit">
          {paused ? (
            <Pause size={25} />
          ) : (
            <LoaderCircle size={25} className="spin" />
          )}
        </div>
        <div className="run-copy">
          <div className="eyebrow">
            {kind === "scan"
              ? "ANALYZING"
              : kind === "backup"
                ? "TRANSFERRING"
                : kind === "restore"
                  ? "RESTORING"
                  : "VERIFYING"}
          </div>
          <h2>{title}</h2>
          <p dir="ltr" title={detail}>{shortPath(detail, 100)}</p>
        </div>
        <div className="run-percent" dir="ltr">
          {formatNumberForLocale(Math.round(percent), language)}%
        </div>
      </div>
      <div className="progress-track">
        <span style={{ width: `${Math.max(2, Math.min(100, percent))}%` }} />
      </div>
      <div className="run-meta">
        <div className="run-metric">
          <span>{translateUiText("文件", language)}</span>
          <strong dir="ltr">{files}</strong>
        </div>
        <div className="run-metric">
          <span>{translateUiText("数据", language)}</span>
          <strong dir="ltr">{bytes}</strong>
        </div>
        {verifyBytes && (
          <div className="run-metric">
            <span>{translateUiText("校验", language)}</span>
            <strong dir="ltr">{verifyBytes}</strong>
          </div>
        )}
        {speed && (
          <div className="run-metric">
            <span>{translateUiText("速度", language)}</span>
            <strong dir="ltr">{speed}</strong>
          </div>
        )}
        {eta && (
          <div className="run-metric run-eta">
            <span>{translateUiText("预计剩余", language)}</span>
            <strong dir="ltr">{eta}</strong>
          </div>
        )}
        {target && (
          <div className="run-metric run-target">
            <span>{translateUiText("目标", language)}</span>
            <strong dir="ltr">{basename(target)}</strong>
          </div>
        )}
        <div className="run-actions">
          {onTogglePause && (
            <button className="pause-button" onClick={onTogglePause}>
              {paused ? <Play size={15} /> : <Pause size={15} />}
              {paused
                ? translateUiText("继续", language)
                : translateUiText("暂停", language)}
            </button>
          )}
          {onCancel && (
            <button className="cancel-button" onClick={onCancel}>
              <CircleStop size={15} /> {translateUiText("取消", language)}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function StatCard({
  icon,
  label,
  value,
  note,
  tone
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <div className={`stat-card ${tone}`}>
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

export function PanelHeading({
  eyebrow,
  title,
  action
}: {
  eyebrow: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function PipelineStep({
  number,
  icon,
  title,
  copy
}: {
  number: string;
  icon: ReactNode;
  title: string;
  copy: string;
}) {
  return (
    <div className="pipeline-step">
      <span className="pipeline-number">{number}</span>
      <div className="pipeline-icon">{icon}</div>
      <strong>{title}</strong>
      <small>{copy}</small>
      <ChevronRight size={16} className="pipeline-arrow" />
    </div>
  );
}

export function HardwareRow({
  icon,
  title,
  detail
}: {
  icon: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <div className="hardware-row">
      <div>{icon}</div>
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <Check size={15} />
    </div>
  );
}

export function Toggle({
  label,
  ariaLabel,
  checked,
  onChange
}: {
  label: string;
  ariaLabel?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle-row">
      {label && <span>{label}</span>}
      <button
        type="button"
        className={`toggle ${checked ? "on" : ""}`}
        role="switch"
        aria-label={ariaLabel ?? label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <i />
      </button>
    </label>
  );
}

export function ChoiceCard({
  selected,
  icon,
  title,
  copy,
  onClick
}: {
  selected: boolean;
  icon: ReactNode;
  title: string;
  copy: string;
  onClick: () => void;
}) {
  return (
    <button className={`choice-card ${selected ? "selected" : ""}`} onClick={onClick}>
      <div className="choice-icon">{icon}</div>
      <div>
        <strong>{title}</strong>
        <p>{copy}</p>
      </div>
      <span className="choice-check">{selected && <Check size={13} />}</span>
    </button>
  );
}

export function SettingRow({
  title,
  copy,
  control,
  icon,
  className = ""
}: {
  title: ReactNode;
  copy: string;
  control: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`setting-row ${className}`.trim()}>
      {icon && <span className="setting-row-icon">{icon}</span>}
      <div className="setting-row-copy">
        <strong>{title}</strong>
        <p>{copy}</p>
      </div>
      {control}
    </div>
  );
}

export function InfoTile({
  icon,
  title,
  copy
}: {
  icon: ReactNode;
  title: string;
  copy: string;
}) {
  return (
    <div className="info-tile">
      <div>{icon}</div>
      <strong>{title}</strong>
      <p>{copy}</p>
    </div>
  );
}
