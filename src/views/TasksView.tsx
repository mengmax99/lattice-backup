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

export function taskScheduleText(schedule: TaskSchedule, language: UiLanguage): string {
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

export function TaskCenterView({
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
                  <div className="dialog-error task-error" title={template.schedule.lastError}>
                    {humanizeError(template.schedule.lastError, language)}
                  </div>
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

export function TaskEditorDialog({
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
                <option value="xxh3">XXH3-64</option>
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
