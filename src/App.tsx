/**
 * Application shell and feature views. File-system and transfer invariants live
 * in the Rust backend; this module owns UI state, localization, and Tauri calls.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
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
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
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
} from "./i18n";
import {
  basename,
  formatBytes,
  formatDate,
  formatDuration,
  formatNumberForLocale,
  formatSpeed,
  shortPath
} from "./lib/format";
import { localizeUpdateNotes, useUpdater, type UpdateUiState } from "./lib/updater";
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
  ScanProgress,
  ScanSummary,
  TaskSchedule
} from "./types";

const defaultSettings: JobSettings = {
  includeHidden: false,
  skipEmpty: true,
  duplicatePolicy: "skip",
  hashAlgorithm: "sha256",
  verifyAfterCopy: true,
  preserveTimestamps: true,
  mediaFrameCount: 1,
  reportLanguage: "zh-CN",
  folderName: "",
  retentionEnabled: false,
  retentionKeepSnapshots: 5
};

interface SavedWorkspace {
  sources: string[];
  targets: string[];
}

const navItems: Array<{ id: Page; label: string; icon: typeof Home; hint: string }> = [
  { id: "overview", label: "总览", icon: Home, hint: "状态与快捷入口" },
  { id: "backup", label: "新建备份", icon: UploadCloud, hint: "扫描、复制、校验" },
  { id: "history", label: "任务历史", icon: History, hint: "报告与执行记录" },
  { id: "tasks", label: "备份任务", icon: CalendarClock, hint: "模板、计划与自动执行" },
  { id: "remote", label: "远程传输", icon: UploadCloud, hint: "SFTP、FTPS 与 FTP" },
  { id: "settings", label: "偏好设置", icon: Settings, hint: "扫描与校验策略" }
];

const hashAlgorithmLabels: Record<HashAlgorithm, string> = {
  md5: "MD5",
  sha1: "SHA-1",
  sha256: "SHA-256"
};

const reportLanguageLabels: Record<JobSettings["reportLanguage"], string> = {
  "zh-CN": "中文",
  "en-US": "English",
  "fr-FR": "Français",
  "ru-RU": "Русский",
  "ko-KR": "한국어",
  "ar-SA": "العربية"
};

const AUTHOR_NAME = "Max-Zzz";
const AUTHOR_HOMEPAGE = "https://github.com/mengmax99";

interface BackupTimeEstimate {
  copyMs: number;
  verifyMs: number;
  lowerTotalMs: number;
  upperTotalMs: number;
  targetCount: number;
  usedHistory: boolean;
}

const defaultTaskSchedule: TaskSchedule = {
  enabled: false,
  frequency: "manual",
  time: "02:00",
  weekday: 1,
  nextRunAt: null,
  lastRunAt: null,
  lastStatus: null,
  lastError: null
};

function defaultFolderName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `Lattice Backup ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function nextTaskRunAt(schedule: TaskSchedule, afterMs = Date.now()): string | null {
  if (!schedule.enabled || schedule.frequency === "manual") return null;
  const [hours, minutes] = schedule.time
    .split(":")
    .map((value) => Number.parseInt(value, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  const candidate = new Date(afterMs);
  candidate.setSeconds(0, 0);
  candidate.setHours(hours, minutes, 0, 0);
  if (schedule.frequency === "daily") {
    if (candidate.getTime() <= afterMs) candidate.setDate(candidate.getDate() + 1);
    return candidate.toISOString();
  }
  const desiredDay = schedule.weekday === 7 ? 0 : schedule.weekday;
  let delta = (desiredDay - candidate.getDay() + 7) % 7;
  if (delta === 0 && candidate.getTime() <= afterMs) delta = 7;
  candidate.setDate(candidate.getDate() + delta);
  return candidate.toISOString();
}

function normalizeTaskTemplate(template: BackupTaskTemplate): BackupTaskTemplate {
  const schedule = {
    ...defaultTaskSchedule,
    ...template.schedule
  };
  return {
    ...template,
    settings: {
      ...defaultSettings,
      ...template.settings
    },
    schedule:
      schedule.enabled && schedule.frequency !== "manual"
        ? {
            ...schedule,
            nextRunAt:
              schedule.nextRunAt ??
              nextTaskRunAt(schedule, Date.parse(template.updatedAt) || Date.now())
          }
        : schedule
  };
}

function normalizeBackupSummary(item: BackupSummary): BackupSummary {
  return {
    ...item,
    destinations: (item.destinations ?? []).map((destination) => ({
      ...destination,
      snapshotId: destination.snapshotId ?? "legacy",
      snapshotManifestPath: destination.snapshotManifestPath ?? "",
      previousSnapshotId: destination.previousSnapshotId ?? null,
      addedFiles: destination.addedFiles ?? destination.copiedFiles ?? 0,
      modifiedFiles: destination.modifiedFiles ?? 0,
      reusedFiles: destination.reusedFiles ?? 0,
      hardlinkFiles: destination.hardlinkFiles ?? 0,
      copyFallbackFiles: destination.copyFallbackFiles ?? 0,
      deletedCandidates: destination.deletedCandidates ?? 0,
      retentionDeletedSnapshots: destination.retentionDeletedSnapshots ?? [],
      warnings: destination.warnings ?? []
    }))
  };
}

function estimateBackupTime(
  bytes: number,
  profiles: DestinationProfile[],
  verifyAfterCopy: boolean,
  hashAlgorithm: HashAlgorithm,
  historyItems: BackupSummary[]
): BackupTimeEstimate | null {
  if (bytes <= 0 || profiles.length === 0) return null;

  const mb = 1024 * 1024;
  const defaultSpeeds: Record<DestinationProfile["transport"], number> = {
    local: 360 * mb,
    removable: 120 * mb,
    network: 60 * mb
  };
  const hashRates: Record<HashAlgorithm, number> = {
    md5: 960 * mb,
    sha1: 720 * mb,
    sha256: 520 * mb
  };
  const measuredSpeeds = new Map<string, number>();
  for (const item of historyItems) {
    for (const destination of item.destinations) {
      if (
        destination.averageSpeedBytesPerSecond > 5 * mb &&
        !measuredSpeeds.has(destination.root)
      ) {
        measuredSpeeds.set(destination.root, destination.averageSpeedBytesPerSecond);
      }
    }
  }

  let usedHistory = false;
  const targetSeconds = profiles.map((profile) => {
    const measured = measuredSpeeds.get(profile.path);
    const copySpeed = measured ?? defaultSpeeds[profile.transport];
    if (measured) usedHistory = true;
    const verifySpeed = Math.min(copySpeed * 1.25, hashRates[hashAlgorithm]);
    const copySeconds = bytes / Math.max(copySpeed, mb);
    const verifySeconds = verifyAfterCopy ? bytes / Math.max(verifySpeed, mb) : 0;
    return { copySeconds, verifySeconds, totalSeconds: copySeconds + verifySeconds };
  });
  const parallelPenalty = 1 + Math.max(0, profiles.length - 1) * 0.06;
  const copySeconds =
    Math.max(...targetSeconds.map((target) => target.copySeconds)) * parallelPenalty;
  const totalSeconds =
    Math.max(...targetSeconds.map((target) => target.totalSeconds)) *
      parallelPenalty +
    1.5;

  return {
    copyMs: Math.max(500, copySeconds * 1000),
    verifyMs: Math.max(
      0,
      (Math.max(...targetSeconds.map((target) => target.totalSeconds)) -
        Math.max(...targetSeconds.map((target) => target.copySeconds))) *
        1000
    ),
    lowerTotalMs: Math.max(1000, totalSeconds * 0.82 * 1000),
    upperTotalMs: Math.max(1500, totalSeconds * 1.38 * 1000),
    targetCount: profiles.length,
    usedHistory
  };
}

function normalizeRemoteProfile(profile: RemoteProfile): RemoteProfile {
  const defaultPort =
    profile.protocol === "sftp"
      ? 22
      : profile.protocol === "ftpsImplicit"
        ? 990
        : 21;
  return {
    ...profile,
    port: profile.port || defaultPort,
    remoteRoot: profile.remoteRoot || "/",
    acceptInvalidCertificates: profile.acceptInvalidCertificates ?? false,
    hostKeyFingerprint: profile.hostKeyFingerprint ?? null
  };
}

function loadStored<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
}

function uniquePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  return paths.filter((path) => {
    const key = path.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function App() {
  const [page, setPage] = useState<Page>("overview");
  const [sources, setSources] = useState<string[]>(
    () => loadStored<SavedWorkspace>("lattice.workspace", { sources: [], targets: [] }).sources
  );
  const [targets, setTargets] = useState<string[]>(
    () => loadStored<SavedWorkspace>("lattice.workspace", { sources: [], targets: [] }).targets
  );
  const [targetProfiles, setTargetProfiles] = useState<DestinationProfile[]>([]);
  const [settings, setSettings] = useState<JobSettings>(() =>
    ({ ...defaultSettings, ...loadStored("lattice.settings", defaultSettings) })
  );
  const [scanResult, setScanResult] = useState<ScanSummary | null>(null);
  const [backupResult, setBackupResult] = useState<BackupSummary | null>(null);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [backupProgress, setBackupProgress] = useState<BackupProgress | null>(null);
  const [scanning, setScanning] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupPaused, setBackupPaused] = useState(false);
  const [historyItems, setHistoryItems] = useState<BackupSummary[]>(() =>
    loadStored<BackupSummary[]>("lattice.history", []).map(normalizeBackupSummary)
  );
  const [taskTemplates, setTaskTemplates] = useState<BackupTaskTemplate[]>(() =>
    (
      loadStored<BackupTaskTemplate[]>("lattice.tasks", [])
    ).map(normalizeTaskTemplate)
  );
  const [remoteProfiles, setRemoteProfiles] = useState<RemoteProfile[]>(() =>
    loadStored<RemoteProfile[]>("lattice.remoteProfiles", []).map(normalizeRemoteProfile)
  );
  const [remoteProgress, setRemoteProgress] = useState<RemoteTransferProgress | null>(null);
  const [remoteResult, setRemoteResult] = useState<RemoteTransferSummary | null>(null);
  const [remoteRunningJobId, setRemoteRunningJobId] = useState<string | null>(null);
  const [runningTaskIds, setRunningTaskIds] = useState<string[]>([]);
  const taskRunLockRef = useRef(false);
  const taskTemplatesRef = useRef(taskTemplates);
  const [uiPreferences, setUiPreferences] = useState<UiPreferences>(() => ({
    ...defaultUiPreferences,
    ...loadStored("lattice.uiPreferences", defaultUiPreferences)
  }));
  const [toast, setToast] = useState<{ message: string; kind: "error" | "success" } | null>(
    null
  );
  const [networkDialogOpen, setNetworkDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [manualPathMode, setManualPathMode] = useState<"source" | "target" | null>(null);
  const [diagnosticPath, setDiagnosticPath] = useState("");
  const updater = useUpdater({
    autoCheck: uiPreferences.autoCheckUpdates,
    busy:
      scanning ||
      backingUp ||
      remoteRunningJobId !== null ||
      runningTaskIds.length > 0,
    language: uiPreferences.language,
    onNotify: (message) => setToast({ message, kind: "success" })
  });

  useEffect(() => {
    localStorage.setItem("lattice.settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem(
      "lattice.workspace",
      JSON.stringify({ sources, targets } satisfies SavedWorkspace)
    );
  }, [sources, targets]);

  useEffect(() => {
    if (targets.length === 0) return;
    invoke<DestinationProfile[]>("inspect_destinations", { paths: targets })
      .then(setTargetProfiles)
      .catch(() => setTargetProfiles([]));
  }, []);

  useEffect(() => {
    localStorage.setItem("lattice.history", JSON.stringify(historyItems.slice(0, 30)));
  }, [historyItems]);

  useEffect(() => {
    taskTemplatesRef.current = taskTemplates;
    localStorage.setItem("lattice.tasks", JSON.stringify(taskTemplates));
  }, [taskTemplates]);

  useEffect(() => {
    localStorage.setItem("lattice.remoteProfiles", JSON.stringify(remoteProfiles));
  }, [remoteProfiles]);

  useEffect(() => {
    localStorage.setItem("lattice.uiPreferences", JSON.stringify(uiPreferences));
    document.documentElement.dataset.theme = uiPreferences.theme;
    document.documentElement.lang = uiPreferences.language;
    document.documentElement.dir = isRtlLanguage(uiPreferences.language) ? "rtl" : "ltr";
    const documentTitle =
      uiPreferences.language === "zh-CN" ? "Lattice 备份" : "Lattice Backup";
    document.title = documentTitle;
    void getCurrentWindow().setTitle(documentTitle).catch(() => undefined);
  }, [uiPreferences]);

  useEffect(() => installDomTranslation(uiPreferences.language), [uiPreferences.language]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const checkDueTasks = () => {
      if (taskRunLockRef.current || scanning || backingUp) return;
      const now = Date.now();
      const due = taskTemplates.find(
        (template) =>
          template.schedule.enabled &&
          template.schedule.nextRunAt !== null &&
          Date.parse(template.schedule.nextRunAt) <= now
      );
      if (due) void executeTaskTemplate(due);
    };
    checkDueTasks();
    const timer = window.setInterval(checkDueTasks, 30_000);
    return () => window.clearInterval(timer);
  }, [taskTemplates, scanning, backingUp]);

  useEffect(() => {
    const writeDiagnostic = (event: string, detail?: string) => {
      void invoke("write_diagnostic", { event, detail: detail ?? null }).catch(() => undefined);
    };
    const onError = (event: ErrorEvent) => {
      writeDiagnostic(
        "frontend_error",
        `${event.message} at ${event.filename}:${event.lineno}:${event.colno}`
      );
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      writeDiagnostic("frontend_unhandled_rejection", String(event.reason));
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    writeDiagnostic("ui_loaded");
    void invoke<string>("diagnostic_log_path")
      .then(setDiagnosticPath)
      .catch(() => undefined);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unlisteners: Array<() => void> = [];
    Promise.all([
      listen<ScanProgress>("scan-progress", (event) => setScanProgress(event.payload)),
      listen<BackupProgress>("backup-progress", (event) => setBackupProgress(event.payload)),
      listen<RemoteTransferProgress>("remote-progress", (event) =>
        setRemoteProgress(event.payload)
      )
    ]).then((items) => {
      if (cancelled) {
        items.forEach((unlisten) => unlisten());
      } else {
        unlisteners.push(...items);
      }
    });
    return () => {
      cancelled = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  useEffect(() => {
    if (!scanning && !backingUp) return;
    let active = true;
    const sync = () => {
      void invoke<JobProgressSnapshot>("get_job_progress")
        .then((snapshot) => {
          if (!active) return;
          if (snapshot.scan) setScanProgress(snapshot.scan);
          if (snapshot.backup) setBackupProgress(snapshot.backup);
          setBackupPaused(snapshot.backupPaused);
        })
        .catch(() => undefined);
    };
    sync();
    const timer = window.setInterval(sync, 1000);
    const onFocus = () => sync();
    const onVisibility = () => {
      if (!document.hidden) sync();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scanning, backingUp]);

  const latestRun = historyItems[0] ?? null;
  const warningCount = scanResult?.warningCount ?? 0;

  function clearAnalysis() {
    setScanResult(null);
    setBackupResult(null);
    setScanProgress(null);
    setBackupProgress(null);
  }

  async function chooseSources() {
    void invoke("write_diagnostic", {
      event: "choose_sources_open",
      detail: null
    }).catch(() => undefined);
    try {
      const selected = await open({
        directory: true,
        multiple: true,
        title: "选择要备份的目录"
      });
      if (!selected) return;
      const values = Array.isArray(selected) ? selected : [selected];
      void invoke("write_diagnostic", {
        event: "choose_sources_returned",
        detail: `count=${values.length}`
      }).catch(() => undefined);
      setSources((current) => uniquePaths([...current, ...values]));
      clearAnalysis();
    } catch (error) {
      setToast({ message: `无法打开目录选择器：${String(error)}`, kind: "error" });
    }
  }

  async function chooseTargets() {
    void invoke("write_diagnostic", {
      event: "choose_targets_open",
      detail: null
    }).catch(() => undefined);
    try {
      const selected = await open({
        directory: true,
        multiple: true,
        title: "选择备份目标，可同时选择多个目录"
      });
      if (!selected) return;
      const values = Array.isArray(selected) ? selected : [selected];
      void invoke("write_diagnostic", {
        event: "choose_targets_returned",
        detail: `count=${values.length}`
      }).catch(() => undefined);
      const next = uniquePaths([...targets, ...values]);
      const profiles = await invoke<DestinationProfile[]>("inspect_destinations", {
        paths: next
      });
      setTargets(next);
      setTargetProfiles(profiles);
      setBackupResult(null);
    } catch (error) {
      setToast({ message: `无法添加目标目录：${String(error)}`, kind: "error" });
    }
  }

  async function addManualPath(path: string) {
    const normalized = path.trim();
    if (!normalized) throw new Error("路径不能为空");
    void invoke("write_diagnostic", {
      event: `manual_${manualPathMode}_add`,
      detail: `length=${normalized.length}`
    }).catch(() => undefined);
    if (manualPathMode === "source") {
      setSources((current) => uniquePaths([...current, normalized]));
      clearAnalysis();
    } else if (manualPathMode === "target") {
      const profiles = await invoke<DestinationProfile[]>("inspect_destinations", {
        paths: uniquePaths([...targets, normalized])
      });
      setTargets(uniquePaths([...targets, normalized]));
      setTargetProfiles(profiles);
      setBackupResult(null);
    }
    setManualPathMode(null);
  }

  async function openDiagnostics() {
    try {
      await invoke("open_log_directory");
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function openDiagnosticLog() {
    try {
      await invoke("open_diagnostic_log");
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function exportDiagnostics() {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const destination = await save({
        defaultPath: `lattice-diagnostics-${timestamp}.txt`,
        filters: [{ name: "Diagnostic report", extensions: ["txt"] }]
      });
      if (!destination) return;
      await invoke<string>("export_diagnostics", { destination });
      setToast({
        message: translateUiText(
          "诊断报告已导出，请检查内容后附加到问题报告。",
          uiPreferences.language
        ),
        kind: "success"
      });
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function removeTarget(path: string) {
    const next = targets.filter((target) => target !== path);
    setTargets(next);
    setBackupResult(null);
    try {
      setTargetProfiles(
        await invoke<DestinationProfile[]>("inspect_destinations", { paths: next })
      );
    } catch {
      setTargetProfiles([]);
    }
  }

  async function handleScan() {
    if (taskRunLockRef.current) {
      setToast({
        message:
          uiPreferences.language !== "zh-CN"
            ? "A scheduled backup is running. Wait for it to finish."
            : "计划备份正在运行，请等待当前任务完成。",
        kind: "error"
      });
      return;
    }
    if (sources.length === 0) {
      setToast({ message: "请先添加至少一个源目录", kind: "error" });
      return;
    }
    setScanning(true);
    setBackupResult(null);
    setScanProgress({
      phase: "starting",
      processedFiles: 0,
      totalFiles: 0,
      processedBytes: 0,
      totalBytes: 0,
      currentFile: "",
      message: "正在启动扫描引擎"
    });
    try {
      const result = await invoke<ScanSummary>("scan_job", {
        request: {
          sources,
          includeHidden: settings.includeHidden,
          skipEmpty: settings.skipEmpty,
          duplicatePolicy: settings.duplicatePolicy,
          hashAlgorithm: settings.hashAlgorithm
        }
      });
      setScanResult(result);
      setPage("backup");
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
      setScanProgress(null);
    } finally {
      setScanning(false);
    }
  }

  async function handleBackup() {
    if (taskRunLockRef.current) {
      setToast({
        message:
          uiPreferences.language !== "zh-CN"
            ? "A scheduled backup is running. Wait for it to finish."
            : "计划备份正在运行，请等待当前任务完成。",
        kind: "error"
      });
      return;
    }
    if (!scanResult) {
      setToast({ message: "请先完成扫描分析", kind: "error" });
      return;
    }
    if (targets.length === 0) {
      setToast({ message: "请至少添加一个目标目录", kind: "error" });
      return;
    }
    setBackingUp(true);
    setBackupPaused(false);
    setBackupResult(null);
    setBackupProgress({
      phase: "preparing",
      processedFiles: 0,
      totalFiles: scanResult.fileCount * targets.length,
      copiedBytes: 0,
      verifiedBytes: 0,
      totalBytes: scanResult.uniqueBytes * targets.length,
      speedBytesPerSecond: 0,
      elapsedMs: 0,
      currentFile: "",
      activeTarget: "",
      message: "正在准备多目标写入"
    });
    try {
      const stamp = new Date();
      const pad = (value: number) => String(value).padStart(2, "0");
      const effectiveFolderName =
        settings.folderName.trim() ||
        `Lattice Backup ${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(
          stamp.getDate()
        )} ${pad(stamp.getHours())}-${pad(stamp.getMinutes())}-${pad(
          stamp.getSeconds()
        )}`;
      if (!settings.folderName.trim()) {
        setSettings({ ...settings, folderName: effectiveFolderName });
      }
      const result = await invoke<BackupSummary>("run_backup", {
        request: {
          sessionId: scanResult.sessionId,
          targets,
          folderName: effectiveFolderName,
          verifyAfterCopy: settings.verifyAfterCopy,
          preserveTimestamps: settings.preserveTimestamps,
          mediaFrameCount: settings.mediaFrameCount,
            reportLanguage: settings.reportLanguage,
            retentionEnabled: settings.retentionEnabled,
            retentionKeepSnapshots: settings.retentionKeepSnapshots
        }
      });
      setBackupResult(result);
      setHistoryItems((items) => [result, ...items.filter((item) => item.reportId !== result.reportId)]);
      setToast({
        message:
          result.status === "completed"
            ? "备份与完整性校验已完成"
            : "备份已完成，但有项目需要检查",
        kind: result.status === "completed" ? "success" : "error"
      });
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
      setBackupProgress(null);
    } finally {
      setBackingUp(false);
      setBackupPaused(false);
    }
  }

  async function cancelBackup() {
    if (!scanResult) return;
    try {
      await invoke("cancel_job", { sessionId: scanResult.sessionId });
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function cancelScan() {
    try {
      await invoke("cancel_scan");
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function toggleBackupPause() {
    if (!scanResult) return;
    const next = !backupPaused;
    try {
      await invoke("set_job_paused", {
        sessionId: scanResult.sessionId,
        paused: next
      });
      setBackupPaused(next);
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  function resetWorkspace() {
    setSources([]);
    setTargets([]);
    setTargetProfiles([]);
    setBackupResult(null);
    clearAnalysis();
    setPage("backup");
  }

  async function openReport(path: string) {
    try {
      await invoke("open_path", { path });
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function openAuthorPage() {
    try {
      await invoke("open_path", { path: AUTHOR_HOMEPAGE });
    } catch (error) {
      setToast({ message: String(error), kind: "error" });
    }
  }

  async function executeTaskTemplate(
    template: BackupTaskTemplate
  ): Promise<BackupSummary | null> {
    const english = uiPreferences.language !== "zh-CN";
    if (taskRunLockRef.current || scanning || backingUp) {
      setToast({
        message: english
          ? "Another backup task is running. Wait for it to finish."
          : "已有备份任务正在运行，请等待当前任务完成。",
        kind: "error"
      });
      return null;
    }
    if (template.sources.length === 0 || template.targets.length === 0) {
      setToast({
        message: english
          ? "The task template is missing source or target folders."
          : "任务模板缺少源目录或目标目录。",
        kind: "error"
      });
      return null;
    }

    taskRunLockRef.current = true;
    setRunningTaskIds((current) => [...new Set([...current, template.id])]);
    setToast({
      message: english
        ? `Running task template "${template.name}"`
        : `正在执行任务模板「${template.name}」`,
      kind: "success"
    });
    try {
      const scan = await invoke<ScanSummary>("scan_job", {
        request: {
          sources: template.sources,
          includeHidden: template.settings.includeHidden,
          skipEmpty: template.settings.skipEmpty,
          duplicatePolicy: template.settings.duplicatePolicy,
          hashAlgorithm: template.settings.hashAlgorithm
        }
      });
      const folderName = template.settings.folderName.trim() || defaultFolderName();
      const summary = await invoke<BackupSummary>("run_backup", {
        request: {
          sessionId: scan.sessionId,
          targets: template.targets,
          folderName,
          verifyAfterCopy: template.settings.verifyAfterCopy,
          preserveTimestamps: template.settings.preserveTimestamps,
          mediaFrameCount: template.settings.mediaFrameCount,
            reportLanguage: template.settings.reportLanguage,
            retentionEnabled: template.settings.retentionEnabled,
            retentionKeepSnapshots: template.settings.retentionKeepSnapshots
        }
      });
      setHistoryItems((items) => [
        summary,
        ...items.filter((item) => item.reportId !== summary.reportId)
      ]);
      const finished = new Date();
      setTaskTemplates((items) =>
        items.map((item) =>
          item.id === template.id
            ? {
                ...item,
                updatedAt: finished.toISOString(),
                schedule: {
                  ...item.schedule,
                  lastRunAt: finished.toISOString(),
                  lastStatus: summary.status,
                  lastError: null,
                  nextRunAt: nextTaskRunAt(item.schedule, finished.getTime())
                }
              }
            : item
        )
      );
      setToast({
        message: english
          ? summary.status === "completed"
            ? `Task template "${template.name}" completed`
            : `Task template "${template.name}" completed with items to review`
          : summary.status === "completed"
            ? `任务模板「${template.name}」已完成`
            : `任务模板「${template.name}」完成，但有项目需要检查`,
        kind: summary.status === "completed" ? "success" : "error"
      });
      return summary;
    } catch (error) {
      const finished = new Date();
      setTaskTemplates((items) =>
        items.map((item) =>
          item.id === template.id
            ? {
                ...item,
                updatedAt: finished.toISOString(),
                schedule: {
                  ...item.schedule,
                  lastRunAt: finished.toISOString(),
                  lastStatus: "failed",
                  lastError: String(error),
                  nextRunAt: nextTaskRunAt(item.schedule, finished.getTime())
                }
              }
            : item
        )
      );
      setToast({
        message: english ? `Task failed: ${String(error)}` : String(error),
        kind: "error"
      });
      return null;
    } finally {
      taskRunLockRef.current = false;
      setRunningTaskIds((current) => current.filter((id) => id !== template.id));
    }
  }

  function saveTaskTemplate(template: BackupTaskTemplate) {
    const now = new Date().toISOString();
    const schedule = {
      ...template.schedule,
      nextRunAt:
        template.schedule.enabled && template.schedule.frequency !== "manual"
          ? nextTaskRunAt(template.schedule)
          : null
    };
    const normalized = {
      ...template,
      schedule,
      updatedAt: now
    };
    setTaskTemplates((items) => {
      const exists = items.some((item) => item.id === normalized.id);
      return exists
        ? items.map((item) => (item.id === normalized.id ? normalized : item))
        : [normalized, ...items];
    });
  }

  function deleteTaskTemplate(id: string) {
    setTaskTemplates((items) => items.filter((item) => item.id !== id));
  }

  function toggleTaskTemplate(id: string) {
    setTaskTemplates((items) =>
      items.map((item) => {
        if (item.id !== id) return item;
        const enabled = !item.schedule.enabled;
        const schedule = { ...item.schedule, enabled };
        return {
          ...item,
          updatedAt: new Date().toISOString(),
          schedule: {
            ...schedule,
            nextRunAt: enabled
              ? nextTaskRunAt({ ...schedule, enabled: true })
              : null
          }
        };
      })
    );
  }

  const titles: Record<Page, { eyebrow: string; title: string; subtitle: string }> = {
    overview: {
      eyebrow: "WORKSPACE",
      title: "备份总览",
      subtitle: "一个工作区，管理本机、外接盘和局域网副本。"
    },
    backup: {
      eyebrow: "NEW BACKUP",
      title: "新建备份",
      subtitle: "选择校验强度和算法，在备份完整性与交付时间之间取得平衡。"
    },
    history: {
      eyebrow: "ACTIVITY",
      title: "任务历史",
      subtitle: "查看每次备份的目标状态，并打开 HTML、PDF、Excel、JSON 或 CSV 报告。"
    },
    tasks: {
      eyebrow: "AUTOMATION",
      title: "备份任务",
      subtitle: "保存常用任务模板，并在应用运行时按计划自动执行。"
    },
    remote: {
      eyebrow: "NATIVE REMOTE",
      title: "远程传输",
      subtitle: "使用独立的 SFTP、显式/隐式 FTPS 或普通 FTP 上传通道。"
    },
    settings: {
      eyebrow: "PREFERENCES",
      title: "偏好设置",
      subtitle: "默认策略会应用于新的备份任务，不会修改已有文件。"
    }
  };

  return (
    <UiLanguageContext.Provider value={uiPreferences.language}>
      <div className="app-shell">
      <Sidebar
        page={page}
        onNavigate={setPage}
        latestRun={latestRun}
        onNetwork={() => setNetworkDialogOpen(true)}
        onAuthor={() => void openAuthorPage()}
      />
      <main className="main-panel">
        <header className={`topbar ${page}`}>
          <div>
            <div className="eyebrow">{titles[page].eyebrow}</div>
            <h1>{titles[page].title}</h1>
            <p>{titles[page].subtitle}</p>
          </div>
          <div className="topbar-actions">
            <InterfaceControls
              preferences={uiPreferences}
              onChange={setUiPreferences}
            />
            <div className="system-pill">
              <span className="live-dot" />
              完整性引擎就绪
            </div>
            {page !== "backup" && (
              <button className="primary-button compact" onClick={() => setPage("backup")}>
                <Plus size={16} /> 新建备份
              </button>
            )}
          </div>
        </header>

        <div className="page-scroll">
          {updater.state.version &&
            ["available", "downloading", "installing"].includes(updater.state.phase) && (
            <UpdateBanner
              state={updater.state}
              onInstall={() => void updater.install()}
              onLater={() => void updater.dismiss()}
            />
          )}
          {page === "overview" && (
            <Overview
              historyItems={historyItems}
              onStart={() => setPage("backup")}
              onHistory={() => setPage("history")}
              onNetwork={() => setNetworkDialogOpen(true)}
            />
          )}
          {page === "backup" && (
            <BackupWorkspace
              sources={sources}
              targets={targets}
              targetProfiles={targetProfiles}
              historyItems={historyItems}
              settings={settings}
              scanResult={scanResult}
              backupResult={backupResult}
              scanProgress={scanProgress}
              backupProgress={backupProgress}
              scanning={scanning}
              backingUp={backingUp}
              english={uiPreferences.language !== "zh-CN"}
              onChooseSources={chooseSources}
              onChooseTargets={chooseTargets}
              onRemoveSource={(path) => {
                setSources((items) => items.filter((item) => item !== path));
                clearAnalysis();
              }}
              onRemoveTarget={removeTarget}
              onSettings={(next) => {
                setSettings(next);
                if (scanResult) clearAnalysis();
              }}
              onScan={handleScan}
              onBackup={handleBackup}
              onCancel={cancelBackup}
              onCancelScan={cancelScan}
              backupPaused={backupPaused}
              onTogglePause={() => void toggleBackupPause()}
              onReset={resetWorkspace}
              onOpenReport={openReport}
              onNetwork={() => setNetworkDialogOpen(true)}
              onDuplicates={() => setDuplicateDialogOpen(true)}
              onManualPath={(mode) => setManualPathMode(mode)}
            />
          )}
          {page === "history" && (
            <HistoryView
              items={historyItems}
              english={uiPreferences.language !== "zh-CN"}
              onOpenReport={openReport}
              onStart={() => setPage("backup")}
              onClear={() => setHistoryItems([])}
            />
          )}
          {page === "tasks" && (
            <TaskCenterView
              templates={taskTemplates}
              runningTaskIds={runningTaskIds}
              busy={scanning || backingUp || runningTaskIds.length > 0}
              english={uiPreferences.language !== "zh-CN"}
              onSave={saveTaskTemplate}
              onDelete={deleteTaskTemplate}
              onRun={(template) => void executeTaskTemplate(template)}
              onToggle={toggleTaskTemplate}
            />
          )}
          {page === "remote" && (
            <RemoteTransferView
              profiles={remoteProfiles}
              runningJobId={remoteRunningJobId}
              progress={remoteProgress}
              result={remoteResult}
              english={uiPreferences.language !== "zh-CN"}
              onProfilesChange={setRemoteProfiles}
              onTest={async (profile) => {
                try {
                  return await invoke<RemoteConnectionInfo>("test_remote_connection", {
                    profile
                  });
                } catch (error) {
                  setToast({ message: String(error), kind: "error" });
                  throw error;
                }
              }}
              onRun={async (
                profile,
                sources,
                remoteFolder,
                verify,
                overwrite,
                hashAlgorithm
              ) => {
                const jobId = crypto.randomUUID();
                setRemoteRunningJobId(jobId);
                setRemoteResult(null);
                setRemoteProgress({
                  jobId,
                  phase: "preparing",
                  processedFiles: 0,
                  totalFiles: 0,
                  transferredBytes: 0,
                  totalBytes: 0,
                  speedBytesPerSecond: 0,
                  elapsedMs: 0,
                  currentFile: "",
                  remotePath: "",
                  message: "正在准备远程上传"
                });
                try {
                  const result = await invoke<RemoteTransferSummary>(
                    "run_remote_transfer",
                    {
                      request: {
                        jobId,
                        profile,
                        sources,
                        remoteFolder,
                        hashAlgorithm,
                        verifyAfterUpload: verify,
                        overwrite
                      }
                    }
                  );
                  setRemoteResult(result);
                  setToast({
                    message:
                      result.failedFiles === 0
                        ? "远程上传与回读校验已完成"
                        : `远程上传完成，${result.failedFiles} 个文件失败`,
                    kind: result.failedFiles === 0 ? "success" : "error"
                  });
                  return result;
                } catch (error) {
                  setToast({ message: String(error), kind: "error" });
                  throw error;
                } finally {
                  setRemoteRunningJobId(null);
                }
              }}
              onCancel={async () => {
                if (!remoteRunningJobId) return;
                await invoke("cancel_remote_job", { jobId: remoteRunningJobId }).catch(
                  (error) => setToast({ message: String(error), kind: "error" })
                );
              }}
            />
          )}
          {page === "settings" && (
            <SettingsView
              settings={settings}
              uiPreferences={uiPreferences}
              onUiPreferences={setUiPreferences}
              diagnosticPath={diagnosticPath}
              updateState={updater.state}
              autoCheckUpdates={uiPreferences.autoCheckUpdates}
              onAutoCheckUpdates={(value) =>
                setUiPreferences({ ...uiPreferences, autoCheckUpdates: value })
              }
              onCheckUpdates={() => void updater.check()}
              onInstallUpdate={() => void updater.install()}
              onChange={(next) => {
                setSettings(next);
                if (scanResult) clearAnalysis();
              }}
              onOpenDiagnostics={openDiagnostics}
              onOpenDiagnosticLog={openDiagnosticLog}
              onExportDiagnostics={exportDiagnostics}
            />
          )}
          {warningCount > 0 && page === "backup" && scanResult && (
            <div className="inline-note warning-note">
              <AlertTriangle size={17} />
              扫描时有 {warningCount} 个项目无法读取或已跳过，完整信息会写入备份报告。
            </div>
          )}
        </div>
      </main>
      {duplicateDialogOpen && scanResult && (
        <DuplicateDialog
          scanResult={scanResult}
          onClose={() => setDuplicateDialogOpen(false)}
          onScan={() => {
            setDuplicateDialogOpen(false);
            setPage("backup");
          }}
        />
      )}
      {networkDialogOpen && (
        <NetworkDialog
          onClose={() => setNetworkDialogOpen(false)}
          onOpen={async (location) => {
            try {
              await invoke("open_network_location", { location });
              setToast({
                message: "已打开系统网络位置。完成系统登录后，请回到这里选择挂载目录作为目标。",
                kind: "success"
              });
            } catch (error) {
              setToast({ message: String(error), kind: "error" });
            }
          }}
        />
      )}
      {manualPathMode && (
        <ManualPathDialog
          mode={manualPathMode}
          onClose={() => setManualPathMode(null)}
          onSubmit={addManualPath}
        />
      )}
      {toast && (
        <div className={`toast ${toast.kind}`}>
          {toast.kind === "success" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="关闭提示">
            <X size={16} />
          </button>
        </div>
      )}
      </div>
    </UiLanguageContext.Provider>
  );
}

function InterfaceControls({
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

function Sidebar({
  page,
  onNavigate,
  latestRun,
  onNetwork,
  onAuthor
}: {
  page: Page;
  onNavigate: (page: Page) => void;
  latestRun: BackupSummary | null;
  onNetwork: () => void;
  onAuthor: () => void;
}) {
  const language = useUiLanguage();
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
        <Github size={14} />
        <span>
          <strong>{AUTHOR_NAME}</strong>
          <small>github.com/mengmax99</small>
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
        <div className="version">Lattice 0.8.6 · 开发预览</div>
      </div>
    </aside>
  );
}

function Overview({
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

function BackupWorkspace({
  sources,
  targets,
  targetProfiles,
  historyItems,
  settings,
  scanResult,
  backupResult,
  scanProgress,
  backupProgress,
  scanning,
  backingUp,
  english,
  onChooseSources,
  onChooseTargets,
  onRemoveSource,
  onRemoveTarget,
  onSettings,
  onScan,
  onBackup,
  onCancel,
  onCancelScan,
  backupPaused,
  onTogglePause,
  onReset,
  onOpenReport,
  onNetwork,
  onDuplicates,
  onManualPath
}: {
  sources: string[];
  targets: string[];
  targetProfiles: DestinationProfile[];
  historyItems: BackupSummary[];
  settings: JobSettings;
  scanResult: ScanSummary | null;
  backupResult: BackupSummary | null;
  scanProgress: ScanProgress | null;
  backupProgress: BackupProgress | null;
  scanning: boolean;
  backingUp: boolean;
  english: boolean;
  onChooseSources: () => void;
  onChooseTargets: () => void;
  onRemoveSource: (path: string) => void;
  onRemoveTarget: (path: string) => Promise<void>;
  onSettings: (settings: JobSettings) => void;
  onScan: () => void;
  onBackup: () => void;
  onCancel: () => void;
  onCancelScan: () => void;
  backupPaused: boolean;
  onTogglePause: () => void;
  onReset: () => void;
  onOpenReport: (path: string) => void;
  onNetwork: () => void;
  onDuplicates: () => void;
  onManualPath: (mode: "source" | "target") => void;
}) {
  const language = useUiLanguage();
  const scanHashStartedAt = useRef<number | null>(null);
  const [scanSpeedBps, setScanSpeedBps] = useState<number | null>(null);
  const [scanEtaMs, setScanEtaMs] = useState<number | null>(null);

  useEffect(() => {
    if (!scanning) {
      scanHashStartedAt.current = null;
      setScanSpeedBps(null);
      setScanEtaMs(null);
    }
  }, [scanning]);

  useEffect(() => {
    if (!scanning || !scanProgress || scanProgress.phase !== "hashing") {
      scanHashStartedAt.current = null;
      setScanSpeedBps(null);
      setScanEtaMs(null);
      return;
    }
    if (scanHashStartedAt.current === null) {
      scanHashStartedAt.current = Date.now();
      return;
    }
    const done = scanProgress.processedBytes;
    const total = scanProgress.totalBytes;
    const elapsedMs = Date.now() - scanHashStartedAt.current;
    if (done <= 0 || total <= 0 || elapsedMs < 1500) {
      return;
    }
    const speed = done / (elapsedMs / 1000);
    setScanSpeedBps(speed);
    setScanEtaMs(done < total ? ((total - done) / speed) * 1000 : 0);
  }, [scanning, scanProgress]);

  const scanPercent =
    scanProgress?.phase === "enumerating"
      ? Math.min(12, 4 + scanProgress.processedFiles / 1000)
      : scanProgress?.totalBytes
        ? Math.min(
            100,
            (scanProgress.processedBytes / scanProgress.totalBytes) * 100
          )
        : scanProgress?.phase === "complete"
          ? 100
          : scanning
            ? 6
            : 0;
  const verifyFactor = settings.verifyAfterCopy ? 2 : 1;
  const totalWorkBytes = (backupProgress?.totalBytes ?? 0) * verifyFactor;
  const doneWorkBytes = backupProgress
    ? backupProgress.copiedBytes + backupProgress.verifiedBytes
    : 0;
  const backupPercent =
    totalWorkBytes > 0
      ? Math.min(100, (doneWorkBytes / totalWorkBytes) * 100)
      : backupProgress?.phase === "complete"
        ? 100
        : 0;
  const timeEstimate = scanResult
    ? estimateBackupTime(
        scanResult.uniqueBytes,
        targetProfiles,
        settings.verifyAfterCopy,
        settings.hashAlgorithm,
        historyItems
      )
    : null;
  const remainingBackupBytes = Math.max(0, totalWorkBytes - doneWorkBytes);
  const liveEtaMs =
    backupProgress && backupProgress.speedBytesPerSecond > 0
      ? (remainingBackupBytes / backupProgress.speedBytesPerSecond) * 1000
      : null;

  return (
    <div className="backup-workspace">
      <div className="job-grid">
        <section className="job-column source-column">
          <div className="step-heading">
            <span className="step-number">01</span>
            <div>
              <h2>源文件</h2>
              <p>可加入多个目录，重复内容会跨目录统一识别。</p>
            </div>
          </div>
          <section className="panel path-panel source-panel">
            {sources.length === 0 ? (
              <button className="drop-zone" onClick={onChooseSources}>
                <div className="drop-icon">
                  <FolderOpen size={25} />
                </div>
                <strong>选择要备份的目录</strong>
                <span>支持本地磁盘、外接盘和已挂载的网络目录</span>
                <span className="mini-button">浏览目录</span>
              </button>
            ) : (
              <>
                <div className="path-list">
                  {sources.map((path) => (
                    <div className="path-row" key={path}>
                      <div className="path-icon">
                        <FolderTree size={19} />
                      </div>
                      <div className="path-copy">
                        <strong>{basename(path)}</strong>
                        <span dir="ltr" title={path}>{shortPath(path, 62)}</span>
                      </div>
                      <button
                        className="icon-button"
                        title="移除源目录"
                        onClick={() => onRemoveSource(path)}
                        disabled={scanning || backingUp}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  className="add-path-button"
                  onClick={onChooseSources}
                  disabled={scanning || backingUp}
                >
                  <Plus size={16} /> 添加另一个源目录
                </button>
              </>
            )}
            <button
              className="manual-path-button"
              onClick={() => onManualPath("source")}
              disabled={scanning || backingUp}
            >
              直接输入 UNC / 网络路径
            </button>
            <div className="option-strip">
              <Toggle
                label="包含隐藏文件"
                checked={settings.includeHidden}
                onChange={(value) => onSettings({ ...settings, includeHidden: value })}
              />
              <Toggle
                label="忽略空文件"
                checked={settings.skipEmpty}
                onChange={(value) => onSettings({ ...settings, skipEmpty: value })}
              />
            </div>
          </section>
        </section>

        <section className="job-column target-column">
          <div className="step-heading">
            <span className="step-number">02</span>
            <div>
              <h2>备份目标</h2>
              <p>选择多个目标，一次写入；每个目标独立执行复制与校验策略。</p>
            </div>
          </div>
          <section className="panel path-panel target-panel">
            {targets.length === 0 ? (
              <button className="drop-zone" onClick={onChooseTargets}>
                <div className="drop-icon network">
                  <HardDrive size={25} />
                </div>
                <strong>选择一个或多个目标目录</strong>
                <span>本地盘、移动硬盘、NAS 挂载盘均可</span>
                <span className="mini-button">浏览目标</span>
              </button>
            ) : (
              <>
                <div className="path-list">
                  {targetProfiles.map((profile, index) => (
                    <div className="target-row" key={profile.path}>
                      <div className={`path-icon ${profile.transport}`}>
                        {profile.transport === "network" ? (
                          <Network size={19} />
                        ) : (
                          <HardDrive size={19} />
                        )}
                      </div>
                      <div className="path-copy">
                        <strong>
                          {basename(profile.path)}
                          <span className={`transport-tag ${profile.transport}`}>
                            {profile.transportLabel}
                          </span>
                        </strong>
                        <span dir="ltr" title={profile.path}>{shortPath(profile.path, 56)}</span>
                        <small>
                          {formatCount(language, "streams", profile.recommendedWorkers)} ·{" "}
                          {formatBytes(profile.recommendedBufferBytes, language)} {translateUiText("缓冲", language)}
                          {profile.availableBytes !== null
                            ? ` · ${translateMessage(language, "freeSpace", {
                                size: formatBytes(profile.availableBytes, language)
                              })}`
                            : ""}
                        </small>
                      </div>
                      <button
                        className="icon-button"
                        title="移除目标"
                        onClick={() => void onRemoveTarget(profile.path)}
                        disabled={scanning || backingUp}
                      >
                        <X size={16} />
                      </button>
                      <span className="profile-index">0{index + 1}</span>
                    </div>
                  ))}
                </div>
                <div className="target-actions">
                  <button
                    className="add-path-button"
                    onClick={onChooseTargets}
                    disabled={scanning || backingUp}
                  >
                    <Plus size={16} /> 添加目标
                  </button>
                  <button className="network-link" onClick={onNetwork}>
                    <Network size={15} /> 连接网络位置
                  </button>
                  <button
                    className="network-link"
                    onClick={() => onManualPath("target")}
                    disabled={scanning || backingUp}
                  >
                    手动输入目标路径
                  </button>
                </div>
              </>
            )}
            {targets.length === 0 && (
              <button
                className="manual-path-button"
                onClick={() => onManualPath("target")}
                disabled={scanning || backingUp}
              >
                直接输入 UNC / 映射盘目标
              </button>
            )}
          </section>
        </section>
      </div>

      <section className="panel strategy-panel">
        <div className="strategy-header">
          <div>
            <div className="eyebrow">DATA STRATEGY</div>
            <h2>内容处理策略</h2>
          </div>
          <div className="strategy-badge">
            <LockKeyhole size={15} /> 不修改源文件 · 断点续传
          </div>
        </div>
        <div className="hash-strategy">
          <span className="hash-strategy-icon">
            <Fingerprint size={22} />
          </span>
          <div className="hash-strategy-copy">
            <div className="hash-strategy-title">
              <strong>内容指纹算法</strong>
              <span className="hash-current">
                完整性核心 · 当前 {hashAlgorithmLabels[settings.hashAlgorithm]}
              </span>
            </div>
            <p>查重和复制后校验共用。MD5 最快，SHA-1 较折中，SHA-256 完整性最强。</p>
          </div>
          <div className="segmented hash-segmented">
            {(
              [
                ["md5", "MD5 · 128 位"],
                ["sha1", "SHA-1 · 160 位"],
                ["sha256", "SHA-256"]
              ] as Array<[HashAlgorithm, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                className={settings.hashAlgorithm === value ? "selected" : ""}
                onClick={() => onSettings({ ...settings, hashAlgorithm: value })}
                disabled={scanning || backingUp}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="strategy-grid">
          <ChoiceCard
            selected={settings.duplicatePolicy === "skip"}
            icon={<Copy size={20} />}
            title="跳过重复内容"
            copy="保留每组第一份文件，其余重复项不写入目标。"
            onClick={() => onSettings({ ...settings, duplicatePolicy: "skip" })}
          />
          <ChoiceCard
            selected={settings.duplicatePolicy === "keep"}
            icon={<Layers3 size={20} />}
            title="保留重复路径"
            copy="不同路径的每个文件都写入目标，适合完整镜像。"
            onClick={() => onSettings({ ...settings, duplicatePolicy: "keep" })}
          />
          <ChoiceCard
            selected={settings.verifyAfterCopy}
            icon={<ShieldCheck size={20} />}
            title="复制后内容校验"
            copy={
              settings.verifyAfterCopy
                ? translateMessage(language, "verifyAfterCopyWithHash", {
                    algorithm: hashAlgorithmLabels[settings.hashAlgorithm]
                  })
                : translateUiText("已关闭：速度更快，但不读取目标文件做内容比对。", language)
            }
            onClick={() =>
              onSettings({ ...settings, verifyAfterCopy: !settings.verifyAfterCopy })
            }
          />
          <ChoiceCard
            selected={settings.preserveTimestamps}
            icon={<Clock3 size={20} />}
            title="保留修改时间"
            copy="在最终副本完成校验后恢复原文件的修改时间。"
            onClick={() =>
              onSettings({ ...settings, preserveTimestamps: !settings.preserveTimestamps })
            }
          />
        </div>
        <label className="folder-field">
          <span>
            快照组名称{" "}
            <small>每次任务在组内生成独立快照；未完成任务保留断点工作目录</small>
          </span>
          <input
            dir="ltr"
            value={settings.folderName}
            onChange={(event) =>
              onSettings({ ...settings, folderName: event.target.value })
            }
            placeholder="例如：MacBook Archive 2026"
            disabled={scanning || backingUp}
          />
        </label>
        <div className="snapshot-policy">
          <div className="snapshot-policy-copy">
            <strong>
              {english
                ? "Immutable snapshots and retention"
                : "不可变快照与保留策略"}
            </strong>
            <p>
              {english
                ? "Each run creates an immutable snapshot. Unchanged files prefer same-volume hard links; unsupported network targets fall back to a full copy. Old snapshots are retained unless cleanup is enabled."
                : "每次任务建立独立快照；未变化文件优先使用同卷硬链接，网络目标不支持时自动完整复制。默认保留全部旧快照，不会自动删除。"}
            </p>
          </div>
          <Toggle
            label={english ? "Enable old snapshot cleanup" : "启用旧快照清理"}
            checked={settings.retentionEnabled}
            onChange={(value) =>
              onSettings({ ...settings, retentionEnabled: value })
            }
          />
          <label className="retention-count">
            <span>{english ? "Keep recent snapshots" : "保留最近快照"}</span>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.retentionKeepSnapshots}
              disabled={!settings.retentionEnabled || scanning || backingUp}
              onChange={(event) =>
                onSettings({
                  ...settings,
                  retentionKeepSnapshots: Math.max(
                    1,
                    Math.min(100, Number(event.target.value) || 1)
                  )
                })
              }
            />
          </label>
        </div>
        <div className="media-frame-strategy">
          <span className="media-frame-icon">
            <Film size={20} />
          </span>
          <div>
            <strong>视频静帧模式</strong>
            <p>从视频有效时长内随机选取起点，连续截取一组帧；单帧模式只生成一张静帧。</p>
          </div>
          <div className="segmented frame-options">
            {([1, 5, 10] as const).map((count) => (
              <button
                key={count}
                className={settings.mediaFrameCount === count ? "selected" : ""}
                onClick={() => onSettings({ ...settings, mediaFrameCount: count })}
                disabled={scanning || backingUp}
              >
                {count === 1
                  ? translateUiText("单帧", language)
                  : translateMessage(language, "frameSequence", { count })}
              </button>
            ))}
          </div>
        </div>
      </section>

      {scanning && scanProgress && (
        <RunProgress
          kind="scan"
          title={localizedScanProgressMessage(scanProgress, language)}
          detail={scanProgress.currentFile || translateUiText("正在处理目录结构", language)}
          percent={scanPercent}
          files={
            scanProgress.totalFiles > 0
              ? `${formatNumberForLocale(scanProgress.processedFiles, language)} / ${formatNumberForLocale(scanProgress.totalFiles, language)}`
              : formatNumberForLocale(scanProgress.processedFiles, language)
          }
          bytes={
            scanProgress.totalBytes > 0
              ? `${formatBytes(scanProgress.processedBytes, language)} / ${formatBytes(scanProgress.totalBytes, language)}`
              : formatBytes(scanProgress.processedBytes, language)
          }
          speed={scanSpeedBps !== null ? formatSpeed(scanSpeedBps, language) : undefined}
          eta={scanEtaMs !== null ? formatDuration(scanEtaMs, language) : undefined}
          onCancel={onCancelScan}
        />
      )}

      {scanResult && !scanning && (
        <section className="analysis-result">
          <div className="analysis-main">
            <div className="analysis-icon">
              <ScanSearch size={24} />
            </div>
            <div>
              <div className="eyebrow">SCAN COMPLETE</div>
              <h2>扫描完成，备份计划已就绪</h2>
              <p>
                {formatCount(language, "files", scanResult.fileCount)} · 总计{" "}
                {formatBytes(scanResult.totalBytes, language)} · 用时{" "}
                {formatDuration(scanResult.elapsedMs, language)}
              </p>
            </div>
          </div>
          <div className="analysis-numbers">
            <div>
              <span>实际待写入</span>
              <strong>{formatBytes(scanResult.uniqueBytes, language)}</strong>
            </div>
            <div>
              <span>重复文件</span>
              <strong className={scanResult.duplicateCount > 0 ? "accent" : ""}>
                {formatNumberForLocale(scanResult.duplicateCount, language)}
              </strong>
            </div>
            <div>
              <span>{settings.duplicatePolicy === "skip" ? "可节省" : "重复体积"}</span>
              <strong>{formatBytes(scanResult.duplicateBytes, language)}</strong>
            </div>
            {scanResult.mediaCount > 0 && (
              <div>
                <span>媒体文件</span>
                <strong>
                  {formatNumberForLocale(scanResult.mediaCount, language)}
                  <small className="metric-detail">
                    {" "}
                    视频 {formatNumberForLocale(scanResult.videoCount, language)} · 音频{" "}
                    {formatNumberForLocale(scanResult.audioCount, language)} · 图片{" "}
                    {formatNumberForLocale(scanResult.imageCount, language)}
                  </small>
                </strong>
              </div>
            )}
          </div>
          {scanResult.duplicateCount > 0 && (
            <button className="text-button analysis-link" onClick={onDuplicates}>
              <Info size={15} />
              精确查重已完成，查看重复分组
            </button>
          )}
        </section>
      )}

      {timeEstimate && !scanning && !backingUp && !backupResult && (
        <section className="copy-estimate">
          <div className="copy-estimate-icon">
            <Clock3 size={23} />
          </div>
          <div className="copy-estimate-main">
            <div className="eyebrow">ESTIMATED COMPLETION</div>
            <strong>
              预计总耗时 {formatDuration(timeEstimate.lowerTotalMs, language)} –{" "}
              {formatDuration(timeEstimate.upperTotalMs, language)}
            </strong>
            <p>
              基于 {formatBytes(scanResult?.uniqueBytes ?? 0, language)}、{formatNumberForLocale(timeEstimate.targetCount, language)}{" "}
              个并行目标、{hashAlgorithmLabels[settings.hashAlgorithm]} 内容指纹和当前接口策略估算。
            </p>
          </div>
          <div className="copy-estimate-factors">
            <span>纯拷贝约 {formatDuration(timeEstimate.copyMs, language)}</span>
            {settings.verifyAfterCopy && (
              <span>复制后校验约 {formatDuration(timeEstimate.verifyMs, language)}</span>
            )}
            <span>
              {timeEstimate.usedHistory ? "已参考历史实测速度" : "按接口类型估算"}
            </span>
          </div>
        </section>
      )}

      {backingUp && backupProgress && (
        <RunProgress
          kind="backup"
          title={localizedBackupProgressMessage(backupProgress, language)}
          detail={backupProgress.currentFile || translateUiText("正在准备文件", language)}
          percent={backupPercent}
          files={`${formatNumberForLocale(backupProgress.processedFiles, language)} / ${formatNumberForLocale(backupProgress.totalFiles, language)}`}
          bytes={`${formatBytes(backupProgress.copiedBytes, language)} / ${formatBytes(backupProgress.totalBytes, language)}`}
          verifyBytes={
            settings.verifyAfterCopy
              ? `${formatBytes(backupProgress.verifiedBytes, language)} / ${formatBytes(backupProgress.totalBytes, language)}`
              : undefined
          }
          speed={formatSpeed(backupProgress.speedBytesPerSecond, language)}
          eta={liveEtaMs !== null ? formatDuration(liveEtaMs, language) : undefined}
          target={backupProgress.activeTarget || undefined}
          paused={backupPaused}
          onTogglePause={onTogglePause}
          onCancel={onCancel}
        />
      )}

      {backupResult && !backingUp && (
        <BackupResultCard
          result={backupResult}
          english={english}
          onOpenReport={onOpenReport}
          onReset={onReset}
        />
      )}

      {!scanning && !backingUp && !backupResult && (
        <div className="action-bar">
          <div className="action-summary">
            {scanResult ? (
              <>
                <CheckCircle2 size={18} className="success-icon" />
                <span>
                  已分析 {formatCount(language, "files", scanResult.fileCount)}，
                  {scanResult.duplicateCount > 0
                    ? ` 将跳过 ${formatCount(language, "duplicateFiles", scanResult.duplicateCount)}`
                    : " 未发现重复内容"}
                </span>
              </>
            ) : (
              <>
                <Gauge size={18} />
                <span>扫描只读取文件，不会移动、重命名或删除原文件。</span>
              </>
            )}
          </div>
          <div className="action-buttons">
            {scanResult && (
              <button className="secondary-button" onClick={onScan}>
                <RefreshCw size={16} /> 重新扫描
              </button>
            )}
            <button
              className="primary-button"
              onClick={scanResult ? onBackup : onScan}
              disabled={
                scanning ||
                sources.length === 0 ||
                (Boolean(scanResult) && targets.length === 0)
              }
            >
              {scanResult ? (
                <>
                  <ShieldCheck size={17} /> 开始备份并校验
                </>
              ) : (
                <>
                  <ScanSearch size={17} /> 扫描并查重
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function RunProgress({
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
  kind: "scan" | "backup";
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
          <LoaderCircle size={25} className="spin" />
        </div>
        <div className="run-copy">
          <div className="eyebrow">{kind === "scan" ? "ANALYZING" : "TRANSFERRING"}</div>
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
              <CircleStop size={15} /> 取消
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function BackupResultCard({
  result,
  english,
  onOpenReport,
  onReset
}: {
  result: BackupSummary;
  english: boolean;
  onOpenReport: (path: string) => void;
  onReset: () => void;
}) {
  const language = useUiLanguage();
  const verified = result.destinations.reduce(
    (sum, destination) => sum + destination.verifiedFiles,
    0
  );
  const copied = result.destinations.reduce(
    (sum, destination) => sum + destination.copiedBytes,
    0
  );
  const added = result.destinations.reduce(
    (sum, destination) => sum + destination.addedFiles,
    0
  );
  const modified = result.destinations.reduce(
    (sum, destination) => sum + destination.modifiedFiles,
    0
  );
  const reused = result.destinations.reduce(
    (sum, destination) => sum + destination.reusedFiles,
    0
  );
  const removedCandidates = result.destinations.reduce(
    (sum, destination) => sum + destination.deletedCandidates,
    0
  );
  const verificationEnabled = result.verifyAfterCopy;
  return (
    <section className={`backup-result ${result.status}`}>
      <div className="result-banner">
        <div className="result-seal">
          {result.status === "completed" ? (
            <ShieldCheck size={29} />
          ) : (
            <AlertTriangle size={29} />
          )}
        </div>
        <div>
          <div className="eyebrow">BACKUP REPORT</div>
          <h2>
            {result.status !== "completed"
              ? "备份完成，请检查冲突"
              : verificationEnabled
                ? "备份完整，校验通过"
                : "备份完成，未启用内容校验"}
          </h2>
          <p>
            {formatCount(language, "targets", result.destinationCount)} ·{" "}
            {formatBytes(copied, language)} · {formatCount(language, "verifiedFiles", verified)} ·{" "}
            {formatCount(language, "addedFiles", added)} ·{" "}
            {formatCount(language, "modifiedFiles", modified)} ·{" "}
            {formatCount(language, "reusedFiles", reused)} ·{" "}
            {formatCount(language, "deletedCandidates", removedCandidates)} ·{" "}
            {formatDuration(result.elapsedMs, language)}
          </p>
        </div>
      </div>
      <div className="destination-results">
        {result.destinations.map((destination) => (
          <div className="destination-result-row" key={destination.root}>
            <div className={`path-icon ${destination.transport}`}>
              {destination.transport === "network" ? (
                <Network size={18} />
              ) : (
                <HardDrive size={18} />
              )}
            </div>
            <div>
              <strong>{basename(destination.root)}</strong>
              <span dir="ltr" title={destination.jobRoot}>{shortPath(destination.jobRoot, 72)}</span>
              <small>{translateUiText("快照", language)} · <span dir="ltr">{destination.snapshotId}</span></small>
            </div>
            <div className="destination-metrics">
              <span>
                {formatCount(language, "addedFiles", destination.addedFiles)} ·{" "}
                {formatCount(language, "modifiedFiles", destination.modifiedFiles)}
              </span>
              <span>
                {formatCount(language, "reusedFiles", destination.reusedFiles)}
                {destination.hardlinkFiles > 0
                  ? ` · ${formatCount(language, "hardLinks", destination.hardlinkFiles)}`
                  : ""}
              </span>
              <span>
                {formatCount(language, "deletedCandidates", destination.deletedCandidates)}
              </span>
              <span>
                {formatCount(language, "verifiedFiles", destination.verifiedFiles)}
              </span>
              <span>{formatSpeed(destination.averageSpeedBytesPerSecond, language)}</span>
            </div>
            <span
              className={`destination-status ${
                destination.conflictFiles + destination.failedFiles === 0
                  ? "ok"
                  : "warn"
              }`}
            >
              {destination.conflictFiles + destination.failedFiles === 0
                ? "完成"
                : formatCount(
                    language,
                    "reviewItems",
                    destination.conflictFiles + destination.failedFiles
                  )}
            </span>
          </div>
        ))}
      </div>
      <div className="report-actions">
        <div>
          <FileText size={17} />
          <span>
            完整的 HTML、PDF、Excel、JSON 和 CSV 报告已保存到每个目标的{" "}
            <code>.lattice-reports</code>
            目录。
          </span>
        </div>
        <div>
          {result.artifacts[0] && (
            <>
              <button
                className="secondary-button"
                onClick={() => onOpenReport(result.artifacts[0].htmlPath)}
              >
                <FileText size={16} /> HTML
              </button>
              <button
                className="secondary-button"
                onClick={() => onOpenReport(result.artifacts[0].pdfPath)}
              >
                PDF
              </button>
              <button
                className="secondary-button"
                onClick={() => onOpenReport(result.artifacts[0].xlsxPath)}
              >
                Excel
              </button>
            </>
          )}
          {result.destinations[0] && (
            <button
              className="secondary-button"
              onClick={() => onOpenReport(result.destinations[0].snapshotManifestPath)}
            >
              <Layers3 size={16} /> {english ? "Snapshot manifest" : "快照清单"}
            </button>
          )}
          <button className="primary-button compact" onClick={onReset}>
            新建下一个任务 <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}

function DuplicateDialog({
  scanResult,
  onClose,
  onScan
}: {
  scanResult: ScanSummary;
  onClose: () => void;
  onScan: () => void;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal duplicate-dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="关闭">
          <X size={18} />
        </button>
        <DuplicateAnalysis scanResult={scanResult} onScan={onScan} />
      </section>
    </div>
  );
}

function DuplicateAnalysis({
  scanResult,
  onScan
}: {
  scanResult: ScanSummary | null;
  onScan: () => void;
}) {
  const language = useUiLanguage();
  if (!scanResult) {
    return (
      <section className="panel large-empty">
        <div className="empty-icon-large">
          <Layers3 size={32} />
        </div>
        <h2>先运行一次内容扫描</h2>
        <p>查重不会只看文件名，而是先按大小分组，再比较完整内容指纹。</p>
        <button className="primary-button" onClick={onScan}>
          前往扫描 <ArrowRight size={16} />
        </button>
      </section>
    );
  }

  return (
    <div className="duplicate-stack">
      <section className="duplicate-hero panel">
        <div>
          <div className="eyebrow">CONTENT FINGERPRINT</div>
          <h2>
            {scanResult.duplicateCount > 0
              ? formatCount(language, "duplicateFiles", scanResult.duplicateCount)
              : "没有发现内容完全相同的文件"}
          </h2>
          <p>
            共分析 {formatCount(language, "files", scanResult.fileCount)}，
            {formatBytes(scanResult.duplicateBytes, language)} 内容重复。
          </p>
        </div>
        <div className="duplicate-ring">
          <strong>{formatNumberForLocale(scanResult.duplicateCount, language)}</strong>
          <span>DUPLICATES</span>
        </div>
      </section>

      {scanResult.duplicateGroups.length > 0 && (
        <div className="duplicate-list">
          {scanResult.duplicateGroups.map((group, index) => (
            <section className="panel duplicate-card" key={`${group.hash}-${index}`}>
              <div className="duplicate-card-head">
                <div>
                  <span className="group-label">GROUP {String(index + 1).padStart(2, "0")}</span>
                  <strong>
                    {formatCount(language, "identicalFiles", group.duplicates.length + 1)} · {formatBytes(group.size, language)}
                  </strong>
                </div>
                <span className="reclaim-tag">
                  可节省 {formatBytes(group.reclaimableBytes, language)}
                </span>
              </div>
              <div className="fingerprint">
                <span>{scanResult.hashAlgorithm}</span>
                <code dir="ltr">{group.hash}</code>
              </div>
              <div className="duplicate-files">
                <div className="duplicate-file kept">
                  <div className="file-state">
                    <Check size={14} /> 保留
                  </div>
                  <span title={group.keptPath}>{shortPath(group.keptPath, 94)}</span>
                </div>
                {group.duplicates.map((duplicate) => (
                  <div className="duplicate-file" key={duplicate.path}>
                    <div className="file-state">重复</div>
                    <span title={duplicate.path}>{shortPath(duplicate.path, 94)}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {scanResult.duplicateGroups.length < scanResult.duplicateCount && (
        <p className="muted page-footnote">
          界面最多预览 50 组重复内容，完整记录会在备份报告中提供。
        </p>
      )}
    </div>
  );
}

function HistoryView({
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

function remoteProtocolLabel(protocol: RemoteProtocol, english: boolean): string {
  switch (protocol) {
    case "sftp":
      return "SFTP";
    case "ftpsExplicit":
      return english ? "FTPS · explicit TLS" : "FTPS · 显式 TLS";
    case "ftpsImplicit":
      return english ? "FTPS · implicit TLS" : "FTPS · 隐式 TLS";
    default:
      return english ? "FTP · unencrypted" : "FTP · 不加密";
  }
}

function remoteDefaultPort(protocol: RemoteProtocol): number {
  if (protocol === "sftp") return 22;
  if (protocol === "ftpsImplicit") return 990;
  return 21;
}

function RemoteTransferView({
  profiles,
  runningJobId,
  progress,
  result,
  english,
  onProfilesChange,
  onTest,
  onRun,
  onCancel
}: {
  profiles: RemoteProfile[];
  runningJobId: string | null;
  progress: RemoteTransferProgress | null;
  result: RemoteTransferSummary | null;
  english: boolean;
  onProfilesChange: (profiles: RemoteProfile[]) => void;
  onTest: (profile: RemoteProfile) => Promise<RemoteConnectionInfo>;
  onRun: (
    profile: RemoteProfile,
    sources: string[],
    remoteFolder: string,
    verify: boolean,
    overwrite: boolean,
    hashAlgorithm: HashAlgorithm
  ) => Promise<RemoteTransferSummary>;
  onCancel: () => Promise<void>;
}) {
  const language = useUiLanguage();
  const [editing, setEditing] = useState<{ profile: RemoteProfile; isNew: boolean } | null>(null);
  const [uploading, setUploading] = useState<RemoteProfile | null>(null);
  const [connectionStates, setConnectionStates] = useState<
    Record<string, RemoteConnectionInfo | string>
  >({});

  function updateProfile(profile: RemoteProfile) {
    onProfilesChange(
      profiles.some((item) => item.id === profile.id)
        ? profiles.map((item) => (item.id === profile.id ? profile : item))
        : [profile, ...profiles]
    );
  }

  return (
    <div className="remote-stack">
      <section className="panel remote-intro">
        <div>
          <div className="eyebrow">ISOLATED TRANSFER LAYER</div>
          <h2>{english ? "Native remote uploads" : "独立原生远程传输层"}</h2>
          <p>
            {english
              ? "SFTP, explicit FTPS, implicit FTPS, and plain FTP use their own upload engine. Files are uploaded to a remote temporary name, read back, verified, then renamed."
              : "SFTP、显式 FTPS、隐式 FTPS 和普通 FTP 使用独立上传引擎。文件先写入远端临时名称，回读校验后再重命名。"}
          </p>
        </div>
        <button
          className="primary-button"
          onClick={() =>
            setEditing({
              isNew: true,
              profile: {
                id: crypto.randomUUID(),
                name: english ? `Remote ${profiles.length + 1}` : `远程目标 ${profiles.length + 1}`,
                protocol: "sftp",
                host: "",
                port: 22,
                username: "",
                remoteRoot: "/",
                acceptInvalidCertificates: false,
                hostKeyFingerprint: null
              }
            })
          }
        >
          <Plus size={16} /> {english ? "New remote" : "新建远程目标"}
        </button>
      </section>

      <section className="remote-warning">
        <ShieldCheck size={17} />
        <span>
          {english
            ? "Passwords are stored only in the operating system credential vault. They are never written to application settings, task templates, or logs."
            : "密码只保存到操作系统凭据库，不会写入应用设置、任务模板或日志。"}
        </span>
      </section>

      {profiles.length === 0 ? (
        <section className="panel large-empty remote-empty">
          <div className="empty-icon-large">
            <UploadCloud size={32} />
          </div>
          <h2>{english ? "No native remote targets" : "还没有原生远程目标"}</h2>
          <p>
            {english
              ? "Add an SFTP server first, then FTPS for encrypted compatibility, and use plain FTP only on trusted local networks."
              : "建议先添加 SFTP；需要兼容旧服务器时再使用 FTPS；普通 FTP 仅用于可信局域网。"}
          </p>
        </section>
      ) : (
        <div className="remote-profile-list">
          {profiles.map((profile) => {
            const state = connectionStates[profile.id];
            const insecure = profile.protocol === "ftp";
            return (
              <section className="panel remote-profile-card" key={profile.id}>
                <div className="remote-profile-head">
                  <div className={`remote-protocol-icon ${insecure ? "insecure" : ""}`}>
                    {profile.protocol === "sftp" ? (
                      <Terminal size={21} />
                    ) : (
                      <Network size={21} />
                    )}
                  </div>
                  <div>
                    <div className="remote-profile-title">
                      <h3>{profile.name}</h3>
                      <span className={`remote-protocol-tag ${insecure ? "insecure" : ""}`}>
                        {remoteProtocolLabel(profile.protocol, english)}
                      </span>
                    </div>
                    <p>
                      {profile.username}@{profile.host}:{profile.port}
                    </p>
                    <code dir="ltr">{profile.remoteRoot}</code>
                  </div>
                  <span className={`remote-security ${insecure ? "insecure" : ""}`}>
                    {insecure
                      ? english
                        ? "INSECURE"
                        : "不安全"
                      : english
                        ? "ENCRYPTED"
                        : "已加密"}
                  </span>
                </div>

                {typeof state === "string" ? (
                  <div className="dialog-error">{state}</div>
                ) : state ? (
                  <div className="remote-test-result">
                    <CheckCircle2 size={15} />
                    <span>
                      {english
                        ? "Connection, authentication, and remote directory check succeeded"
                        : state.message}
                    </span>
                    <code dir="ltr">
                      {state.security}
                      {state.hostKeyFingerprint ? ` · ${state.hostKeyFingerprint}` : ""}
                    </code>
                  </div>
                ) : null}

                {profile.protocol === "sftp" && !profile.hostKeyFingerprint && (
                  <div className="remote-warning inline">
                    <AlertTriangle size={16} />
                    <span>
                      {english
                        ? "SSH host key is not pinned. Run a connection test, then save the returned SHA-256 fingerprint for production use."
                        : "尚未固定 SSH 主机指纹。建议先测试连接，再把返回的 SHA-256 指纹保存到配置中。"}
                    </span>
                  </div>
                )}
                {(profile.protocol === "ftpsExplicit" ||
                  profile.protocol === "ftpsImplicit") &&
                  profile.acceptInvalidCertificates && (
                  <div className="remote-warning inline danger">
                    <AlertTriangle size={16} />
                    <span>
                      {english
                        ? "Invalid FTPS certificates are accepted for this profile. Use only with local or explicitly trusted test servers."
                        : "此配置接受无效 FTPS 证书，仅应连接本地或明确信任的测试服务器。"}
                    </span>
                  </div>
                )}

                <div className="remote-profile-actions">
                  <button
                    className="primary-button compact"
                    disabled={Boolean(runningJobId)}
                    onClick={() =>
                      setUploading(profile)
                    }
                  >
                    <UploadCloud size={16} /> {english ? "Upload" : "上传文件"}
                  </button>
                  <button
                    className="secondary-button"
                    disabled={Boolean(runningJobId)}
                    onClick={async () => {
                      setConnectionStates((states) => ({
                        ...states,
                        [profile.id]: english ? "Testing connection…" : "正在测试连接…"
                      }));
                      try {
                        const info = await onTest(profile);
                        setConnectionStates((states) => ({
                          ...states,
                          [profile.id]: info
                        }));
                      } catch (error) {
                        setConnectionStates((states) => ({
                          ...states,
                          [profile.id]: String(error)
                        }));
                      }
                    }}
                  >
                    <RefreshCw size={15} /> {english ? "Test" : "测试连接"}
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => setEditing({ profile, isNew: false })}
                  >
                    <Pencil size={15} /> {english ? "Edit" : "编辑"}
                  </button>
                  <button
                    className="text-button danger-text"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          english
                            ? `Delete remote target "${profile.name}"?`
                            : `确定删除远程目标「${profile.name}」？`
                        )
                      ) {
                        return;
                      }
                      await invoke("delete_remote_credential", {
                        profileId: profile.id
                      }).catch(() => undefined);
                      onProfilesChange(profiles.filter((item) => item.id !== profile.id));
                    }}
                  >
                    <Trash2 size={15} /> {english ? "Delete" : "删除"}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {runningJobId && progress && (
        <section className="panel remote-progress-card">
          <div className="remote-progress-head">
            <div>
              <div className="eyebrow">REMOTE TRANSFER</div>
              <h3>{localizedRemoteProgressMessage(progress, language)}</h3>
              <p>
                {formatNumberForLocale(progress.processedFiles, language)} /{" "}
                {formatCount(language, "files", progress.totalFiles)} ·{" "}
                {formatBytes(progress.transferredBytes, language)} / {formatBytes(progress.totalBytes, language)} ·{" "}
                {formatSpeed(progress.speedBytesPerSecond, language)}
              </p>
            </div>
            <button className="cancel-button" onClick={() => void onCancel()}>
              <CircleStop size={15} /> {english ? "Cancel" : "取消"}
            </button>
          </div>
          <div className="progress-track">
            <span
              style={{
                width: `${
                  progress.totalBytes > 0
                    ? Math.min(100, (progress.transferredBytes * 100) / progress.totalBytes)
                    : progress.totalFiles > 0
                      ? Math.min(100, (progress.processedFiles * 100) / progress.totalFiles)
                      : 0
                }%`
              }}
            />
          </div>
          <code dir="ltr">{progress.remotePath || progress.currentFile || "…"}</code>
        </section>
      )}

      {result && (
        <section className="panel remote-result-card">
          <div className="remote-result-head">
            <div>
              <div className="eyebrow">REMOTE RESULT</div>
              <h3>{result.failedFiles === 0 ? (english ? "Upload complete" : "远程上传完成") : english ? "Completed with failures" : "上传完成，但存在失败"}</h3>
              <p>
                {result.protocol} · {result.host} · {formatCount(language, "files", result.totalFiles)} ·{" "}
                {formatBytes(result.totalBytes, language)} · {formatDuration(result.elapsedMs, language)}
              </p>
            </div>
            <code dir="ltr">{result.remoteJobRoot}</code>
          </div>
          <div className="remote-result-stats">
            <div><span>{english ? "Uploaded" : "已上传"}</span><strong>{formatNumberForLocale(result.uploadedFiles, language)}</strong></div>
            <div><span>{english ? "Resumed" : "断点续传"}</span><strong>{formatNumberForLocale(result.resumedFiles, language)}</strong></div>
            <div><span>{english ? "Reused" : "已存在复用"}</span><strong>{formatNumberForLocale(result.reusedFiles, language)}</strong></div>
            <div><span>{english ? "Verified" : "回读校验"}</span><strong>{formatNumberForLocale(result.verifiedFiles, language)}</strong></div>
            <div><span>{english ? "Failed" : "失败"}</span><strong className={result.failedFiles ? "history-warning-value" : ""}>{formatNumberForLocale(result.failedFiles, language)}</strong></div>
          </div>
          <div className="remote-file-results">
            {result.files.map((file) => (
              <div className="remote-file-row" key={`${file.remotePath}:${file.sourcePath}`}>
                <span className={`remote-file-status ${file.status}`}>{file.status}</span>
                <div>
                  <strong>{basename(file.sourcePath)}</strong>
                  <code dir="ltr">{shortPath(file.remotePath, 90)}</code>
                  {file.error && <small>{file.error}</small>}
                </div>
                <span>{formatBytes(file.size, language)}</span>
                <span>{file.resumedBytes > 0 ? `${formatBytes(file.resumedBytes, language)} resumed` : file.verified ? "verified" : ""}</span>
              </div>
            ))}
          </div>
          {result.warnings.map((warning) => (
            <div className="remote-warning inline" key={warning}>
              <AlertTriangle size={16} />
              <span>
                {english && warning.includes("普通 FTP")
                  ? "Plain FTP does not encrypt credentials or file content. Use it only on a trusted local network."
                  : warning}
              </span>
            </div>
          ))}
        </section>
      )}

      {editing && (
        <RemoteProfileDialog
          initial={editing.profile}
          isNew={editing.isNew}
          english={english}
          onClose={() => setEditing(null)}
          onSave={async (profile, password) => {
            if (password) {
              await invoke("save_remote_credential", {
                profileId: profile.id,
                password
              });
            } else if (editing.isNew) {
              throw new Error(english ? "A password is required." : "请输入密码。");
            }
            updateProfile(profile);
            setEditing(null);
          }}
        />
      )}

      {uploading && (
        <RemoteUploadDialog
          profile={uploading}
          english={english}
          onClose={() => setUploading(null)}
          onStart={async (sources, remoteFolder, verify, overwrite, hashAlgorithm) => {
            setUploading(null);
            await onRun(
              uploading,
              sources,
              remoteFolder,
              verify,
              overwrite,
              hashAlgorithm
            );
          }}
        />
      )}
    </div>
  );
}

function RemoteProfileDialog({
  initial,
  isNew,
  english,
  onClose,
  onSave
}: {
  initial: RemoteProfile;
  isNew: boolean;
  english: boolean;
  onClose: () => void;
  onSave: (profile: RemoteProfile, password: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<RemoteProfile>({ ...initial });
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const valid =
    draft.name.trim().length > 0 &&
    draft.host.trim().length > 0 &&
    draft.username.trim().length > 0;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal remote-profile-dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="modal-icon"><Network size={26} /></div>
        <div className="eyebrow">REMOTE PROFILE</div>
        <h2>{isNew ? (english ? "New remote target" : "新建远程目标") : english ? "Edit remote target" : "编辑远程目标"}</h2>
        <p>
          {english
            ? "Connection details stay in app settings. The password is stored only in the system credential vault."
            : "连接信息保存在应用设置中；密码只写入系统凭据库。"}
        </p>

        <div className="remote-form-grid">
          <label>
            <span>{english ? "Name" : "名称"}</span>
            <input
              autoFocus
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label>
            <span>{english ? "Protocol" : "协议"}</span>
            <select
              value={draft.protocol}
              onChange={(event) => {
                const protocol = event.target.value as RemoteProtocol;
                setDraft({ ...draft, protocol, port: remoteDefaultPort(protocol) });
              }}
            >
              <option value="sftp">SFTP</option>
              <option value="ftpsExplicit">{english ? "FTPS · explicit TLS" : "FTPS · 显式 TLS"}</option>
              <option value="ftpsImplicit">{english ? "FTPS · implicit TLS" : "FTPS · 隐式 TLS"}</option>
              <option value="ftp">{english ? "FTP · unencrypted" : "FTP · 不加密"}</option>
            </select>
          </label>
          <label className="remote-span-two">
            <span>{english ? "Server" : "服务器地址"}</span>
            <input
              dir="ltr"
              value={draft.host}
              placeholder="server.example.com"
              onChange={(event) => setDraft({ ...draft, host: event.target.value })}
            />
          </label>
          <label>
            <span>{english ? "Port" : "端口"}</span>
            <input
              dir="ltr"
              type="number"
              min={1}
              max={65535}
              value={draft.port}
              onChange={(event) =>
                setDraft({ ...draft, port: Number(event.target.value) })
              }
            />
          </label>
          <label>
            <span>{english ? "Username" : "用户名"}</span>
            <input
              dir="ltr"
              value={draft.username}
              autoComplete="username"
              onChange={(event) => setDraft({ ...draft, username: event.target.value })}
            />
          </label>
          <label className="remote-span-two">
            <span>{english ? "Remote root" : "远端根目录"}</span>
            <input
              dir="ltr"
              value={draft.remoteRoot}
              placeholder="/Backups/Lattice"
              onChange={(event) => setDraft({ ...draft, remoteRoot: event.target.value })}
            />
          </label>
          <label className="remote-span-two">
            <span>{english ? "Password" : "密码"}</span>
            <input
              type="password"
              value={password}
              autoComplete="new-password"
              placeholder={
                isNew
                  ? english
                    ? "Required; stored in the system credential vault"
                    : "必填；仅保存到系统凭据库"
                  : english
                    ? "Leave empty to keep the stored credential"
                    : "留空则沿用系统凭据库中的密码"
              }
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {draft.protocol === "sftp" && (
            <label className="remote-span-two">
              <span>{english ? "Expected SHA-256 host key" : "预期 SHA-256 主机指纹"}</span>
              <input
                dir="ltr"
                value={draft.hostKeyFingerprint ?? ""}
                placeholder="SHA256:…"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    hostKeyFingerprint: event.target.value.trim() || null
                  })
                }
              />
              <small>
                {english
                  ? "Recommended for production. Leave empty only when you have another trust mechanism."
                  : "生产环境建议填写。仅在已有其他信任机制时留空。"}
              </small>
            </label>
          )}
          {(draft.protocol === "ftpsExplicit" ||
            draft.protocol === "ftpsImplicit") && (
            <label className="remote-checkbox remote-span-two">
              <input
                type="checkbox"
                checked={draft.acceptInvalidCertificates}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    acceptInvalidCertificates: event.target.checked
                  })
                }
              />
              <span>
                {english
                  ? "Accept invalid FTPS certificate (local/self-signed test servers only)"
                  : "接受无效 FTPS 证书（仅用于本地或自签名测试服务器）"}
              </span>
            </label>
          )}
        </div>

        {draft.protocol === "ftp" && (
          <div className="remote-warning inline danger">
            <AlertTriangle size={17} />
            <span>
              {english
                ? "Plain FTP sends credentials and file data without encryption. Use it only on a trusted local network."
                : "普通 FTP 不加密用户名、密码和文件内容。仅建议用于可信局域网。"}
            </span>
          </div>
        )}
        {error && <div className="dialog-error">{error}</div>}
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose}>
            {english ? "Cancel" : "取消"}
          </button>
          <button
            className="primary-button"
            disabled={!valid || saving}
            onClick={async () => {
              setSaving(true);
              setError("");
              try {
                await onSave(
                  {
                    ...draft,
                    name: draft.name.trim(),
                    host: draft.host.trim(),
                    username: draft.username.trim(),
                    remoteRoot: draft.remoteRoot.trim() || "/"
                  },
                  password
                );
              } catch (saveError) {
                setError(String(saveError));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
            {english ? "Save and store credential" : "保存并写入系统凭据库"}
          </button>
        </div>
      </section>
    </div>
  );
}

function RemoteUploadDialog({
  profile,
  english,
  onClose,
  onStart
}: {
  profile: RemoteProfile;
  english: boolean;
  onClose: () => void;
  onStart: (
    sources: string[],
    remoteFolder: string,
    verify: boolean,
    overwrite: boolean,
    hashAlgorithm: HashAlgorithm
  ) => Promise<void>;
}) {
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}-${String(now.getMinutes()).padStart(2, "0")}-${String(now.getSeconds()).padStart(2, "0")}`;
  const [sources, setSources] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [remoteFolder, setRemoteFolder] = useState(`Lattice Remote ${stamp}`);
  const [verify, setVerify] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [hashAlgorithm, setHashAlgorithm] = useState<HashAlgorithm>("sha256");
  const [starting, setStarting] = useState(false);

  async function chooseSources() {
    const picked = await open({
      directory: true,
      multiple: true,
      title: english ? "Select folders to upload" : "选择要上传的目录"
    });
    if (!picked) return;
    const values = Array.isArray(picked) ? picked : [picked];
    setSources((items) => uniquePaths([...items, ...values]));
  }

  function addManual() {
    const value = manual.trim();
    if (!value) return;
    setSources((items) => uniquePaths([...items, value]));
    setManual("");
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal remote-upload-dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="modal-icon"><UploadCloud size={26} /></div>
        <div className="eyebrow">REMOTE UPLOAD</div>
        <h2>{english ? `Upload to ${profile.name}` : `上传到「${profile.name}」`}</h2>
        <p dir="ltr">
          {profile.username}@{profile.host}:{profile.port} · {profile.remoteRoot}
        </p>
        <div className="remote-source-picker">
          <div>
            <strong>{english ? "Local sources" : "本地来源"}</strong>
            <button className="secondary-button" onClick={() => void chooseSources()}>
              <FolderOpen size={15} /> {english ? "Choose folders" : "选择目录"}
            </button>
          </div>
          <div className="manual-inline">
            <input
              dir="ltr"
              value={manual}
              placeholder={
                english
                  ? "Or enter a local file or folder path"
                  : "或输入本地文件/目录路径"
              }
              onChange={(event) => setManual(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") addManual();
              }}
            />
            <button className="secondary-button" disabled={!manual.trim()} onClick={addManual}>
              {english ? "Add" : "添加"}
            </button>
          </div>
          <div className="task-path-list">
            {sources.map((source) => (
              <span key={source} title={source} dir="ltr">
                <FolderTree size={13} /> {shortPath(source, 64)}
                <button
                  aria-label="Remove"
                  onClick={() => setSources((items) => items.filter((item) => item !== source))}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
        <div className="remote-form-grid">
          <label className="remote-span-two">
            <span>{english ? "Remote task folder" : "远端任务目录"}</span>
            <input
              dir="ltr"
              value={remoteFolder}
              onChange={(event) => setRemoteFolder(event.target.value)}
            />
          </label>
          <label>
            <span>{english ? "Fingerprint" : "内容指纹"}</span>
            <select
              value={hashAlgorithm}
              onChange={(event) => setHashAlgorithm(event.target.value as HashAlgorithm)}
            >
              <option value="sha256">SHA-256</option>
              <option value="sha1">SHA-1</option>
              <option value="md5">MD5</option>
            </select>
          </label>
          <div className="remote-upload-toggles">
            <Toggle
              label={english ? "Read back and verify" : "远端回读校验"}
              checked={verify}
              onChange={setVerify}
            />
            <Toggle
              label={english ? "Overwrite existing files" : "覆盖远端同名文件"}
              checked={overwrite}
              onChange={setOverwrite}
            />
          </div>
        </div>
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose}>
            {english ? "Cancel" : "取消"}
          </button>
          <button
            className="primary-button"
            disabled={sources.length === 0 || starting}
            onClick={async () => {
              setStarting(true);
              try {
                await onStart(sources, remoteFolder, verify, overwrite, hashAlgorithm);
              } finally {
                setStarting(false);
              }
            }}
          >
            {starting ? <LoaderCircle size={16} className="spin" /> : <UploadCloud size={16} />}
            {english ? "Start upload" : "开始上传"}
          </button>
        </div>
      </section>
    </div>
  );
}

function taskScheduleText(schedule: TaskSchedule, language: UiLanguage): string {
  if (!schedule.enabled || schedule.frequency === "manual") {
    return translateMessage(language, "scheduleManual");
  }
  if (schedule.frequency === "daily") {
    return translateMessage(language, "scheduleDaily", { time: schedule.time });
  }
  return translateMessage(language, "scheduleWeekly", {
    day: formatWeekday(language, schedule.weekday),
    time: schedule.time
  });
}

function localizedScanProgressMessage(progress: ScanProgress, language: UiLanguage): string {
  const count = progress.totalFiles || progress.processedFiles;
  switch (progress.phase) {
    case "enumerating":
      return translateMessage(language, "progressScanEnumerating");
    case "hashing":
      return translateMessage(language, "progressScanHashing", { count });
    case "media":
      return translateMessage(language, "progressScanMedia", { count });
    case "grouping":
      return translateMessage(language, "progressScanGrouping");
    case "complete":
      return translateMessage(language, "progressScanComplete");
    default:
      return translateUiText(progress.message, language);
  }
}

function localizedBackupProgressMessage(
  progress: BackupProgress,
  language: UiLanguage
): string {
  switch (progress.phase) {
    case "preparing":
      return translateMessage(language, "progressBackupPreparing");
    case "copying":
      return translateMessage(language, "progressBackupCopying");
    case "complete":
      return translateMessage(language, "progressBackupComplete");
    default:
      return translateUiText(progress.message, language);
  }
}

function localizedRemoteProgressMessage(
  progress: RemoteTransferProgress,
  language: UiLanguage
): string {
  switch (progress.phase) {
    case "preparing":
      return translateMessage(language, "progressRemotePreparing");
    case "transferring":
      return translateMessage(language, "progressRemoteTransferring");
    case "complete":
      return translateMessage(language, "progressRemoteComplete");
    default:
      return translateUiText(progress.message, language);
  }
}

function TaskCenterView({
  templates,
  runningTaskIds,
  busy,
  english,
  onSave,
  onDelete,
  onRun,
  onToggle
}: {
  templates: BackupTaskTemplate[];
  runningTaskIds: string[];
  busy: boolean;
  english: boolean;
  onSave: (template: BackupTaskTemplate) => void;
  onDelete: (id: string) => void;
  onRun: (template: BackupTaskTemplate) => void;
  onToggle: (id: string) => void;
}) {
  const language = useUiLanguage();
  const [editing, setEditing] = useState<BackupTaskTemplate | null>(null);
  const [editingIsNew, setEditingIsNew] = useState(false);

  function createTemplate() {
    const now = new Date().toISOString();
    setEditingIsNew(true);
    setEditing({
      id: crypto.randomUUID(),
      name: translateMessage(language, "taskDefaultName", {
        count: templates.length + 1
      }),
      sources: [],
      targets: [],
      settings: { ...defaultSettings, folderName: "" },
      schedule: { ...defaultTaskSchedule },
      createdAt: now,
      updatedAt: now
    });
  }

  return (
    <div className="task-center">
      <div className="task-toolbar">
        <div>
          <strong>{formatCount(language, "templates", templates.length)}</strong>
          <span>
            {english
              ? "Schedules run while the app is open; a missed run is caught up once after restart."
              : "计划任务在应用运行时执行；重新打开应用会补跑一次已错过任务。"}
          </span>
        </div>
        <button className="primary-button" onClick={createTemplate}>
          <Plus size={16} /> {english ? "New task template" : "新建任务模板"}
        </button>
      </div>

      {templates.length === 0 ? (
        <section className="panel large-empty task-empty">
          <div className="empty-icon-large">
            <CalendarClock size={32} />
          </div>
          <h2>{english ? "No task templates yet" : "还没有任务模板"}</h2>
          <p>
            {english
              ? "Save source folders, target folders, and verification policies for manual or scheduled runs."
              : "保存常用源目录、目标目录和校验策略，之后可以手动执行或按计划自动执行。"}
          </p>
          <button className="primary-button" onClick={createTemplate}>
            {english ? "Create first task" : "创建第一个任务"}
          </button>
        </section>
      ) : (
        <div className="task-list">
          {templates.map((template) => {
            const running = runningTaskIds.includes(template.id);
            return (
              <section className="panel task-card" key={template.id}>
                <div className="task-card-head">
                  <div className="task-card-title">
                    <span className={`task-state ${running ? "running" : template.schedule.lastStatus ?? "idle"}`}>
                      {running ? (
                        <LoaderCircle size={15} className="spin" />
                      ) : (
                        <CalendarClock size={15} />
                      )}
                      {running
                        ? english
                          ? "Running"
                          : "执行中"
                        : template.schedule.lastStatus === "failed"
                          ? english
                            ? "Last run failed"
                            : "上次失败"
                          : template.schedule.lastStatus === "completedWithWarnings"
                            ? english
                              ? "Review required"
                              : "需要检查"
                            : template.schedule.lastStatus === "completed"
                              ? english
                                ? "Last run completed"
                                : "上次完成"
                              : english
                                ? "Ready"
                                : "待运行"}
                    </span>
                    <h3>{template.name}</h3>
                    <p>
                      {formatCount(language, "sourceFolders", template.sources.length)} →{" "}
                      {formatCount(language, "targets", template.targets.length)}
                    </p>
                  </div>
                  <div className="task-schedule-status">
                    <strong>{taskScheduleText(template.schedule, language)}</strong>
                    <span>
                      {template.schedule.enabled && template.schedule.nextRunAt
                        ? `${english ? "Next" : "下次"} ${formatDate(template.schedule.nextRunAt, language)}`
                        : english
                          ? "Waiting for manual run"
                          : "等待手动执行"}
                    </span>
                  </div>
                </div>

                <div className="task-card-details">
                  <div>
                    <span>{english ? "Content fingerprint" : "内容指纹"}</span>
                    <strong>{hashAlgorithmLabels[template.settings.hashAlgorithm]}</strong>
                  </div>
                  <div>
                    <span>{english ? "Read-back verification" : "复制后校验"}</span>
                    <strong>
                      {template.settings.verifyAfterCopy
                        ? english
                          ? "Enabled"
                          : "已启用"
                        : english
                          ? "Disabled"
                          : "已关闭"}
                    </strong>
                  </div>
                  <div>
                    <span>{english ? "Video stills" : "视频静帧"}</span>
                    <strong>
                      {template.settings.mediaFrameCount === 1
                        ? translateUiText("单帧", language)
                        : translateMessage(language, "frameSequence", {
                            count: template.settings.mediaFrameCount
                          })}
                    </strong>
                  </div>
                  <div>
                    <span>{english ? "Report language" : "报告语言"}</span>
                    <strong>{reportLanguageLabels[template.settings.reportLanguage]}</strong>
                  </div>
                  <div>
                    <span>{english ? "Snapshot retention" : "快照保留"}</span>
                    <strong>
                      {template.settings.retentionEnabled
                        ? formatCount(
                            language,
                            "snapshotCopies",
                            template.settings.retentionKeepSnapshots
                          )
                        : translateUiText("全部保留", language)}
                    </strong>
                  </div>
                </div>

                <div className="task-paths">
                  {template.sources.map((path) => (
                    <span key={`source:${path}`} title={path} dir="ltr">
                      <FolderTree size={13} /> {english ? "Source" : "源"} · {shortPath(path, 50)}
                    </span>
                  ))}
                  {template.targets.map((path) => (
                    <span key={`target:${path}`} title={path} dir="ltr">
                      <HardDrive size={13} /> {english ? "Target" : "目标"} · {shortPath(path, 50)}
                    </span>
                  ))}
                </div>

                {template.schedule.lastError && (
                  <div className="dialog-error task-error">{template.schedule.lastError}</div>
                )}

                <div className="task-card-actions">
                  <button
                    className="primary-button compact"
                    onClick={() => onRun(template)}
                    disabled={busy || running}
                  >
                    {running ? <LoaderCircle size={15} className="spin" /> : <Play size={15} />}
                    {running ? (english ? "Running" : "执行中") : english ? "Run now" : "立即运行"}
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => {
                      setEditingIsNew(false);
                      setEditing(template);
                    }}
                  >
                    <Pencil size={15} /> {english ? "Edit" : "编辑"}
                  </button>
                  {template.schedule.frequency !== "manual" && (
                    <button className="secondary-button" onClick={() => onToggle(template.id)}>
                      {template.schedule.enabled ? <Pause size={15} /> : <Play size={15} />}
                      {template.schedule.enabled
                        ? english
                          ? "Pause schedule"
                          : "暂停计划"
                        : english
                          ? "Enable schedule"
                          : "启用计划"}
                    </button>
                  )}
                  <button
                    className="text-button danger-text"
                    onClick={() => {
                      if (
                        window.confirm(
                          english
                            ? `Delete task template "${template.name}"?`
                            : `确定删除任务模板「${template.name}」？`
                        )
                      ) {
                        onDelete(template.id);
                      }
                    }}
                  >
                    <Trash2 size={14} /> {english ? "Delete" : "删除"}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {editing && (
        <TaskEditorDialog
          initial={editing}
          isNew={editingIsNew}
          english={english}
          onClose={() => setEditing(null)}
          onSave={(template) => {
            onSave(template);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function TaskEditorDialog({
  initial,
  isNew,
  english,
  onClose,
  onSave
}: {
  initial: BackupTaskTemplate;
  isNew: boolean;
  english: boolean;
  onClose: () => void;
  onSave: (template: BackupTaskTemplate) => void;
}) {
  const copy = english
    ? {
        close: "Close",
        newTitle: "New task template",
        editTitle: "Edit task template",
        description:
          "Save paths, verification policy, and schedule. Runs do not happen while the app is closed; one missed run is caught up after restart.",
        taskName: "Task name",
        taskNamePlaceholder: "Example: Daily media backup to NAS",
        sourceFolders: "Source folders",
        targetFolders: "Target folders",
        selectSource: "Select source folders",
        selectTarget: "Select target folders",
        sourcePlaceholder: "Enter a local, UNC, or mapped-drive path",
        targetPlaceholder: "Enter a local, UNC, NAS, or sync-folder path",
        add: "Add",
        removeSource: "Remove source folder",
        removeTarget: "Remove target folder",
        fingerprint: "Content fingerprint",
        videoStills: "Video stills",
        reportLanguage: "Report language",
        verifyAfterCopy: "Read-back verification",
        schedule: "Schedule",
        scheduleHelp:
          "Run daily or weekly; manual runs remain available when disabled.",
        daily: "Daily",
        weekly: "Weekly",
        time: "Scheduled time",
        folderPrefix: "Snapshot group name",
        folderPlaceholder: "Leave empty to use the automatic Lattice Snapshots group",
        snapshotPolicy: "Immutable snapshots and retention",
        snapshotPolicyHelp:
          "Unchanged files use same-volume hard links when possible; unsupported network targets fall back to a full copy. Old snapshots are never deleted unless retention is enabled.",
        retention: "Enable old snapshot cleanup",
        keepSnapshots: "Keep recent snapshots",
        cancel: "Cancel",
        save: "Save task template"
      }
    : {
        close: "关闭",
        newTitle: "新建任务模板",
        editTitle: "编辑任务模板",
        description:
          "保存路径、校验策略和计划时间。应用关闭期间不会执行，重新打开后会补跑一次错过任务。",
        taskName: "任务名称",
        taskNamePlaceholder: "例如：每日素材备份到 NAS",
        sourceFolders: "源目录",
        targetFolders: "目标目录",
        selectSource: "选择源目录",
        selectTarget: "选择目标目录",
        sourcePlaceholder: "输入本地、UNC 或映射盘路径",
        targetPlaceholder: "输入本地、UNC、NAS 或同步目录路径",
        add: "添加",
        removeSource: "移除源目录",
        removeTarget: "移除目标目录",
        fingerprint: "内容指纹",
        videoStills: "视频静帧",
        reportLanguage: "报告语言",
        verifyAfterCopy: "复制后校验",
        schedule: "自动计划",
        scheduleHelp: "可选每日或每周运行；关闭后仍可立即手动执行。",
        daily: "每天",
        weekly: "每周",
        time: "计划时间",
        folderPrefix: "快照组名称",
        folderPlaceholder: "留空则自动使用 Lattice Snapshots 快照组",
        snapshotPolicy: "不可变快照与保留策略",
        snapshotPolicyHelp:
          "未变化文件优先使用同卷硬链接；网络目标不支持时自动完整复制。默认不删除任何旧快照。",
        retention: "启用旧快照清理",
        keepSnapshots: "保留最近快照",
        cancel: "取消",
        save: "保存任务模板"
      };
  const language = useUiLanguage();
  const scheduleWeekdays = Array.from({ length: 7 }, (_, index) =>
    formatWeekday(language, index + 1)
  );

  const [draft, setDraft] = useState<BackupTaskTemplate>(() => ({
    ...initial,
    sources: [...initial.sources],
    targets: [...initial.targets],
    settings: { ...initial.settings },
    schedule: { ...initial.schedule }
  }));
  const [sourceInput, setSourceInput] = useState("");
  const [targetInput, setTargetInput] = useState("");

  async function browsePaths(kind: "source" | "target") {
    const picked = await open({
      directory: true,
      multiple: true,
      title: kind === "source" ? copy.selectSource : copy.selectTarget
    });
    if (!picked) return;
    const values = Array.isArray(picked) ? picked : [picked];
    if (kind === "source") {
      setDraft((current) => ({
        ...current,
        sources: uniquePaths([...current.sources, ...values])
      }));
    } else {
      setDraft((current) => ({
        ...current,
        targets: uniquePaths([...current.targets, ...values])
      }));
    }
  }

  function addManualPath(kind: "source" | "target") {
    const value = (kind === "source" ? sourceInput : targetInput).trim();
    if (!value) return;
    setDraft((current) => ({
      ...current,
      [kind === "source" ? "sources" : "targets"]: uniquePaths([
        ...(kind === "source" ? current.sources : current.targets),
        value
      ])
    }));
    if (kind === "source") setSourceInput("");
    else setTargetInput("");
  }

  function removePath(kind: "source" | "target", path: string) {
    setDraft((current) => ({
      ...current,
      [kind === "source" ? "sources" : "targets"]:
        (kind === "source" ? current.sources : current.targets).filter((item) => item !== path)
    }));
  }

  const valid =
    draft.name.trim().length > 0 &&
    draft.sources.length > 0 &&
    draft.targets.length > 0;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="modal task-editor"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label={copy.close}>
          <X size={18} />
        </button>
        <div className="modal-icon">
          <CalendarClock size={26} />
        </div>
        <div className="eyebrow">AUTOMATION TEMPLATE</div>
        <h2>{isNew ? copy.newTitle : copy.editTitle}</h2>
        <p>{copy.description}</p>

        <div className="task-form-grid">
          <label className="task-form-field span-two">
            <span>{copy.taskName}</span>
            <input
              autoFocus
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder={copy.taskNamePlaceholder}
            />
          </label>

          <div className="task-path-editor span-two">
            <div className="task-path-editor-head">
              <strong>{copy.sourceFolders}</strong>
              <button className="secondary-button" onClick={() => void browsePaths("source")}>
                <FolderOpen size={15} /> {copy.selectSource}
              </button>
            </div>
            <div className="manual-inline">
              <input
                dir="ltr"
                value={sourceInput}
                onChange={(event) => setSourceInput(event.target.value)}
                placeholder={copy.sourcePlaceholder}
              />
              <button
                className="secondary-button"
                onClick={() => addManualPath("source")}
                disabled={!sourceInput.trim()}
              >
                {copy.add}
              </button>
            </div>
            <div className="task-path-list">
              {draft.sources.map((path) => (
                <span key={path} title={path} dir="ltr">
                  <FolderTree size={13} /> {shortPath(path, 62)}
                  <button
                    onClick={() => removePath("source", path)}
                    aria-label={copy.removeSource}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="task-path-editor span-two">
            <div className="task-path-editor-head">
              <strong>{copy.targetFolders}</strong>
              <button className="secondary-button" onClick={() => void browsePaths("target")}>
                <HardDrive size={15} /> {copy.selectTarget}
              </button>
            </div>
            <div className="manual-inline">
              <input
                dir="ltr"
                value={targetInput}
                onChange={(event) => setTargetInput(event.target.value)}
                placeholder={copy.targetPlaceholder}
              />
              <button
                className="secondary-button"
                onClick={() => addManualPath("target")}
                disabled={!targetInput.trim()}
              >
                {copy.add}
              </button>
            </div>
            <div className="task-path-list">
              {draft.targets.map((path) => (
                <span key={path} title={path} dir="ltr">
                  <HardDrive size={13} /> {shortPath(path, 62)}
                  <button
                    onClick={() => removePath("target", path)}
                    aria-label={copy.removeTarget}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="task-policy span-two">
            <label>
              <span>{copy.fingerprint}</span>
              <select
                value={draft.settings.hashAlgorithm}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    settings: {
                      ...draft.settings,
                      hashAlgorithm: event.target.value as JobSettings["hashAlgorithm"]
                    }
                  })
                }
              >
                <option value="md5">{english ? "MD5 · 128-bit" : "MD5 · 128 位"}</option>
                <option value="sha1">
                  {english ? "SHA-1 · 160-bit" : "SHA-1 · 160 位"}
                </option>
                <option value="sha256">SHA-256</option>
              </select>
            </label>
            <label>
              <span>{copy.videoStills}</span>
              <select
                value={draft.settings.mediaFrameCount}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    settings: {
                      ...draft.settings,
                      mediaFrameCount: Number(event.target.value) as JobSettings["mediaFrameCount"]
                    }
                  })
                }
              >
                <option value={1}>{english ? "Single frame" : "单帧"}</option>
                <option value={5}>
                  {english ? "5-frame sequence" : "连贯 5 帧"}
                </option>
                <option value={10}>
                  {english ? "10-frame sequence" : "连贯 10 帧"}
                </option>
              </select>
            </label>
            <label>
              <span>{copy.reportLanguage}</span>
              <select
                value={draft.settings.reportLanguage}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    settings: {
                      ...draft.settings,
                      reportLanguage: event.target.value as JobSettings["reportLanguage"]
                    }
                  })
                }
              >
                {uiLanguageOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{copy.verifyAfterCopy}</span>
              <Toggle
                label=""
                ariaLabel={copy.verifyAfterCopy}
                checked={draft.settings.verifyAfterCopy}
                onChange={(value) =>
                  setDraft({
                    ...draft,
                    settings: { ...draft.settings, verifyAfterCopy: value }
                  })
                }
              />
            </label>
          </div>

          <div className="task-schedule-editor span-two">
            <div>
              <strong>{copy.schedule}</strong>
              <p>{copy.scheduleHelp}</p>
            </div>
            <Toggle
              label=""
              ariaLabel={copy.schedule}
              checked={draft.schedule.enabled}
              onChange={(value) =>
                setDraft({
                  ...draft,
                  schedule: {
                    ...draft.schedule,
                    enabled: value,
                    frequency:
                      value && draft.schedule.frequency === "manual"
                        ? "daily"
                        : draft.schedule.frequency
                  }
                })
              }
            />
            <div className="segmented task-frequency">
              {(["daily", "weekly"] as const).map((frequency) => (
                <button
                  key={frequency}
                  className={draft.schedule.frequency === frequency ? "selected" : ""}
                  disabled={!draft.schedule.enabled}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      schedule: { ...draft.schedule, frequency }
                    })
                  }
                >
                  {frequency === "daily" ? copy.daily : copy.weekly}
                </button>
              ))}
            </div>
            {draft.schedule.frequency === "weekly" && (
              <select
                value={draft.schedule.weekday}
                disabled={!draft.schedule.enabled}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    schedule: { ...draft.schedule, weekday: Number(event.target.value) }
                  })
                }
              >
                {scheduleWeekdays.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <input
              type="time"
              aria-label={copy.time}
              value={draft.schedule.time}
              disabled={!draft.schedule.enabled}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  schedule: { ...draft.schedule, time: event.target.value }
                })
              }
            />
          </div>

          <label className="task-form-field span-two">
            <span>{copy.folderPrefix}</span>
            <input
              value={draft.settings.folderName}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  settings: { ...draft.settings, folderName: event.target.value }
                })
              }
              placeholder={copy.folderPlaceholder}
            />
          </label>

          <div className="task-retention span-two">
            <div>
              <strong>{copy.snapshotPolicy}</strong>
              <p>{copy.snapshotPolicyHelp}</p>
            </div>
            <Toggle
              label=""
              ariaLabel={copy.retention}
              checked={draft.settings.retentionEnabled}
              onChange={(value) =>
                setDraft({
                  ...draft,
                  settings: { ...draft.settings, retentionEnabled: value }
                })
              }
            />
            <label>
              <span>{copy.retention}</span>
              <small>{copy.keepSnapshots}</small>
            </label>
            <input
              type="number"
              min={1}
              max={100}
              aria-label={copy.keepSnapshots}
              value={draft.settings.retentionKeepSnapshots}
              disabled={!draft.settings.retentionEnabled}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  settings: {
                    ...draft.settings,
                    retentionKeepSnapshots: Math.max(
                      1,
                      Math.min(100, Number(event.target.value) || 1)
                    )
                  }
                })
              }
            />
          </div>
        </div>

        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose}>
            {copy.cancel}
          </button>
          <button
            className="primary-button"
            disabled={!valid}
            onClick={() => onSave({ ...draft, name: draft.name.trim() })}
          >
            <Check size={16} /> {copy.save}
          </button>
        </div>
      </section>
    </div>
  );
}

function UpdateBanner({
  state,
  onInstall,
  onLater
}: {
  state: UpdateUiState;
  onInstall: () => void;
  onLater: () => void;
}) {
  const language = useUiLanguage();
  if (!state.version) return null;
  const installing = state.phase === "installing";
  const downloading = state.phase === "downloading";
  const status = installing
    ? translateMessage(language, "updateInstalling")
    : downloading
      ? translateMessage(language, "updateDownloading", {
          percent: state.progress ?? 0
        })
      : translateMessage(language, "updateAvailable", {
          version: state.version
        });
  return (
    <section className="panel update-banner">
      <div className="update-banner-icon">
        <Download size={21} />
      </div>
      <div className="update-banner-copy">
        <strong>
          {status}
        </strong>
        <span>{translateMessage(language, "updateDescription")}</span>
        {(downloading || installing) && (
          <div className="progress-track update-progress">
            <span style={{ width: `${Math.max(2, state.progress ?? 0)}%` }} />
          </div>
        )}
      </div>
      <div className="update-banner-actions">
        {!downloading && !installing && (
          <button className="secondary-button compact" onClick={onLater}>
            {translateMessage(language, "updateLater")}
          </button>
        )}
        <button
          className="primary-button compact"
          disabled={downloading || installing}
          onClick={onInstall}
        >
          <Download size={15} />
          {translateMessage(language, "updateDownloadInstall")}
        </button>
      </div>
    </section>
  );
}

function SettingsView({
  settings,
  uiPreferences,
  onUiPreferences,
  diagnosticPath,
  updateState,
  autoCheckUpdates,
  onAutoCheckUpdates,
  onCheckUpdates,
  onInstallUpdate,
  onChange,
  onOpenDiagnostics,
  onOpenDiagnosticLog,
  onExportDiagnostics
}: {
  settings: JobSettings;
  uiPreferences: UiPreferences;
  onUiPreferences: (preferences: UiPreferences) => void;
  diagnosticPath: string;
  updateState: UpdateUiState;
  autoCheckUpdates: boolean;
  onAutoCheckUpdates: (value: boolean) => void;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onChange: (settings: JobSettings) => void;
  onOpenDiagnostics: () => void;
  onOpenDiagnosticLog: () => void;
  onExportDiagnostics: () => void;
}) {
  const language = useUiLanguage();
  const updateBusy =
    updateState.phase === "checking" ||
    updateState.phase === "downloading" ||
    updateState.phase === "installing";
  const updateStatus =
    updateState.phase === "checking"
      ? translateMessage(language, "updateChecking")
      : updateState.phase === "available" && updateState.version
        ? translateMessage(language, "updateAvailable", {
            version: updateState.version
          })
        : updateState.phase === "upToDate"
          ? translateMessage(language, "updateUpToDate")
          : updateState.phase === "downloading"
            ? translateMessage(language, "updateDownloading", {
                percent: updateState.progress ?? 0
              })
            : updateState.phase === "installing"
              ? translateMessage(language, "updateInstalling")
              : updateState.phase === "notConfigured"
                ? translateMessage(language, "updateNotConfigured")
                : updateState.phase === "error"
                  ? updateState.error
                  : undefined;
  return (
    <div className="settings-grid">
      <section className="panel settings-section update-section span-two">
        <PanelHeading eyebrow="UPDATES" title={translateMessage(language, "updateTitle")} />
        <div className="update-settings-card">
          <div className="update-settings-copy">
            <span className="update-current-version">
              {translateMessage(language, "updateCurrentVersion", {
                version: updateState.currentVersion || "…"
              })}
            </span>
            <p>{translateMessage(language, "updateDescription")}</p>
            {updateStatus && (
              <strong
                className={`update-status ${
                  updateState.phase === "error" ? "error" : ""
                }`}
              >
                {updateStatus}
              </strong>
            )}
            {updateState.lastCheckedAt && (
              <small>
                {translateMessage(language, "updateLastChecked", {
                  date: formatDate(updateState.lastCheckedAt, language)
                })}
              </small>
            )}
          </div>
          <div className="update-settings-controls">
            <Toggle
              label={translateMessage(language, "updateAutomatic")}
              checked={autoCheckUpdates}
              onChange={onAutoCheckUpdates}
            />
            <small>{translateMessage(language, "updateAutomaticHelp")}</small>
            <div className="update-settings-actions">
              <button
                className="secondary-button compact"
                disabled={updateBusy || updateState.phase === "notConfigured"}
                onClick={onCheckUpdates}
              >
                <RefreshCw size={15} className={updateBusy ? "spin" : ""} />
                {translateMessage(language, "updateCheckNow")}
              </button>
              {updateState.phase === "available" && (
                <button
                  className="primary-button compact"
                  onClick={onInstallUpdate}
                >
                  <Download size={15} />
                  {translateMessage(language, "updateDownloadInstall")}
                </button>
              )}
            </div>
          </div>
        </div>
        {updateState.notes && (
          <div className="update-notes">
            <strong>{updateState.version}</strong>
            <p>{localizeUpdateNotes(updateState.notes, language)}</p>
          </div>
        )}
        {updateState.phase === "downloading" && (
          <div className="progress-track update-progress">
            <span style={{ width: `${Math.max(2, updateState.progress ?? 0)}%` }} />
          </div>
        )}
      </section>
      <section className="panel settings-section interface-section span-two">
        <PanelHeading eyebrow="INTERFACE" title="界面与语言" />
        <SettingRow
          title="界面语言"
          copy="切换应用中的菜单、状态和操作说明。"
          control={
            <div className="segmented language-options" data-no-i18n>
              {uiLanguageOptions.map((option) => (
                <button
                  key={option.value}
                  className={uiPreferences.language === option.value ? "selected" : ""}
                  onClick={() =>
                    onUiPreferences({ ...uiPreferences, language: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          }
        />
        <SettingRow
          title="视觉主题"
          copy="Lattice 使用彩色分区；终端主题使用黑底荧光绿和等宽字体。"
          control={
            <div className="segmented theme-options" data-no-i18n>
              <button
                className={uiPreferences.theme === "lattice" ? "selected" : ""}
                onClick={() => onUiPreferences({ ...uiPreferences, theme: "lattice" })}
              >
                Lattice
              </button>
              <button
                className={uiPreferences.theme === "terminal" ? "selected" : ""}
                onClick={() => onUiPreferences({ ...uiPreferences, theme: "terminal" })}
              >
                Terminal
              </button>
            </div>
          }
        />
        <SettingRow
          title="报告语言"
          copy="选择所有报告的输出语言；HTML、PDF、Excel、CSV 使用该语言，JSON 同时记录本地化元数据。"
          control={
            <div className="segmented report-language-options" data-no-i18n>
              {uiLanguageOptions.map((option) => (
                <button
                  key={option.value}
                  className={settings.reportLanguage === option.value ? "selected" : ""}
                  onClick={() =>
                    onChange({ ...settings, reportLanguage: option.value })
                  }
                >
                  {option.label}
                </button>
              ))}
            </div>
          }
        />
      </section>
      <section className="panel settings-section scanning-section">
        <PanelHeading eyebrow="SCANNING" title="扫描与查重" />
        <SettingRow
          title="包含隐藏文件"
          copy="扫描以点开头的隐藏文件和目录。"
          control={
            <Toggle
              label=""
              checked={settings.includeHidden}
              onChange={(value) => onChange({ ...settings, includeHidden: value })}
            />
          }
        />
        <SettingRow
          title="忽略 0 字节文件"
          copy="减少大量空文件造成的扫描噪声。"
          control={
            <Toggle
              label=""
              checked={settings.skipEmpty}
              onChange={(value) => onChange({ ...settings, skipEmpty: value })}
            />
          }
        />
        <SettingRow
          title="重复文件默认策略"
          copy="可在每次开始任务前单独修改。"
          control={
            <div className="segmented">
              <button
                className={settings.duplicatePolicy === "skip" ? "selected" : ""}
                onClick={() => onChange({ ...settings, duplicatePolicy: "skip" })}
              >
                跳过
              </button>
              <button
                className={settings.duplicatePolicy === "keep" ? "selected" : ""}
                onClick={() => onChange({ ...settings, duplicatePolicy: "keep" })}
              >
                保留
              </button>
            </div>
          }
        />
      </section>
      <section className="panel settings-section integrity-section">
        <PanelHeading eyebrow="INTEGRITY" title="副本校验" />
        <SettingRow
          title="复制后执行内容校验"
          copy="开启后会回读目标文件，大文件任务耗时通常接近翻倍；关闭可缩短交付时间。"
          control={
            <Toggle
              label=""
              checked={settings.verifyAfterCopy}
              onChange={(value) => onChange({ ...settings, verifyAfterCopy: value })}
            />
          }
        />
        <SettingRow
          className="hash-setting"
          icon={<Fingerprint size={20} />}
          title={
            <span className="setting-title-with-badge">
              内容指纹算法
              <span className="hash-current">
                当前 {hashAlgorithmLabels[settings.hashAlgorithm]}
              </span>
            </span>
          }
          copy="同时用于查重和复制后校验。MD5 为 128 位，SHA-1 为 160 位，SHA-256 为 256 位。"
          control={
            <div className="segmented hash-segmented">
              {(
                [
                  ["md5", "MD5"],
                  ["sha1", "SHA-1"],
                  ["sha256", "SHA-256"]
                ] as Array<[HashAlgorithm, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={settings.hashAlgorithm === value ? "selected" : ""}
                  onClick={() => onChange({ ...settings, hashAlgorithm: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />
        <SettingRow
          className="media-frame-setting"
          icon={<Film size={20} />}
          title="视频静帧模式"
          copy="可从视频有效时长内随机截取一组连贯帧，用于更直观地确认连续画面。"
          control={
            <div className="segmented frame-options">
              {([1, 5, 10] as const).map((count) => (
                <button
                  key={count}
                  className={settings.mediaFrameCount === count ? "selected" : ""}
                  onClick={() => onChange({ ...settings, mediaFrameCount: count })}
                >
                  {count === 1 ? "单帧" : `连贯 ${count} 帧`}
                </button>
              ))}
            </div>
          }
        />
        <SettingRow
          title="保留文件修改时间"
          copy="校验通过后恢复源文件的修改时间。"
          control={
            <Toggle
              label=""
              checked={settings.preserveTimestamps}
              onChange={(value) => onChange({ ...settings, preserveTimestamps: value })}
            />
          }
        />
        <div className="security-note">
          <ShieldCheck size={20} />
          <div>
            <strong>安全写入流程</strong>
            <p>
              每个文件先写入临时副本，校验一致后才改成正式文件名。目标冲突不会自动覆盖。
            </p>
          </div>
        </div>
      </section>
      <section className="panel settings-section system-section span-two">
        <PanelHeading eyebrow="SYSTEM" title="运行与报告" />
        <div className="settings-info-grid">
          <InfoTile
            icon={<Cpu size={19} />}
            title="自动硬件策略"
            copy="根据目标类型自动选择 1–3 路文件流和 1–8 MB 缓冲区。"
          />
          <InfoTile
            icon={<Network size={19} />}
            title="局域网兼容"
            copy="SMB / UNC 使用系统挂载；SFTP、FTPS、FTP 使用独立原生传输层和系统凭据库。"
          />
          <InfoTile
            icon={<FileText size={19} />}
            title="五格式报告"
            copy="每次任务生成 HTML、PDF、Excel、JSON 与 CSV；媒体报告包含静帧和音视频信息。"
          />
          <InfoTile
            icon={<ShieldCheck size={19} />}
            title="长时间传输保护"
            copy="大文件使用流式分块复制，保留断点并在异常时自动重试，不会一次性载入整个文件。"
          />
        </div>
        <div className="diagnostic-row">
          <div>
            <strong>诊断日志</strong>
            <span>{diagnosticPath || "日志位置将在应用启动后创建"}</span>
          </div>
          <div className="diagnostic-actions">
            <button className="secondary-button" onClick={onOpenDiagnosticLog}>
              <FileText size={15} /> 打开当前日志
            </button>
            <button className="secondary-button" onClick={onExportDiagnostics}>
              <Download size={15} /> 导出诊断报告
            </button>
            <button className="secondary-button" onClick={onOpenDiagnostics}>
              <FolderOpen size={15} /> 打开日志目录
            </button>
          </div>
        </div>
        <p className="diagnostic-privacy">
          诊断文件会自动隐藏本地路径、网络地址、IP 和标识。上传前请再检查一次。
        </p>
      </section>
    </div>
  );
}

function NetworkDialog({
  onClose,
  onOpen
}: {
  onClose: () => void;
  onOpen: (location: string) => Promise<void>;
}) {
  const [location, setLocation] = useState("");
  const [opening, setOpening] = useState(false);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>
          <X size={18} />
        </button>
        <div className="modal-icon">
          <Network size={26} />
        </div>
        <div className="eyebrow">NETWORK BACKUP</div>
        <h2>连接 SMB / 网络位置</h2>
        <p>
          SMB 2/3、UNC 以及系统已挂载的 AFP、NFS、WebDAV、SFTP 路径都可用于备份。登录和凭据由操作系统处理，应用不会保存密码。
        </p>
        <label className="modal-field">
          <span>服务器或共享路径</span>
          <input
            autoFocus
            dir="ltr"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="smb://192.168.1.20/Backup 或 \\NAS\Backup"
            onKeyDown={(event) => {
              if (event.key === "Enter" && location.trim()) {
                setOpening(true);
                void onOpen(location).finally(() => setOpening(false));
              }
            }}
          />
        </label>
        <div className="network-steps">
          <span><b>1</b> 打开系统网络位置并登录</span>
          <span><b>2</b> 在资源管理器或 Finder 中确认挂载</span>
          <span><b>3</b> 返回“新建备份”，将挂载目录添加为目标</span>
        </div>
        <div className="protocol-note">
          SMB / UNC 请在这里通过操作系统挂载。SFTP、FTPS 和 FTP
          已提供内建传输页面，请从左侧“远程传输”添加服务器；密码只保存到系统凭据库。
        </div>
        <div className="cloud-sync-hint">
          <strong>百度网盘、夸克、115、阿里云盘</strong>
          <span>
            若桌面客户端提供本地同步文件夹，可直接将该文件夹选为备份目标；正式 API
            直连需要各平台开放权限和 OAuth 授权。
          </span>
        </div>
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose}>
            稍后再设置
          </button>
          <button
            className="primary-button"
            disabled={!location.trim() || opening}
            onClick={() => {
              setOpening(true);
              void onOpen(location).finally(() => setOpening(false));
            }}
          >
            {opening ? <LoaderCircle size={16} className="spin" /> : <Wifi size={16} />}
            打开系统网络位置
          </button>
        </div>
      </section>
    </div>
  );
}

function ManualPathDialog({
  mode,
  onClose,
  onSubmit
}: {
  mode: "source" | "target";
  onClose: () => void;
  onSubmit: (path: string) => Promise<void>;
}) {
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (!path.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(path);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section className="modal manual-path-modal" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="关闭">
          <X size={18} />
        </button>
        <div className="modal-icon">
          <FolderTree size={26} />
        </div>
        <div className="eyebrow">DIRECT PATH</div>
        <h2>{mode === "source" ? "直接输入源路径" : "直接输入目标路径"}</h2>
        <p>
          该方式不会调用系统文件夹选择器，可避开第三方网盘 Shell 扩展导致的崩溃。适用于 UNC
          共享、映射盘和本地绝对路径。
        </p>
        <label className="modal-field">
          <span>文件夹完整路径</span>
          <input
            autoFocus
            dir="ltr"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder={mode === "target" ? "\\\\NAS\\Backup 或 Z:\\Backup" : "C:\\Files 或 \\\\NAS\\Source"}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
          />
        </label>
        {error && <div className="dialog-error">{error}</div>}
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose}>
            取消
          </button>
          <button className="primary-button" disabled={!path.trim() || busy} onClick={() => void submit()}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <FolderOpen size={16} />}
            添加路径
          </button>
        </div>
      </section>
    </div>
  );
}

function StatCard({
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

function PanelHeading({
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

function PipelineStep({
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

function HardwareRow({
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

function Toggle({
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
        aria-label={ariaLabel}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <i />
      </button>
    </label>
  );
}

function ChoiceCard({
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

function SettingRow({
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

function InfoTile({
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
