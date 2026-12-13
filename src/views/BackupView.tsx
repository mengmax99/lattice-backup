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
  Filter,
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

export function BackupWorkspace({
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
  onAutoStartChange,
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
  onAutoStartChange: (value: boolean) => void;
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
  const targetFreeSpace = targetProfiles.filter(
    (profile) => profile.availableBytes !== null
  );
  const tightTargets = scanResult
    ? targetFreeSpace.filter(
        (profile) => (profile.availableBytes ?? 0) < scanResult.uniqueBytes
      )
    : [];
  const leastFreeBytes =
    targetFreeSpace.length > 0
      ? Math.min(...targetFreeSpace.map((profile) => profile.availableBytes ?? 0))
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
            <details className="advanced-filters">
              <summary>
                <Filter size={14} /> 高级筛选
                {settings.excludeGlobs.length > 0 && (
                  <span className="filter-count">{settings.excludeGlobs.length}</span>
                )}
              </summary>
              <label className="filter-field">
                <span>排除规则（每行一条，支持 * 和 ? 通配符）</span>
                <textarea
                  rows={3}
                  dir="ltr"
                  placeholder={"*.tmp\nnode_modules\n**/cache/**"}
                  value={settings.excludeGlobs.join("\n")}
                  onChange={(event) =>
                    onSettings({
                      ...settings,
                      excludeGlobs: event.target.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean)
                    })
                  }
                  disabled={scanning || backingUp}
                />
              </label>
              <div className="filter-row">
                <label className="filter-field">
                  <span>最大文件大小（MB，0 表示不限）</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.maxFileSizeMb}
                    onChange={(event) =>
                      onSettings({
                        ...settings,
                        maxFileSizeMb: Math.max(0, Number(event.target.value) || 0)
                      })
                    }
                    disabled={scanning || backingUp}
                  />
                </label>
                <Toggle
                  label="跳过系统目录"
                  checked={settings.skipSystemDirs}
                  onChange={(value) =>
                    onSettings({ ...settings, skipSystemDirs: value })
                  }
                />
              </div>
            </details>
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
            <p>查重和复制后校验共用。XXH3 速度最快，SHA-256 完整性最强，MD5 与 SHA-1 仅用于兼容旧快照。</p>
          </div>
          <div className="segmented hash-segmented">
            {(
              [
                ["md5", "MD5 · 128 位"],
                ["sha1", "SHA-1 · 160 位"],
                ["sha256", "SHA-256"],
                ["xxh3", "XXH3 · 64 位"]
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
            {leastFreeBytes !== null && (
              <div>
                <span>目标可用空间</span>
                <strong className={tightTargets.length > 0 ? "accent" : ""}>
                  {formatBytes(leastFreeBytes, language)}
                </strong>
              </div>
            )}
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
          {tightTargets.length > 0 && (
            <div className="inline-note warning-note analysis-space-warning">
              <AlertTriangle size={16} />
              <span>
                {translateUiText(
                  "目标可用空间不足：以下目标剩余空间小于预计写入量。",
                  language
                )}{" "}
                {tightTargets
                  .map(
                    (profile) =>
                      `${basename(profile.path)} (${formatBytes(
                        profile.availableBytes ?? 0,
                        language
                      )})`
                  )
                  .join(" · ")}
              </span>
            </div>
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
            <label className="auto-backup-option">
              <input
                type="checkbox"
                checked={settings.autoStartBackupAfterScan}
                onChange={(event) => onAutoStartChange(event.target.checked)}
              />
              <span>扫描完成后自动开始备份</span>
            </label>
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

export function BackupResultCard({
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

export function DuplicateDialog({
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

export function DuplicateAnalysis({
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
