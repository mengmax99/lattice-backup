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
  FileImage,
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
import { localizeUpdateNotes, useUpdater, type UpdateUiState } from "../lib/updater";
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

export function UpdateBanner({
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

export function SettingsView({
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
          title="任务完成通知"
          copy="备份、恢复或验证结束时，若窗口不在前台，就发送系统通知。"
          control={
            <Toggle
              label=""
              ariaLabel="任务完成通知"
              checked={settings.notificationsEnabled}
              onChange={(value) => onChange({ ...settings, notificationsEnabled: value })}
            />
          }
        />
        <SettingRow
          title="关闭时留在托盘"
          copy="关闭主窗口后留在系统托盘，后台计划任务继续执行；可从托盘菜单彻底退出。"
          control={
            <Toggle
              label=""
              ariaLabel="关闭时留在托盘"
              checked={settings.closeToTray}
              onChange={(value) => onChange({ ...settings, closeToTray: value })}
            />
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
        <SettingRow
          className="report-logo-setting"
          icon={<FileImage size={20} />}
          title="报告 Logo"
          copy="在 HTML 与 PDF 报告的页眉显示品牌标识；支持 PNG 与 JPG，留空时使用默认页眉。"
          control={
            <div className="logo-setting">
              <span className="logo-setting-name" dir="ltr">
                {settings.reportLogoPath ? basename(settings.reportLogoPath) : "未选择"}
              </span>
              <button
                className="secondary-button"
                onClick={async () => {
                  const selected = await open({
                    multiple: false,
                    filters: [
                      { name: "Logo image", extensions: ["png", "jpg", "jpeg"] }
                    ]
                  });
                  if (typeof selected === "string") {
                    onChange({ ...settings, reportLogoPath: selected });
                  }
                }}
              >
                选择图片
              </button>
              {settings.reportLogoPath && (
                <button
                  className="text-button"
                  onClick={() => onChange({ ...settings, reportLogoPath: "" })}
                >
                  移除
                </button>
              )}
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
          className="filter-setting"
          icon={<Filter size={20} />}
          title="排除规则"
          copy="每行一条规则，支持 * 和 ? 通配符；匹配源目录内的相对路径和文件名，例如 *.tmp、node_modules。"
          control={
            <textarea
              className="filter-textarea"
              rows={3}
              dir="ltr"
              placeholder={"*.tmp\nnode_modules"}
              value={settings.excludeGlobs.join("\n")}
              onChange={(event) =>
                onChange({
                  ...settings,
                  excludeGlobs: event.target.value
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean)
                })
              }
            />
          }
        />
        <SettingRow
          title="最大文件大小（MB）"
          copy="超过该大小的文件将被跳过；0 表示不限制。"
          control={
            <input
              className="filter-size-input"
              type="number"
              min={0}
              value={settings.maxFileSizeMb}
              onChange={(event) =>
                onChange({
                  ...settings,
                  maxFileSizeMb: Math.max(0, Number(event.target.value) || 0)
                })
              }
            />
          }
        />
        <SettingRow
          title="跳过系统目录"
          copy="自动跳过 $RECYCLE.BIN、System Volume Information、回收站等系统维护目录。"
          control={
            <Toggle
              label=""
              checked={settings.skipSystemDirs}
              onChange={(value) => onChange({ ...settings, skipSystemDirs: value })}
            />
          }
        />
        <SettingRow
          title="扫描完成后自动开始备份"
          copy="扫描分析结束后，如果已配置目标目录，将直接开始写入与校验，无需再次点击；关闭时仍由你确认后开始。"
          control={
            <Toggle
              label=""
              checked={settings.autoStartBackupAfterScan}
              onChange={(value) =>
                onChange({ ...settings, autoStartBackupAfterScan: value })
              }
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
          copy="同时用于查重和复制后校验。默认推荐 SHA-256；XXH3 适合大文件；MD5 与 SHA-1 仅用于兼容旧快照，不建议用于新备份。"
          control={
            <div className="segmented hash-segmented">
              {(
                [
                  ["md5", "MD5"],
                  ["sha1", "SHA-1"],
                  ["sha256", "SHA-256"],
                  ["xxh3", "XXH3"]
                ] as Array<[HashAlgorithm, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={settings.hashAlgorithm === value ? "selected" : ""}
                  title={
                    value === "sha256"
                      ? translateUiText("推荐算法", language)
                      : translateUiText("仅用于兼容旧快照", language)
                  }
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

export function NetworkDialog({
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
        <button className="modal-close" onClick={onClose} aria-label="关闭">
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

export function ManualPathDialog({
  mode,
  onClose,
  onSubmit
}: {
  mode: "source" | "target";
  onClose: () => void;
  onSubmit: (path: string) => Promise<void>;
}) {
  const language = useUiLanguage();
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
        {error && <div className="dialog-error">{humanizeError(error, language)}</div>}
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
