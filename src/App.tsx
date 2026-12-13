/**
 * Application shell and feature views. File-system and transfer invariants live
 * in the Rust backend; this module owns UI state, localization, and Tauri calls.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, CheckCircle2, LoaderCircle, Plus, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  defaultUiPreferences,
  formatCount,
  installDomTranslation,
  isRtlLanguage,
  translateMessage,
  translateUiText,
  UiLanguageContext,
  type UiPreferences
} from "./i18n";
import { formatBytes } from "./lib/format";
import { humanizeError, toastError } from "./lib/errors";
import { notifyIfUnfocused } from "./lib/notify";
import {
  AUTHOR_GITEE,
  AUTHOR_HOMEPAGE,
  defaultFolderName,
  defaultSettings,
  normalizeBackupSummary,
  normalizeRemoteProfile,
  normalizeTaskTemplate,
  nextTaskRunAt,
  uniquePaths
} from "./lib/domain";
import { useUpdater } from "./lib/updater";
import { InterfaceControls, Sidebar } from "./components/shell";
const Overview = lazy(() =>
  import("./views/OverviewView").then((module) => ({ default: module.Overview }))
);
const BackupWorkspace = lazy(() =>
  import("./views/BackupView").then((module) => ({ default: module.BackupWorkspace }))
);
const DuplicateDialog = lazy(() =>
  import("./views/BackupView").then((module) => ({ default: module.DuplicateDialog }))
);
const RestoreView = lazy(() =>
  import("./views/RestoreView").then((module) => ({ default: module.RestoreView }))
);
const VerifyView = lazy(() =>
  import("./views/VerifyView").then((module) => ({ default: module.VerifyView }))
);
const HistoryView = lazy(() =>
  import("./views/HistoryView").then((module) => ({ default: module.HistoryView }))
);
const RemoteTransferView = lazy(() =>
  import("./views/RemoteView").then((module) => ({ default: module.RemoteTransferView }))
);
const TaskCenterView = lazy(() =>
  import("./views/TasksView").then((module) => ({ default: module.TaskCenterView }))
);
const SettingsView = lazy(() =>
  import("./views/SettingsView").then((module) => ({ default: module.SettingsView }))
);
const ManualPathDialog = lazy(() =>
  import("./views/SettingsView").then((module) => ({ default: module.ManualPathDialog }))
);
const NetworkDialog = lazy(() =>
  import("./views/SettingsView").then((module) => ({ default: module.NetworkDialog }))
);
const UpdateBanner = lazy(() =>
  import("./views/SettingsView").then((module) => ({ default: module.UpdateBanner }))
);

const viewFallback = (
  <div className="view-loading" aria-busy="true">
    <LoaderCircle size={22} className="spin" />
  </div>
);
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
  TaskSchedule,
  VerifyProgress,
  VerifySummary
} from "./types";


interface SavedWorkspace {
  sources: string[];
  targets: string[];
}


function loadStored<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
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
  const [restoreProgress, setRestoreProgress] = useState<RestoreProgress | null>(null);
  const [restoreResult, setRestoreResult] = useState<RestoreSummary | null>(null);
  const [restoreJobId, setRestoreJobId] = useState<string | null>(null);
  const [verifyProgress, setVerifyProgress] = useState<VerifyProgress | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerifySummary | null>(null);
  const [verifyJobId, setVerifyJobId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupPaused, setBackupPaused] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restorePaused, setRestorePaused] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyPaused, setVerifyPaused] = useState(false);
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
  const pendingAutoBackupRef = useRef(false);
  const lastProgressEventRef = useRef(0);
  const taskTemplatesRef = useRef(taskTemplates);
  const [uiPreferences, setUiPreferences] = useState<UiPreferences>(() => ({
    ...defaultUiPreferences,
    ...loadStored("lattice.uiPreferences", defaultUiPreferences)
  }));
  const [toast, setToast] = useState<{ message: string; kind: "error" | "success"; detail?: string } | null>(
    null
  );
  const [networkDialogOpen, setNetworkDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [quitPromptOpen, setQuitPromptOpen] = useState(false);
  const [manualPathMode, setManualPathMode] = useState<"source" | "target" | null>(null);
  const [diagnosticPath, setDiagnosticPath] = useState("");
  const updater = useUpdater({
    autoCheck: uiPreferences.autoCheckUpdates,
    busy:
      scanning ||
      backingUp ||
      restoring ||
      verifying ||
      remoteRunningJobId !== null ||
      runningTaskIds.length > 0,
    language: uiPreferences.language,
    onNotify: (message) => setToast({ message, kind: "success" })
  });

  useEffect(() => {
    localStorage.setItem("lattice.settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    void invoke("set_close_to_tray", { enabled: settings.closeToTray }).catch(() => undefined);
  }, [settings.closeToTray]);

  useEffect(() => {
    void invoke("set_tray_language", { language: uiPreferences.language }).catch(() => undefined);
  }, [uiPreferences.language]);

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
    const markEvent = () => {
      lastProgressEventRef.current = Date.now();
    };
    Promise.all([
      listen<ScanProgress>("scan-progress", (event) => {
        markEvent();
        setScanProgress(event.payload);
      }),
      listen<BackupProgress>("backup-progress", (event) => {
        markEvent();
        setBackupProgress(event.payload);
      }),
      listen<RestoreProgress>("restore-progress", (event) => {
        markEvent();
        setRestoreProgress(event.payload);
      }),
      listen<VerifyProgress>("verify-progress", (event) => {
        markEvent();
        setVerifyProgress(event.payload);
      }),
      listen<RemoteTransferProgress>("remote-progress", (event) => {
        markEvent();
        setRemoteProgress(event.payload);
      }),
      listen("request-quit", () => {
        setQuitPromptOpen(true);
      })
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
    if (!scanning && !backingUp && !restoring && !verifying) return;
    let active = true;
    let lastSignature = "";
    const sync = (force = false) => {
      if (!force && Date.now() - lastProgressEventRef.current < 2000) return;
      void invoke<JobProgressSnapshot>("get_job_progress")
        .then((snapshot) => {
          if (!active) return;
          const signature = JSON.stringify(snapshot);
          if (signature === lastSignature) return;
          lastSignature = signature;
          if (snapshot.scan) setScanProgress(snapshot.scan);
          if (snapshot.backup) setBackupProgress(snapshot.backup);
          setBackupPaused(snapshot.backupPaused);
          if (snapshot.restore) setRestoreProgress(snapshot.restore);
          if (restoring) setRestorePaused(snapshot.restorePaused);
          if (snapshot.verify) setVerifyProgress(snapshot.verify);
          if (verifying) setVerifyPaused(snapshot.verifyPaused);
        })
        .catch(() => undefined);
    };
    sync(true);
    const timer = window.setInterval(() => sync(), 1000);
    const onFocus = () => sync(true);
    const onVisibility = () => {
      if (!document.hidden) sync(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scanning, backingUp, restoring, verifying]);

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
      setToast({
        message: `无法打开目录选择器：${humanizeError(error, uiPreferences.language)}`,
        kind: "error",
        detail: String(error)
      });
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
      setToast({
        message: `无法添加目标目录：${humanizeError(error, uiPreferences.language)}`,
        kind: "error",
        detail: String(error)
      });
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
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function openDiagnosticLog() {
    try {
      await invoke("open_diagnostic_log");
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
          hashAlgorithm: settings.hashAlgorithm,
          excludeGlobs: settings.excludeGlobs,
          skipSystemDirs: settings.skipSystemDirs,
          maxFileSizeBytes:
            settings.maxFileSizeMb > 0
              ? Math.round(settings.maxFileSizeMb * 1024 * 1024)
              : null
        }
      });
      setScanResult(result);
      setPage("backup");
      pendingAutoBackupRef.current =
        settings.autoStartBackupAfterScan && targets.length > 0 && result.fileCount > 0;
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
          reportLogoPath: settings.reportLogoPath.trim() || null,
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
      if (settings.notificationsEnabled) {
        const language = uiPreferences.language;
        void notifyIfUnfocused(
          translateMessage(
            language,
            result.status === "completed" ? "notifyBackupComplete" : "notifyBackupWarnings"
          ),
          translateMessage(language, "notifyBody", {
            count: formatCount(language, "files", result.selectedFiles),
            size: formatBytes(result.selectedBytes, language)
          })
        );
      }
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
      setBackupProgress(null);
      if (settings.notificationsEnabled) {
        void notifyIfUnfocused(
          translateMessage(uiPreferences.language, "notifyBackupFailed"),
          humanizeError(error, uiPreferences.language)
        );
      }
    } finally {
      setBackingUp(false);
      setBackupPaused(false);
    }
  }

  useEffect(() => {
    if (!pendingAutoBackupRef.current) return;
    pendingAutoBackupRef.current = false;
    if (scanResult && !backingUp) {
      void handleBackup();
    }
  }, [scanResult]);

  async function cancelBackup() {
    if (!scanResult) return;
    try {
      await invoke("cancel_job", { sessionId: scanResult.sessionId });
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function cancelScan() {
    try {
      await invoke("cancel_scan");
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function handleRestore(request: {
    manifestPath: string;
    snapshotId: string;
    destination: string;
    backupPaths: string[] | null;
    verifyAfterCopy: boolean;
    preserveTimestamps: boolean;
  }) {
    if (restoring) return;
    const jobId = crypto.randomUUID();
    setRestoring(true);
    setRestorePaused(false);
    setRestoreJobId(jobId);
    setRestoreResult(null);
    setRestoreProgress({
      jobId,
      phase: "preparing",
      processedFiles: 0,
      totalFiles: 0,
      copiedBytes: 0,
      verifiedBytes: 0,
      totalBytes: 0,
      skippedFiles: 0,
      failedFiles: 0,
      speedBytesPerSecond: 0,
      elapsedMs: 0,
      currentFile: "",
      message: translateMessage(uiPreferences.language, "progressRestorePreparing")
    });
    try {
      const result = await invoke<RestoreSummary>("run_restore", {
        request: { jobId, ...request }
      });
      setRestoreResult(result);
      const message =
        result.status === "completed"
          ? translateMessage(uiPreferences.language, "restoreToastCompleted")
          : result.status === "cancelled"
            ? translateMessage(uiPreferences.language, "restoreToastCancelled")
            : translateMessage(uiPreferences.language, "restoreToastWarnings", {
                count: result.skippedFiles + result.failedFiles
              });
      setToast({
        message,
        kind: result.status === "completed" ? "success" : "error"
      });
      if (settings.notificationsEnabled && result.status !== "cancelled") {
        const language = uiPreferences.language;
        void notifyIfUnfocused(
          translateMessage(
            language,
            result.status === "completed" ? "notifyRestoreComplete" : "notifyRestoreWarnings"
          ),
          translateMessage(language, "notifyBody", {
            count: formatCount(language, "files", result.restoredFiles),
            size: formatBytes(result.restoredBytes, language)
          })
        );
      }
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
      setRestoreProgress(null);
      if (settings.notificationsEnabled) {
        void notifyIfUnfocused(
          translateMessage(uiPreferences.language, "notifyRestoreFailed"),
          humanizeError(error, uiPreferences.language)
        );
      }
    } finally {
      setRestoring(false);
      setRestorePaused(false);
      setRestoreJobId(null);
    }
  }

  async function cancelRestore() {
    if (!restoreJobId) return;
    try {
      await invoke("cancel_restore", { jobId: restoreJobId });
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function toggleRestorePause() {
    if (!restoreJobId) return;
    const next = !restorePaused;
    try {
      await invoke("set_restore_paused", { jobId: restoreJobId, paused: next });
      setRestorePaused(next);
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function handleVerify(request: {
    manifestPath: string;
    snapshotId: string;
    backupPaths: string[] | null;
  }) {
    if (verifying) return;
    const jobId = crypto.randomUUID();
    setVerifying(true);
    setVerifyPaused(false);
    setVerifyJobId(jobId);
    setVerifyResult(null);
    setVerifyProgress({
      jobId,
      phase: "preparing",
      processedFiles: 0,
      totalFiles: 0,
      hashedBytes: 0,
      totalBytes: 0,
      verifiedFiles: 0,
      failedFiles: 0,
      speedBytesPerSecond: 0,
      elapsedMs: 0,
      currentFile: "",
      message: translateMessage(uiPreferences.language, "progressVerifyPreparing")
    });
    try {
      const result = await invoke<VerifySummary>("run_verify", {
        request: { jobId, ...request }
      });
      setVerifyResult(result);
      const message =
        result.status === "completed"
          ? translateMessage(uiPreferences.language, "verifyToastCompleted")
          : result.status === "cancelled"
            ? translateMessage(uiPreferences.language, "verifyToastCancelled")
            : translateMessage(uiPreferences.language, "verifyToastWarnings", {
                count: result.issues.length
              });
      setToast({
        message,
        kind: result.status === "completed" ? "success" : "error"
      });
      if (settings.notificationsEnabled && result.status !== "cancelled") {
        const language = uiPreferences.language;
        void notifyIfUnfocused(
          translateMessage(
            language,
            result.status === "completed" ? "notifyVerifyComplete" : "notifyVerifyWarnings"
          ),
          translateMessage(language, "notifyBody", {
            count: formatCount(language, "files", result.checkedFiles),
            size: formatBytes(result.checkedBytes, language)
          })
        );
      }
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
      setVerifyProgress(null);
      if (settings.notificationsEnabled) {
        void notifyIfUnfocused(
          translateMessage(uiPreferences.language, "notifyVerifyFailed"),
          humanizeError(error, uiPreferences.language)
        );
      }
    } finally {
      setVerifying(false);
      setVerifyPaused(false);
      setVerifyJobId(null);
    }
  }

  async function cancelVerify() {
    if (!verifyJobId) return;
    try {
      await invoke("cancel_verify", { jobId: verifyJobId });
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function toggleVerifyPause() {
    if (!verifyJobId) return;
    const next = !verifyPaused;
    try {
      await invoke("set_verify_paused", { jobId: verifyJobId, paused: next });
      setVerifyPaused(next);
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function openAuthorPage() {
    try {
      await invoke("open_path", { path: AUTHOR_HOMEPAGE });
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
    }
  }

  async function openGiteePage() {
    try {
      await invoke("open_path", { path: AUTHOR_GITEE });
    } catch (error) {
      setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
          hashAlgorithm: template.settings.hashAlgorithm,
          excludeGlobs: template.settings.excludeGlobs,
          skipSystemDirs: template.settings.skipSystemDirs,
          maxFileSizeBytes:
            template.settings.maxFileSizeMb > 0
              ? Math.round(template.settings.maxFileSizeMb * 1024 * 1024)
              : null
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
          reportLogoPath: template.settings.reportLogoPath.trim() || null,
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
        message: english
          ? `Task failed: ${humanizeError(error, uiPreferences.language)}`
          : humanizeError(error, uiPreferences.language),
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
    restore: {
      eyebrow: "RESTORE",
      title: "恢复备份",
      subtitle: "从不可变快照清单中还原文件，保持备份内部结构，绝不覆盖已有文件。"
    },
    verify: {
      eyebrow: "VERIFY",
      title: "验证备份",
      subtitle: "按快照清单重新计算内容指纹，确认多年后的副本仍然完好。"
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
        onGitee={() => void openGiteePage()}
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
          <Suspense fallback={null}>
            {updater.state.version &&
              ["available", "downloading", "installing"].includes(updater.state.phase) && (
              <UpdateBanner
                state={updater.state}
                onInstall={() => void updater.install()}
                onLater={() => void updater.dismiss()}
              />
            )}
          </Suspense>
          <Suspense fallback={viewFallback}>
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
              onAutoStartChange={(value) =>
                setSettings((current) => ({
                  ...current,
                  autoStartBackupAfterScan: value
                }))
              }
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
          {page === "restore" && (
            <RestoreView
              historyItems={historyItems}
              progress={restoreProgress}
              result={restoreResult}
              restoring={restoring}
              paused={restorePaused}
              onStart={handleRestore}
              onCancel={cancelRestore}
              onTogglePause={toggleRestorePause}
              onOpenPath={openReport}
              onDismissResult={() => setRestoreResult(null)}
            />
          )}
          {page === "verify" && (
            <VerifyView
              historyItems={historyItems}
              progress={verifyProgress}
              result={verifyResult}
              verifying={verifying}
              paused={verifyPaused}
              onStart={handleVerify}
              onCancel={cancelVerify}
              onTogglePause={toggleVerifyPause}
              onOpenPath={openReport}
              onDismissResult={() => setVerifyResult(null)}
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
                  setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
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
                  setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
                  throw error;
                } finally {
                  setRemoteRunningJobId(null);
                }
              }}
              onCancel={async () => {
                if (!remoteRunningJobId) return;
                await invoke("cancel_remote_job", { jobId: remoteRunningJobId }).catch(
                  (error) =>
                    setToast({ ...toastError(error, uiPreferences.language), kind: "error" })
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
          </Suspense>
          {warningCount > 0 && page === "backup" && scanResult && (
            <div className="inline-note warning-note">
              <AlertTriangle size={17} />
              扫描时有 {warningCount} 个项目无法读取或已跳过，完整信息会写入备份报告。
            </div>
          )}
        </div>
      </main>
      <Suspense fallback={null}>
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
      </Suspense>
      <Suspense fallback={null}>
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
              setToast({ ...toastError(error, uiPreferences.language), kind: "error" });
            }
          }}
        />
      )}
      </Suspense>
      <Suspense fallback={null}>
      {manualPathMode && (
        <ManualPathDialog
          mode={manualPathMode}
          onClose={() => setManualPathMode(null)}
          onSubmit={addManualPath}
        />
      )}
      </Suspense>
      {quitPromptOpen && (
        <div className="modal-backdrop" onMouseDown={() => setQuitPromptOpen(false)}>
          <section className="modal quit-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-icon">
              <AlertTriangle size={26} />
            </div>
            <div className="eyebrow">EXIT</div>
            <h2>{translateMessage(uiPreferences.language, "quitWhileBusyTitle")}</h2>
            <p>{translateMessage(uiPreferences.language, "quitWhileBusyBody")}</p>
            <div className="modal-actions">
              <button className="secondary-button" onClick={() => setQuitPromptOpen(false)}>
                {translateMessage(uiPreferences.language, "quitKeepRunning")}
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  setQuitPromptOpen(false);
                  void invoke("quit_app");
                }}
              >
                {translateMessage(uiPreferences.language, "quitCancelAndExit")}
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className={`toast ${toast.kind}`}>
          {toast.kind === "success" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span title={toast.detail}>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="关闭提示">
            <X size={16} />
          </button>
        </div>
      )}
      </div>
    </UiLanguageContext.Provider>
  );
}
