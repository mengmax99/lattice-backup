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

export function remoteProtocolLabel(protocol: RemoteProtocol, english: boolean): string {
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

export function remoteDefaultPort(protocol: RemoteProtocol): number {
  if (protocol === "sftp") return 22;
  if (protocol === "ftpsImplicit") return 990;
  return 21;
}

export function RemoteTransferView({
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
                  <div className="dialog-error">{humanizeError(state, language)}</div>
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

export function RemoteProfileDialog({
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
  const language = useUiLanguage();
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
        {error && <div className="dialog-error">{humanizeError(error, language)}</div>}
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

export function RemoteUploadDialog({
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
              <option value="xxh3">XXH3-64</option>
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
