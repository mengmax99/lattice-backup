import { createContext, useContext } from "react";
import {
  formatCount,
  formatNumber,
  formatWeekday,
  localeTags,
  translateMessage,
  type UiLanguage,
  type UiMessageKey
} from "./i18n/core";

export type { UiLanguage, UiMessageKey };
export { formatCount, formatNumber, formatWeekday, localeTags, translateMessage };

export const UiLanguageContext = createContext<UiLanguage>("zh-CN");

export function useUiLanguage(): UiLanguage {
  return useContext(UiLanguageContext);
}

export type UiTheme = "lattice" | "terminal";

export interface UiPreferences {
  language: UiLanguage;
  theme: UiTheme;
  autoCheckUpdates: boolean;
}

export const defaultUiPreferences: UiPreferences = {
  language: "zh-CN",
  theme: "lattice",
  autoCheckUpdates: true
};

export const uiLanguageOptions: Array<{
  value: UiLanguage;
  label: string;
  shortLabel: string;
}> = [
  { value: "zh-CN", label: "中文", shortLabel: "中" },
  { value: "en-US", label: "English", shortLabel: "EN" },
  { value: "fr-FR", label: "Français", shortLabel: "FR" },
  { value: "ru-RU", label: "Русский", shortLabel: "RU" },
  { value: "ko-KR", label: "한국어", shortLabel: "KO" },
  { value: "ar-SA", label: "العربية", shortLabel: "AR" }
];

export function isRtlLanguage(language: UiLanguage): boolean {
  return language === "ar-SA";
}

const exactTranslations: Record<string, string> = {
  "总览": "Overview",
  "状态与快捷入口": "Status and shortcuts",
  "新建备份": "New backup",
  "扫描、复制、校验": "Scan, copy, verify",
  "查重分析": "Duplicate analysis",
  "发现重复内容": "Find duplicate content",
  "任务历史": "Task history",
  "搜索报告 ID、目标路径或快照": "Search report ID, target path, or snapshot",
  "全部": "All",
  "全部时间": "All time",
  "最近 7 天": "Last 7 days",
  "最近 30 天": "Last 30 days",
  "没有匹配的记录": "No matching records",
  "调整搜索词或筛选条件后再试。": "Adjust the search term or filters and try again.",
  "报告与执行记录": "Reports and run history",
  "偏好设置": "Preferences",
  "扫描与校验策略": "Scan and verification policy",
  "备份任务": "Backup tasks",
  "模板、计划与自动执行": "Templates, schedules, and automation",
  "远程传输": "Remote transfer",
  "SFTP、FTPS 与 FTP": "SFTP, FTPS, and FTP",
  "Gitee 国内镜像": "Gitee mirror",
  "使用独立的 SFTP、显式/隐式 FTPS 或普通 FTP 上传通道。":
    "Upload through independent SFTP, explicit/implicit FTPS, or plain FTP channels.",
  "保存常用任务模板，并在应用运行时按计划自动执行。": "Save reusable task templates and run them on schedule while the app is open.",
  "新建任务模板": "New task template",
  "编辑任务模板": "Edit task template",
  "还没有任务模板": "No task templates yet",
  "内容指纹": "Content fingerprint",
  "复制后校验": "Read-back verification",
  "不可变快照与保留策略": "Immutable snapshots and retention",
  "每次任务建立独立快照；未变化文件优先使用同卷硬链接，网络目标不支持时自动完整复制。 默认保留全部旧快照，不会自动删除。":
    "Each run creates an immutable snapshot. Unchanged files prefer same-volume hard links; unsupported network targets fall back to a full copy. Old snapshots are retained unless cleanup is enabled.",
  "启用旧快照清理": "Enable old snapshot cleanup",
  "保留最近快照": "Keep recent snapshots",
  "快照清单": "Snapshot manifest",
  "快照复用": "Snapshot reuse",
  "删除候选": "Deleted candidates",
  "新增": "Added",
  "修改": "Modified",
  "对比两份快照": "Compare two snapshots",
  "选择新旧两份快照，查看新增、修改和删除的文件。": "Pick an older and a newer snapshot to see added, modified, and removed files.",
  "基准快照（旧）": "Base snapshot (older)",
  "对比快照（新）": "Compare snapshot (newer)",
  "开始对比": "Compare now",
  "未变化": "Unchanged",
  "请选择两份不同的快照。": "Select two different snapshots.",
  "仅显示前 50 条，完整记录见快照清单。": "Only the first 50 entries are shown; see the snapshot manifests for the full list.",
  "差异过多，每类最多显示 500 条。": "Too many differences; at most 500 entries per category are shown.",
  "复用": "Reused",
  "视频静帧": "Video stills",
  "仅手动运行": "Manual only",
  "等待手动执行": "Waiting for manual run",
  "任务名称": "Task name",
  "例如：每日素材备份到 NAS": "Example: Daily media backup to NAS",
  "源目录": "Source folders",
  "目标目录": "Target folders",
  "选择源目录": "Select source folders",
  "选择目标目录": "Select target folders",
  "输入本地、UNC 或映射盘路径": "Enter a local, UNC, or mapped-drive path",
  "输入本地、UNC、NAS 或同步目录路径": "Enter a local, UNC, NAS, or sync-folder path",
  "添加": "Add",
  "移除目标目录": "Remove target folder",
  "自动计划": "Schedule",
  "可选每日或每周运行；关闭后仍可立即手动执行。": "Run daily or weekly; manual runs remain available when disabled.",
  "每天": "Daily",
  "每周": "Weekly",
  "快照组名称": "Snapshot group name",
  "留空则自动使用 Lattice Snapshots 快照组": "Leave empty to use the automatic Lattice Snapshots group",
  "保存任务模板": "Save task template",
  "保存路径、校验策略和计划时间。应用关闭期间不会执行，重新打开后会补跑一次错过任务。": "Save paths, verification policy, and schedule. Runs do not happen while the app is closed; one missed run is caught up after restart.",
  "今日": "Today",
  "工作区": "Workspace",
  "连接局域网位置": "Connect network location",
  "SMB / UNC / 已映射网络卷": "SMB / UNC / mounted volumes",
  "保护引擎正常": "Protection engine ready",
  "断点续传与哈希引擎可用": "Resume and hashing engines available",
  "尚未创建备份任务": "No backup task yet",
  "最近完成 ·": "Last completed ·",
  "本地运行": "Local",
  "备份总览": "Backup overview",
  "一个工作区，管理本机、外接盘和局域网副本。": "Manage local, external, and network backup copies from one workspace.",
  "选择校验强度和算法，在备份完整性与交付时间之间取得平衡。": "Choose verification depth and hashing strength to balance integrity and delivery time.",
  "按文件大小预筛，再比较完整内容指纹，避免仅凭文件名误判。": "Pre-filter by size, then compare full content fingerprints instead of guessing from filenames.",
  "查看每次备份的目标状态，并打开 HTML、PDF、Excel、JSON 或 CSV 报告。": "Review destination results and open HTML, PDF, Excel, JSON, or CSV reports.",
  "默认策略会应用于新的备份任务，不会修改已有文件。": "Default policies apply to new backup tasks and never alter existing files.",
  "完整性引擎就绪": "Integrity engine ready",
  "扫描时有": "During the scan,",
  "个项目无法读取或已跳过，完整信息会写入备份报告。": "items were unreadable or skipped. Full details are included in the backup report.",
  "关闭提示": "Close notification",
  "让每一份文件，": "Give every file",
  "都有": "",
  "可靠的副本。": "a reliable copy.",
  "扫描重复内容，按硬件吞吐自动调节并发，并按任务选择的内容指纹算法执行校验。": "Find duplicate content, tune concurrency to hardware throughput, and verify with the selected content fingerprint.",
  "开始第一次备份": "Start first backup",
  "添加网络目标": "Add network target",
  "完整性优先": "Integrity first",
  "复制 → 回读 → 比对": "Copy → read back → compare",
  "已保护文件": "Protected files",
  "通过校验": "Verified",
  "按所选算法校验": "Checked with selected hash",
  "累计写入": "Total written",
  "含所有备份目标": "Across all destinations",
  "识别重复": "Duplicates found",
  "可在扫描后跳过": "Can be skipped after scanning",
  "四步完成可靠备份": "Four steps to a reliable backup",
  "进入工作台": "Open workspace",
  "选择路径": "Select paths",
  "一个或多个源目录": "One or more source folders",
  "扫描查重": "Scan duplicates",
  "大小预筛 + 内容指纹": "Size pre-filter + content hash",
  "并行复制": "Parallel copy",
  "自动匹配硬件策略": "Hardware-aware strategy",
  "校验报告": "Verification report",
  "为真实硬件调优": "Tuned for real hardware",
  "本地 SSD / NVMe": "Local SSD / NVMe",
  "外接移动盘": "External drive",
  "SMB / 局域网": "SMB / LAN",
  "局域网 / 网络卷": "LAN / network volume",
  "本地磁盘": "Local disk",
  "可移动磁盘": "Removable drive",
  "MD5 · 128 位": "MD5 · 128-bit",
  "SHA-1 · 160 位": "SHA-1 · 160-bit",
  "XXH3 · 64 位": "XXH3 · 64-bit",
  "大文件分块流式写入，每 256 MB 落盘断点；异常自动重试 3 次。": "Large files stream in chunks with a checkpoint every 256 MB and up to 3 automatic retries.",
  "最近任务": "Recent tasks",
  "查看全部": "View all",
  "还没有备份记录": "No backup history yet",
  "第一次任务完成后，速度、校验结果和报告会出现在这里。": "Speed, verification results, and reports will appear here after the first task.",
  "已校验": "Verified",
  "需检查": "Check required",
  "源文件": "Source files",
  "可加入多个目录，重复内容会跨目录统一识别。": "Add multiple folders; duplicate content is matched across all of them.",
  "备份目标": "Backup targets",
  "选择多个目标，一次写入；每个目标独立执行复制与校验策略。": "Write to multiple targets at once, with independent copy and verification for each target.",
  "选择要备份的目录": "Select folders to back up",
  "支持本地磁盘、外接盘和已挂载的网络目录": "Local disks, external drives, and mounted network folders",
  "浏览目录": "Browse folders",
  "直接输入 UNC / 网络路径": "Enter UNC / network path",
  "包含隐藏文件": "Include hidden files",
  "忽略空文件": "Skip empty files",
  "选择一个或多个目标目录": "Select one or more target folders",
  "本地盘、移动硬盘、NAS 挂载盘均可": "Local, portable, and mounted NAS drives",
  "浏览目标": "Browse targets",
  "直接输入 UNC / 映射盘目标": "Enter UNC / mapped drive target",
  "添加另一个源目录": "Add another source folder",
  "添加目标": "Add target",
  "连接网络位置": "Connect network location",
  "手动输入目标路径": "Enter target path manually",
  "移除目标": "Remove target",
  "移除源目录": "Remove source folder",
  "内容处理策略": "Content policy",
  "不修改源文件 · 断点续传": "Read-only source · resumable",
  "内容指纹算法": "Content fingerprint",
  "完整性核心 · 当前": "Integrity core · current",
  "查重和复制后校验共用。XXH3 速度最快，SHA-256 完整性最强，MD5 与 SHA-1 仅用于兼容旧快照。": "Shared by duplicate detection and read-back verification. XXH3 is fastest, SHA-256 is strongest, and MD5/SHA-1 exist for legacy snapshots.",
  "视频静帧模式": "Video still mode",
  "从视频有效时长内随机选取起点，连续截取一组帧；单帧模式只生成一张静帧。": "Choose a random point within the video and capture a short sequence; single-frame mode captures one still.",
  "可从视频有效时长内随机截取一组连贯帧，用于更直观地确认连续画面。": "Capture a short consecutive frame sequence from a random point in the video for clearer visual review.",
  "单帧": "Single frame",
  "连贯 5 帧": "5-frame sequence",
  "连贯 10 帧": "10-frame sequence",
  "跳过重复内容": "Skip duplicates",
  "保留每组第一份文件，其余重复项不写入目标。": "Keep the first file in each duplicate group and skip the rest.",
  "保留重复路径": "Keep duplicate paths",
  "不同路径的每个文件都写入目标，适合完整镜像。": "Write every path to the target for a complete mirror.",
  "复制后内容校验": "Verify after copy",
  "已关闭：速度更快，但不读取目标文件做内容比对。": "Disabled: faster, but destination content is not compared.",
  "保留修改时间": "Preserve modified time",
  "在最终副本完成校验后恢复原文件的修改时间。": "Restore the source modified time after the final copy is verified.",
  "例如：MacBook Archive 2026": "e.g. MacBook Archive 2026",
  "每次任务在组内生成独立快照；未完成任务保留断点工作目录":
    "Each run creates a separate snapshot in the group; unfinished work keeps its resumable working directory",
  "扫描只读取文件，不会移动、重命名或删除原文件。": "Scanning only reads files; it never moves, renames, or deletes source files.",
  "重新扫描": "Scan again",
  "扫描并查重": "Scan and deduplicate",
  "开始备份并校验": "Start backup and verify",
  "扫描完成，备份计划已就绪": "Scan complete. Backup plan ready.",
  "实际待写入": "To be written",
  "重复文件": "Duplicate files",
  "可节省": "Can save",
  "目标可用空间": "Target free space",
  "目标可用空间不足：以下目标剩余空间小于预计写入量。": "Not enough free space: these targets have less room than the estimated write size.",
  "重复体积": "Duplicate size",
  "媒体文件": "Media files",
  "精确查重已完成，查看重复分组": "Deduplication is complete. Inspect duplicate groups.",
  "已分析": "Analyzed",
  "个文件": "files",
  "未发现重复内容": "No duplicates found",
  "将跳过": "will skip",
  "个重复项": "duplicates",
  "预计总耗时": "Estimated total time",
  "基于": "Based on",
  "个并行目标、": "parallel targets,",
  "内容指纹和当前接口策略估算。": "content fingerprint, and current interface policy.",
  "纯拷贝约": "Copy only",
  "复制后校验约": "Read-back verify",
  "已参考历史实测速度": "using measured history",
  "按接口类型估算": "by interface type",
  "预计剩余": "ETA",
  "文件": "Files",
  "数据": "Data",
  "校验": "Verify",
  "速度": "Speed",
  "暂停": "Pause",
  "继续": "Resume",
  "备份完整，校验通过": "Backup complete and verified",
  "备份完成，未启用内容校验": "Backup complete without read-back verification",
  "备份完成，请检查冲突": "Backup complete. Review conflicts.",
  "新文件": "new files",
  "已验证": "verified",
  "项待检查": "items need review",
  "完整的 HTML、PDF、Excel、JSON 和 CSV 报告已保存到每个目标的": "Full HTML, PDF, Excel, JSON, and CSV reports are saved to each target's",
  "目录。": "folder.",
  "新建下一个任务": "Create next task",
  "没有发现内容完全相同的文件": "No files with identical content were found",
  "共分析": "Analyzed",
  "内容重复。": "of duplicate content.",
  "先运行一次内容扫描": "Run a content scan first",
  "查重不会只看文件名，而是先按大小分组，再比较完整内容指纹。": "Deduplication groups files by size, then compares full content fingerprints.",
  "前往扫描": "Go to scan",
  "界面最多预览 50 组重复内容，完整记录会在备份报告中提供。": "The UI previews up to 50 duplicate groups. Full details are available in the backup report.",
  "条本地任务记录": "local task records",
  "清空本地记录": "Clear local history",
  "还没有任务记录": "No task history yet",
  "完成备份后，报告路径、目标速度与校验结果会保存在这里。": "Report paths, destination speed, and verification results will be stored here.",
  "创建备份": "Create backup",
  "个目标的备份": "target backup",
  "个源目录": "source folders",
  "个目标": "targets",
  "源数据": "source data",
  "总耗时": "Total time",
  "全部完成": "Completed",
  "需要检查": "Review required",
  "实际写入": "Written",
  "平均有效吞吐": "Effective throughput",
  "重复跳过": "Duplicates skipped",
  "冲突 / 失败": "Conflicts / failed",
  "扫描与查重": "Scan and deduplicate",
  "扫描以点开头的隐藏文件和目录。": "Include hidden files and folders that start with a dot.",
  "忽略 0 字节文件": "Skip zero-byte files",
  "减少大量空文件造成的扫描噪声。": "Reduce scan noise from large numbers of empty files.",
  "高级筛选": "Advanced filters",
  "排除规则": "Exclusion rules",
  "排除规则（每行一条，支持 * 和 ? 通配符）": "Exclusion rules (one per line; * and ? wildcards supported)",
  "每行一条规则，支持 * 和 ? 通配符；匹配源目录内的相对路径和文件名，例如 *.tmp、node_modules。": "One rule per line; * and ? wildcards match relative paths and file names inside source folders, e.g. *.tmp, node_modules.",
  "最大文件大小（MB）": "Maximum file size (MB)",
  "最大文件大小（MB，0 表示不限）": "Maximum file size (MB, 0 = unlimited)",
  "超过该大小的文件将被跳过；0 表示不限制。": "Files larger than this are skipped; 0 means no limit.",
  "跳过系统目录": "Skip system folders",
  "自动跳过 $RECYCLE.BIN、System Volume Information、回收站等系统维护目录。": "Automatically skip system maintenance folders such as $RECYCLE.BIN, System Volume Information, and trash bins.",
  "重复文件默认策略": "Default duplicate policy",
  "可在每次开始任务前单独修改。": "Can be changed before each task.",
  "跳过": "Skip",
  "保留": "Keep",
  "副本校验": "Copy verification",
  "复制后执行内容校验": "Verify content after copy",
  "开启后会回读目标文件，大文件任务耗时通常接近翻倍；关闭可缩短交付时间。": "Reads destination files back after copying. Large jobs can take nearly twice as long; disabling reduces delivery time.",
  "同时用于查重和复制后校验。MD5 为 128 位，SHA-1 为 160 位，SHA-256 为 256 位。": "Used for both deduplication and read-back verification. MD5: 128-bit, SHA-1: 160-bit, SHA-256: 256-bit.",
  "保留文件修改时间": "Preserve modified time",
  "校验通过后恢复源文件的修改时间。": "Restore the source modified time after verification.",
  "安全写入流程": "Safe write workflow",
  "每个文件先写入临时副本，校验一致后才改成正式文件名。目标冲突不会自动覆盖。": "Each file is written to a temporary copy and renamed only after verification. Conflicts are never overwritten automatically.",
  "运行与报告": "Runtime and reports",
  "自动硬件策略": "Automatic hardware policy",
  "根据目标类型自动选择 1–3 路文件流和 1–8 MB 缓冲区。": "Selects 1–3 file streams and a 1–8 MB buffer based on target type.",
  "局域网兼容": "Network compatibility",
  "SMB / UNC 使用系统挂载；SFTP、FTPS、FTP 使用独立原生传输层和系统凭据库。":
    "SMB / UNC use OS mounts; SFTP, FTPS, and FTP use the native transfer layer and system credential vault.",
  "五格式报告": "Five report formats",
  "每次任务生成 HTML、PDF、Excel、JSON 与 CSV；媒体报告包含静帧和音视频信息。": "Generates HTML, PDF, Excel, JSON, and CSV; media reports include stills and A/V metadata.",
  "长时间传输保护": "Long-transfer protection",
  "大文件使用流式分块复制，保留断点并在异常时自动重试，不会一次性载入整个文件。": "Large files stream in chunks, preserve checkpoints, retry on errors, and are never loaded into memory at once.",
  "诊断日志": "Diagnostic log",
  "日志位置将在应用启动后创建": "The log location will be created after app startup.",
  "打开当前日志": "Open current log",
  "导出诊断报告": "Export diagnostic report",
  "诊断文件会自动隐藏本地路径、网络地址、IP 和标识。上传前请再检查一次。": "The diagnostic file automatically redacts local paths, network addresses, IP addresses, and identifiers. Review it before uploading.",
  "诊断报告已导出，请检查内容后附加到问题报告。": "Diagnostic report exported. Review it before attaching it to an issue.",
  "打开日志目录": "Open log folder",
  "界面与语言": "Interface and language",
  "界面语言": "Interface language",
  "切换应用中的菜单、状态和操作说明。": "Change menus, status text, and action guidance.",
  "视觉主题": "Visual theme",
  "Lattice 使用彩色分区；终端主题使用黑底荧光绿和等宽字体。": "Lattice uses color blocks; Terminal uses a phosphor-green CRT interface.",
  "报告语言": "Report language",
  "选择所有报告的输出语言；HTML、PDF、Excel、CSV 使用该语言，JSON 同时记录本地化元数据。": "Choose one language for all reports. HTML, PDF, Excel, and CSV use it directly; JSON also records localized metadata.",
  "连接 SMB / 网络位置": "Connect SMB / network location",
  "SMB 2/3、UNC 以及系统已挂载的 AFP、NFS、WebDAV、SFTP 路径都可用于备份。登录和凭据由操作系统处理，应用不会保存密码。": "SMB 2/3, UNC, and OS-mounted AFP, NFS, WebDAV, and SFTP paths can be used. The OS handles credentials and the app never stores passwords.",
  "服务器或共享路径": "Server or share path",
  "打开系统网络位置并登录": "Open the system network location and sign in",
  "在资源管理器或 Finder 中确认挂载": "Confirm the mount in Explorer or Finder",
  "返回“新建备份”，将挂载目录添加为目标": "Return to New backup and add the mounted folder as a target",
  "稍后再设置": "Set up later",
  "打开系统网络位置": "Open network location",
  "SMB / UNC 请在这里通过操作系统挂载。SFTP、FTPS 和 FTP 已提供内建传输页面，请从左侧“远程传输”添加服务器；密码只保存到系统凭据库。":
    "Mount SMB / UNC here through the OS. SFTP, FTPS, and FTP are available from Remote transfer in the sidebar; passwords are stored only in the system credential vault.",
  "百度网盘、夸克、115、阿里云盘": "Baidu Netdisk, Quark, 115, and Aliyun Drive",
  "若桌面客户端提供本地同步文件夹，可直接将该文件夹选为备份目标；正式 API 直连需要各平台开放权限和 OAuth 授权。": "If the desktop client provides a local sync folder, select it as a backup target. Official API access requires provider permission and OAuth.",
  "直接输入源路径": "Enter source path",
  "直接输入目标路径": "Enter target path",
  "该方式不会调用系统文件夹选择器，可避开第三方网盘 Shell 扩展导致的崩溃。适用于 UNC 共享、映射盘和本地绝对路径。": "This bypasses the system folder picker and avoids crashes from third-party cloud Shell extensions. Works with UNC shares, mapped drives, and local absolute paths.",
  "文件夹完整路径": "Full folder path",
  "取消": "Cancel",
  "添加路径": "Add path",
  "路径不能为空": "Path cannot be empty",
  "无法打开目录选择器": "Unable to open the folder picker",
  "无法添加目标目录": "Unable to add target folder",
  "请先添加至少一个源目录": "Add at least one source folder first",
  "请先完成扫描分析": "Run a scan first",
  "请至少添加一个目标目录": "Add at least one target folder",
  "正在启动扫描引擎": "Starting scan engine",
  "正在准备多目标写入": "Preparing multi-target write",
  "备份与完整性校验已完成": "Backup and integrity verification completed",
  "备份已完成，但有项目需要检查": "Backup completed with items to review",
  "正在处理目录结构": "Processing folder structure",
  "正在准备文件": "Preparing files",
  "已打开系统网络位置。完成系统登录后，请回到这里选择挂载目录作为目标。": "The network location is open. After signing in, return here and select the mounted folder as a target.",
  "开始备份": "Start backup",
  "关闭": "Close",
  "完成": "Finished",
  "删除": "Delete",
  "恢复": "Restore",
  "中文": "中文",
  "Lattice 备份": "Lattice Backup",
  "选择备份目标，可同时选择多个目录": "Select backup targets; multiple folders are allowed",
  "计划备份正在运行，请等待当前任务完成。": "A scheduled backup is running. Wait for it to finish.",
  "已有备份任务正在运行，请等待当前任务完成。": "Another backup task is running. Wait for it to finish.",
  "任务模板缺少源目录或目标目录。": "The task template is missing source or target folders.",
  "正在准备远程上传": "Preparing remote upload",
  "远程上传与回读校验已完成": "Remote upload and read-back verification completed",
  "标准界面": "Standard UI",
  "终端界面": "Terminal UI",
  "切换标准界面": "Use standard UI",
  "切换终端界面": "Use terminal UI",
  "开发预览": "Development preview",
  "3 路并发 · 8 MB 缓冲": "3 streams · 8 MB buffer",
  "2 路并发 · 4 MB 缓冲": "2 streams · 4 MB buffer",
  "2 路并发 · 1 MB 缓冲": "2 streams · 1 MB buffer",
  "路并发 ·": "streams ·",
  "缓冲": "buffer",
  "每次任务建立独立快照；未变化文件优先使用同卷硬链接，网络目标不支持时自动完整复制。默认保留全部旧快照，不会自动删除。": "Each run creates an independent snapshot; unchanged files prefer same-volume hard links, while unsupported network targets fall back to a full copy. All old snapshots are retained by default.",
  "个文件 · 总计": "files · total",
  "· 用时": "· elapsed",
  "视频": "video",
  "· 音频": "· audio",
  "· 图片": "· image",
  "个文件，": "files, ",
  "新写入": "Written",
  "个文件通过校验": "files verified",
  "硬链接": "hard links",
  "重复": "duplicates",
  "个源目录 →": "source folders →",
  "FTPS · 显式 TLS": "FTPS · explicit TLS",
  "FTPS · 隐式 TLS": "FTPS · implicit TLS",
  "FTP · 不加密": "FTP · unencrypted",
  "独立原生远程传输层": "Native remote transfer layer",
  "SFTP、显式 FTPS、隐式 FTPS 和普通 FTP 使用独立上传引擎。文件先写入远端临时名称，回读校验后再重命名。": "SFTP, explicit FTPS, implicit FTPS, and plain FTP use an independent upload engine. Files are uploaded to a temporary remote name, read back, verified, and then renamed.",
  "新建远程目标": "New remote target",
  "密码只保存到操作系统凭据库，不会写入应用设置、任务模板或日志。": "Passwords are stored only in the operating system credential vault and never written to settings, task templates, or logs.",
  "还没有原生远程目标": "No native remote targets",
  "建议先添加 SFTP；需要兼容旧服务器时再使用 FTPS；普通 FTP 仅用于可信局域网。": "Add SFTP first, use FTPS for encrypted compatibility, and reserve plain FTP for trusted local networks.",
  "不安全": "Insecure",
  "已加密": "Encrypted",
  "尚未固定 SSH 主机指纹。建议先测试连接，再把返回的 SHA-256 指纹保存到配置中。": "The SSH host key is not pinned. Test the connection, then save the returned SHA-256 fingerprint in the profile.",
  "此配置接受无效 FTPS 证书，仅应连接本地或明确信任的测试服务器。": "This profile accepts invalid FTPS certificates. Use it only with local or explicitly trusted test servers.",
  "上传文件": "Upload files",
  "正在测试连接…": "Testing connection…",
  "测试连接": "Test connection",
  "编辑": "Edit",
  "远程上传完成": "Remote upload completed",
  "上传完成，但存在失败": "Upload completed with failures",
  "已上传": "Uploaded",
  "断点续传": "Resumed",
  "已存在复用": "Existing file reused",
  "回读校验": "Read-back verification",
  "失败": "Failed",
  "普通 FTP": "Plain FTP",
  "请输入密码。": "Enter the password.",
  "编辑远程目标": "Edit remote target",
  "连接信息保存在应用设置中；密码只写入系统凭据库。": "Connection details are stored in app settings; the password is written only to the system credential vault.",
  "名称": "Name",
  "协议": "Protocol",
  "服务器地址": "Server address",
  "端口": "Port",
  "用户名": "Username",
  "远端根目录": "Remote root",
  "密码": "Password",
  "必填；仅保存到系统凭据库": "Required; stored only in the system credential vault",
  "留空则沿用系统凭据库中的密码": "Leave blank to use the password already stored in the system vault",
  "预期 SHA-256 主机指纹": "Expected SHA-256 host fingerprint",
  "生产环境建议填写。仅在已有其他信任机制时留空。": "Recommended for production. Leave blank only when another trust mechanism is in place.",
  "接受无效 FTPS 证书（仅用于本地或自签名测试服务器）": "Accept invalid FTPS certificates (local or self-signed test servers only)",
  "普通 FTP 不加密用户名、密码和文件内容。仅建议用于可信局域网。": "Plain FTP does not encrypt credentials or file content. Use it only on a trusted local network.",
  "保存并写入系统凭据库": "Save and write to the system credential vault",
  "选择要上传的目录": "Select folders to upload",
  "本地来源": "Local sources",
  "选择目录": "Choose folders",
  "或输入本地文件/目录路径": "Or enter a local file or folder path",
  "远端任务目录": "Remote task folder",
  "远端回读校验": "Remote read-back verification",
  "覆盖远端同名文件": "Overwrite existing remote files",
  "开始上传": "Start upload",
  "个任务模板": "task templates",
  "计划任务在应用运行时执行；重新打开应用会补跑一次已错过任务。": "Schedules run while the app is open; one missed run is caught up after restart.",
  "保存常用源目录、目标目录和校验策略，之后可以手动执行或按计划自动执行。": "Save source folders, target folders, and verification policies for manual or scheduled runs.",
  "创建第一个任务": "Create first task",
  "执行中": "Running",
  "上次失败": "Last run failed",
  "上次完成": "Last run completed",
  "待运行": "Ready",
  "下次": "Next",
  "已启用": "Enabled",
  "已关闭": "Disabled",
  "连贯": "Sequence",
  "帧": "frames",
  "快照保留": "Snapshot retention",
  "全部保留": "Keep all",
  "源": "Source",
  "目标": "Target",
  "立即运行": "Run now",
  "暂停计划": "Pause schedule",
  "启用计划": "Enable schedule",
  "计划时间": "Schedule time",
  "未变化文件优先使用同卷硬链接；网络目标不支持时自动完整复制。默认不删除任何旧快照。": "Unchanged files prefer same-volume hard links; unsupported network targets fall back to a full copy. No old snapshots are deleted by default.",
  "当前": "Current",
  "smb://192.168.1.20/Backup 或 \\\\NAS\\Backup": "smb://192.168.1.20/Backup or \\\\NAS\\Backup",
  "\\\\NAS\\Backup 或 Z:\\Backup": "\\\\NAS\\Backup or Z:\\Backup",
  "C:\\Files 或 \\\\NAS\\Source": "C:\\Files or \\\\NAS\\Source",
  "· 总计": "· total",
  "快照": "Snapshot",
  "恢复备份": "Restore backup",
  "从快照还原文件": "Restore files from snapshots",
  "从不可变快照清单中还原文件，保持备份内部结构，绝不覆盖已有文件。": "Restore files from immutable snapshot manifests, keep the backup's internal layout, and never overwrite existing files.",
  "请输入快照目录或清单文件路径": "Enter a snapshot folder or manifest path",
  "在所选位置未找到可恢复的完整快照。": "No complete restorable snapshot was found in the selected location.",
  "选择备份目标或快照目录": "Choose a backup target or snapshot folder",
  "选择恢复目标文件夹": "Choose the restore destination folder",
  "请先选择一个快照。": "Select a snapshot first.",
  "请选择恢复目标文件夹。": "Choose a restore destination folder.",
  "请至少勾选一个文件。": "Select at least one file.",
  "选择备份来源": "Choose a backup source",
  "选择备份目录": "Choose backup folder",
  "最近备份": "Recent backups",
  "完成一次备份后，可在这里快速选择。": "Finish a backup to pick it quickly here.",
  "备份目录或清单文件": "Backup folder or manifest",
  "备份目录、快照目录或 .lattice-snapshot.json 路径": "Backup folder, snapshot folder, or .lattice-snapshot.json path",
  "扫描快照": "Scan snapshots",
  "选择恢复内容": "Choose restore content",
  "恢复整个快照": "Restore entire snapshot",
  "仅恢复勾选文件": "Restore selected files",
  "从快照清单中挑选需要的文件。": "Pick the files you need from the snapshot manifest.",
  "恢复目标与选项": "Destination and options",
  "恢复目标文件夹": "Restore destination folder",
  "选择或输入一个已存在的文件夹": "Choose or enter an existing folder",
  "选择文件夹": "Choose folder",
  "逐文件回读并比对快照中的内容指纹。": "Read back each file and compare it with the fingerprint in the snapshot.",
  "把文件修改时间恢复为备份时的值。": "Restore each file's modified time to its backup value.",
  "同名文件已存在时将跳过，绝不覆盖。": "Files that already exist are skipped, never overwritten.",
  "开始恢复": "Start restore",
  "正在准备恢复文件": "Preparing restore",
  "搜索文件路径": "Search file paths",
  "全选本页": "Select this page",
  "清空": "Clear",
  "正在加载文件列表…": "Loading file list…",
  "没有匹配的文件。": "No matching files.",
  "上一页": "Previous page",
  "下一页": "Next page",
  "恢复已取消，已完成文件保留": "Restore cancelled; completed files were kept",
  "恢复已暂停": "Restore paused",
  "恢复完成，文件已就绪": "Restore complete; files are ready",
  "恢复完成，请检查跳过与失败项": "Restore complete; review skipped and failed items",
  "已恢复": "Restored",
  "已跳过": "Skipped",
  "已恢复数据": "Restored data",
  "用时": "Elapsed",
  "跳过与失败明细": "Skipped and failed items",
  "目标已存在": "Already exists",
  "打开恢复目录": "Open restore folder",
  "再次恢复": "Restore again",
  "验证备份": "Verify backup",
  "按快照清单重新计算内容指纹，确认多年后的副本仍然完好。": "Recompute content fingerprints from the snapshot manifest to confirm the copies are still intact years later.",
  "复检快照完整性": "Recheck snapshot integrity",
  "选择要验证的快照": "Choose a snapshot to verify",
  "验证快照完整性": "Verify snapshot integrity",
  "将重新计算快照内每个文件的内容哈希，并与清单记录比对。": "Each file's content hash will be recomputed and compared with the manifest record.",
  "只读校验，不会修改快照中的任何文件。": "Read-only check; no files in the snapshot are modified.",
  "开始验证": "Start verification",
  "验证已暂停": "Verification paused",
  "正在准备校验": "Preparing verification",
  "文件缺失": "Missing file",
  "大小不一致": "Size mismatch",
  "内容哈希不一致": "Content hash mismatch",
  "无法读取": "Unreadable",
  "路径不安全": "Unsafe path",
  "指纹算法未知": "Unknown fingerprint algorithm",
  "清单中不存在": "Not in manifest",
  "验证已取消，已校验结果保留": "Verification cancelled; checked results were kept",
  "验证完成，快照完好": "Verification complete; snapshot is intact",
  "验证完成，发现异常文件": "Verification complete; problem files found",
  "完好": "Intact",
  "异常": "Issues",
  "校验数据": "Checked data",
  "算法": "Algorithm",
  "异常明细": "Issue details",
  "打开快照目录": "Open snapshot folder",
  "再次验证": "Verify again",
  "导出 ASC MHL": "Export ASC MHL",
  "校验最新 MHL": "Verify latest MHL",
  "校验 MHL": "Verify MHL",
  "选择 ASC MHL 文件": "Choose an ASC MHL file",
  "正在准备 ASC MHL": "Preparing ASC MHL",
  "正在计算 ASC MHL 指纹": "Hashing for ASC MHL",
  "ASC MHL 已导出": "ASC MHL exported",
  "ASC MHL 校验完成，交付内容完好": "ASC MHL verified; delivery is intact",
  "ASC MHL 校验完成，发现异常": "ASC MHL verified; issues found",
  "ASC MHL 校验已取消": "ASC MHL verification cancelled",
  "打开 MHL 目录": "Open MHL folder",
  "序列号": "Sequence",
  "已验证动作": "Verified actions",
  "失败动作": "Failed actions",
  "目录哈希": "Directory hashes",
  "目录内容哈希不匹配": "Directory content hash mismatch",
  "目录结构哈希不匹配": "Directory structure hash mismatch",
  "校验 ASC MHL 交付包中的文件、目录与根哈希，清单不会被修改。": "Verify the file, directory, and root hashes of an ASC MHL delivery; the manifest is not modified.",
  "MHL 文件": "MHL file",
  "任务完成通知": "Job completion notifications",
  "备份、恢复或验证结束时，若窗口不在前台，就发送系统通知。": "Send a system notification when a backup, restore, or verification finishes while the window is in the background.",
  "关闭时留在托盘": "Keep running in the tray when closed",
  "关闭主窗口后留在系统托盘，后台计划任务继续执行；可从托盘菜单彻底退出。": "Keep running in the system tray after the main window closes so scheduled tasks can continue; quit fully from the tray menu.",
  "推荐算法": "Recommended",
  "仅用于兼容旧快照": "Compatibility with old snapshots only",
  "同时用于查重和复制后校验。默认推荐 SHA-256；XXH3 适合大文件；MD5 与 SHA-1 仅用于兼容旧快照，不建议用于新备份。": "Used for both deduplication and post-copy verification. SHA-256 is recommended by default; XXH3 suits very large files; MD5 and SHA-1 are kept only for compatibility with old snapshots and are not recommended for new backups.",
  "报告 Logo": "Report logo",
  "在 HTML 与 PDF 报告的页眉显示品牌标识；支持 PNG 与 JPG，留空时使用默认页眉。": "Show a brand mark in the HTML and PDF report headers; supports PNG and JPG. Leave empty to use the default header.",
  "未选择": "Not selected",
  "选择图片": "Choose image",
  "移除": "Remove",
  "扫描完成后自动开始备份": "Start backup automatically after scanning",
  "扫描分析结束后，如果已配置目标目录，将直接开始写入与校验，无需再次点击；关闭时仍由你确认后开始。": "Once the scan analysis finishes and targets are configured, writing and verification start immediately without another click. When off, you still confirm before starting."
};

type TargetLanguage = Exclude<UiLanguage, "zh-CN" | "en-US">;

// English is used as the canonical intermediate language. Keeping translations
// together makes fallbacks deterministic and avoids duplicate Chinese keys.
const multilingualTranslations: Record<string, [string, string, string, string]> = {
  "Overview": ["Vue d'ensemble", "Обзор", "개요", "نظرة عامة"],
  "Status and shortcuts": ["État et raccourcis", "Состояние и быстрые действия", "상태 및 바로가기", "الحالة والاختصارات"],
  "New backup": ["Nouvelle sauvegarde", "Новая резервная копия", "새 백업", "نسخ احتياطي جديد"],
  "Scan, copy, verify": ["Analyser, copier, vérifier", "Сканирование, копирование, проверка", "검사, 복사, 검증", "فحص ونسخ وتحقق"],
  "Task history": ["Historique des tâches", "История задач", "작업 기록", "سجل المهام"],
  "Search report ID, target path, or snapshot": ["Rechercher un ID de rapport, un chemin cible ou un instantané", "Поиск по ID отчёта, пути назначения или снимку", "보고서 ID, 대상 경로 또는 스냅샷 검색", "ابحث عن معرّف التقرير أو مسار الهدف أو اللقطة"],
  "All": ["Tout", "Все", "전체", "الكل"],
  "All time": ["Tout l'historique", "За всё время", "전체 기간", "كل الأوقات"],
  "Last 7 days": ["7 derniers jours", "Последние 7 дней", "최근 7일", "آخر 7 أيام"],
  "Last 30 days": ["30 derniers jours", "Последние 30 дней", "최근 30일", "آخر 30 يومًا"],
  "No matching records": ["Aucun enregistrement correspondant", "Нет подходящих записей", "일치하는 기록이 없습니다", "لا توجد سجلات مطابقة"],
  "Adjust the search term or filters and try again.": ["Modifiez le terme recherché ou les filtres, puis réessayez.", "Измените поисковый запрос или фильтры и повторите попытку.", "검색어나 필터를 조정한 후 다시 시도하세요.", "عدّل كلمة البحث أو عوامل التصفية ثم حاول مرة أخرى."],
  "Reports and run history": ["Rapports et exécutions", "Отчёты и запуски", "보고서 및 실행 기록", "التقارير وسجل التشغيل"],
  "Backup tasks": ["Tâches de sauvegarde", "Задачи резервного копирования", "백업 작업", "مهام النسخ الاحتياطي"],
  "Templates, schedules, and automation": ["Modèles, planifications et automatisation", "Шаблоны, расписания и автоматизация", "템플릿, 일정 및 자동화", "القوالب والجداول والأتمتة"],
  "Remote transfer": ["Transfert distant", "Удалённая передача", "원격 전송", "النقل عن بُعد"],
  "SFTP, FTPS, and FTP": ["SFTP, FTPS et FTP", "SFTP, FTPS и FTP", "SFTP, FTPS 및 FTP", "SFTP وFTPS وFTP"],
  "Upload through independent SFTP, explicit/implicit FTPS, or plain FTP channels.": [
    "Téléversez via SFTP, FTPS explicite/implicite ou FTP dans des canaux indépendants.",
    "Загружайте через отдельные каналы SFTP, явного/неявного FTPS или обычного FTP.",
    "독립 SFTP, 명시적/암시적 FTPS 또는 일반 FTP 채널로 업로드합니다.",
    "ارفع عبر قنوات مستقلة من SFTP أو FTPS الصريح/الضمني أو FTP العادي."
  ],
  "Preferences": ["Préférences", "Настройки", "환경 설정", "التفضيلات"],
  "Scan and verification policy": ["Analyse et vérification", "Политика сканирования и проверки", "검사 및 검증 정책", "سياسة الفحص والتحقق"],
  "Workspace": ["Espace de travail", "Рабочая область", "작업 공간", "مساحة العمل"],
  "Backup overview": ["Vue d'ensemble des sauvegardes", "Обзор резервного копирования", "백업 개요", "نظرة عامة على النسخ الاحتياطي"],
  "Manage local, external, and network backup copies from one workspace.": [
    "Gérez les copies locales, externes et réseau depuis un espace unique.",
    "Управляйте локальными, внешними и сетевыми копиями из одного окна.",
    "로컬, 외부 및 네트워크 백업 복사본을 한곳에서 관리합니다.",
    "أدر النسخ المحلية والخارجية والشبكية من مساحة واحدة."
  ],
  "Choose verification depth and hashing strength to balance integrity and delivery time.": [
    "Choisissez le niveau de vérification et l'algorithme selon vos besoins.",
    "Выберите глубину проверки и алгоритм хеширования.",
    "무결성과 전송 시간의 균형을 맞추도록 검증 수준과 해시 강도를 선택하세요.",
    "اختر عمق التحقق وقوة التجزئة لتحقيق التوازن بين السلامة ووقت النقل."
  ],
  "Review destination results and open HTML, PDF, Excel, JSON, or CSV reports.": [
    "Consultez les résultats et ouvrez les rapports HTML, PDF, Excel, JSON ou CSV.",
    "Просмотрите результаты и откройте отчёты HTML, PDF, Excel, JSON или CSV.",
    "대상 결과를 확인하고 HTML, PDF, Excel, JSON 또는 CSV 보고서를 여세요.",
    "راجع نتائج الوجهات وافتح تقارير HTML أو PDF أو Excel أو JSON أو CSV."
  ],
  "Default policies apply to new backup tasks and never alter existing files.": [
    "Les stratégies par défaut s'appliquent aux nouvelles tâches sans modifier les fichiers existants.",
    "Политики по умолчанию применяются к новым задачам и не изменяют существующие файлы.",
    "기본 정책은 새 백업 작업에 적용되며 기존 파일을 변경하지 않습니다.",
    "تنطبق السياسات الافتراضية على مهام النسخ الجديدة ولا تغير الملفات الحالية."
  ],
  "Integrity engine ready": ["Moteur d'intégrité prêt", "Модуль целостности готов", "무결성 엔진 준비됨", "محرك السلامة جاهز"],
  "Content backed up": ["Contenu sauvegardé", "Объём копии", "백업된 콘텐츠", "المحتوى المنسوخ"],
  "Verified files": ["Fichiers vérifiés", "Проверенные файлы", "검증된 파일", "الملفات التي تم التحقق منها"],
  "Per-file comparison": ["Comparaison fichier par fichier", "Сравнение каждого файла", "파일별 비교", "مقارنة كل ملف"],
  "Snapshot reuse": ["Réutilisation d'instantanés", "Повторное использование снимков", "스냅샷 재사용", "إعادة استخدام اللقطات"],
  "Duplicates skipped": ["Doublons ignorés", "Пропущенные дубликаты", "건너뛴 중복", "التكرارات التي تم تخطيها"],
  "Media files": ["Fichiers multimédias", "Медиафайлы", "미디어 파일", "ملفات الوسائط"],
  "Conflicts / failed": ["Conflits / échecs", "Конфликты / ошибки", "충돌 / 실패", "التعارضات / الفشل"],
  "Manual review required": ["Vérification manuelle requise", "Требуется ручная проверка", "수동 검토 필요", "مطلوب مراجعة يدوية"],
  "Content fingerprint": ["Empreinte du contenu", "Отпечаток содержимого", "콘텐츠 지문", "بصمة المحتوى"],
  "Read-back verification": ["Vérification par relecture", "Проверка обратным чтением", "다시 읽기 검증", "التحقق بإعادة القراءة"],
  "Video stills": ["Images fixes vidéo", "Видеокадры", "비디오 정지 화면", "لقطات الفيديو"],
  "Manual only": ["Manuel uniquement", "Только вручную", "수동 전용", "يدوي فقط"],
  "Waiting for manual run": ["En attente d'un lancement manuel", "Ожидает ручного запуска", "수동 실행 대기 중", "بانتظار التشغيل اليدوي"],
  "Task name": ["Nom de la tâche", "Имя задачи", "작업 이름", "اسم المهمة"],
  "Source folders": ["Dossiers sources", "Исходные папки", "원본 폴더", "المجلدات المصدر"],
  "Target folders": ["Dossiers cibles", "Целевые папки", "대상 폴더", "المجلدات الهدف"],
  "Select source folders": ["Sélectionner les dossiers sources", "Выбрать исходные папки", "원본 폴더 선택", "اختيار المجلدات المصدر"],
  "Select target folders": ["Sélectionner les dossiers cibles", "Выбрать целевые папки", "대상 폴더 선택", "اختيار المجلدات الهدف"],
  "Add": ["Ajouter", "Добавить", "추가", "إضافة"],
  "Remove target folder": ["Retirer le dossier cible", "Удалить целевую папку", "대상 폴더 제거", "إزالة المجلد الهدف"],
  "Schedule": ["Planification", "Расписание", "일정", "الجدولة"],
  "Daily": ["Quotidien", "Ежедневно", "매일", "يوميًا"],
  "Weekly": ["Hebdomadaire", "Еженедельно", "매주", "أسبوعيًا"],
  "Save task template": ["Enregistrer le modèle", "Сохранить шаблон", "작업 템플릿 저장", "حفظ قالب المهمة"],
  "New task template": ["Nouveau modèle de tâche", "Новый шаблон задачи", "새 작업 템플릿", "قالب مهمة جديد"],
  "Edit task template": ["Modifier le modèle", "Изменить шаблон", "작업 템플릿 편집", "تعديل قالب المهمة"],
  "No task templates yet": ["Aucun modèle de tâche", "Шаблонов задач пока нет", "아직 작업 템플릿이 없습니다", "لا توجد قوالب مهام بعد"],
  "Snapshot group name": ["Nom du groupe d'instantanés", "Имя группы снимков", "스냅샷 그룹 이름", "اسم مجموعة اللقطات"],
  "Snapshot manifest": ["Manifeste d'instantané", "Манифест снимка", "스냅샷 매니페스트", "بيان اللقطة"],
  "Deleted candidates": ["Candidats à la suppression", "Кандидаты на удаление", "삭제 후보", "مرشحات الحذف"],
  "Added": ["Ajoutés", "Добавлено", "추가됨", "تمت الإضافة"],
  "Modified": ["Modifiés", "Изменено", "수정됨", "تم التعديل"],
  "Compare two snapshots": ["Comparer deux instantanés", "Сравнить два снимка", "두 스냅샷 비교", "مقارنة لقطتين"],
  "Pick an older and a newer snapshot to see added, modified, and removed files.": ["Choisissez un instantané ancien et un récent pour voir les fichiers ajoutés, modifiés et supprimés.", "Выберите старый и новый снимки, чтобы увидеть добавленные, изменённые и удалённые файлы.", "이전 스냅샷과 새 스냅샷을 선택하면 추가, 수정, 삭제된 파일을 확인할 수 있습니다.", "اختر لقطة أقدم ولقطة أحدث لعرض الملفات المضافة والمعدلة والمحذوفة."],
  "Base snapshot (older)": ["Instantané de référence (ancien)", "Базовый снимок (старый)", "기준 스냅샷(이전)", "اللقطة الأساسية (الأقدم)"],
  "Compare snapshot (newer)": ["Instantané comparé (récent)", "Сравниваемый снимок (новый)", "비교 스냅샷(최신)", "اللقطة المقارنة (الأحدث)"],
  "Compare now": ["Comparer", "Сравнить", "비교 시작", "بدء المقارنة"],
  "Unchanged": ["Inchangés", "Без изменений", "변경 없음", "دون تغيير"],
  "Select two different snapshots.": ["Sélectionnez deux instantanés différents.", "Выберите два разных снимка.", "서로 다른 스냅샷 두 개를 선택하세요.", "اختر لقطتين مختلفتين."],
  "Only the first 50 entries are shown; see the snapshot manifests for the full list.": ["Seules les 50 premières entrées sont affichées ; consultez les manifestes d'instantané pour la liste complète.", "Показаны только первые 50 записей; полный список см. в манифестах снимков.", "처음 50개 항목만 표시됩니다. 전체 목록은 스냅샷 매니페스트를 참조하세요.", "تُعرض أول 50 إدخالًا فقط؛ راجع بيانات اللقطات للقائمة الكاملة."],
  "Too many differences; at most 500 entries per category are shown.": ["Trop de différences ; 500 entrées maximum par catégorie sont affichées.", "Слишком много различий; показано не более 500 записей на категорию.", "차이가 너무 많습니다. 범주별로 최대 500개 항목만 표시됩니다.", "الفروق كثيرة جدًا؛ تُعرض 500 إدخال كحد أقصى لكل فئة."],
  "Reused": ["Réutilisés", "Повторно использовано", "재사용됨", "أعيد استخدامها"],
  "Source files": ["Fichiers sources", "Исходные файлы", "원본 파일", "الملفات المصدر"],
  "Backup targets": ["Cibles de sauvegarde", "Цели копирования", "백업 대상", "أهداف النسخ الاحتياطي"],
  "Content policy": ["Politique de contenu", "Политика содержимого", "콘텐츠 정책", "سياسة المحتوى"],
  "Read-only source · resumable": ["Source en lecture seule · reprise", "Источник только для чтения · возобновление", "읽기 전용 원본 · 이어받기", "مصدر للقراءة فقط · قابل للاستئناف"],
  "Skip duplicates": ["Ignorer les doublons", "Пропускать дубликаты", "중복 건너뛰기", "تخطي التكرارات"],
  "Keep duplicate paths": ["Conserver les chemins en double", "Сохранять пути дубликатов", "중복 경로 유지", "الاحتفاظ بمسارات التكرار"],
  "Verify after copy": ["Vérifier après copie", "Проверять после копирования", "복사 후 검증", "التحقق بعد النسخ"],
  "Preserve modified time": ["Conserver la date de modification", "Сохранять время изменения", "수정 시간 유지", "الاحتفاظ بوقت التعديل"],
  "Preserve timestamps": ["Conserver les horodatages", "Сохранять отметки времени", "타임스탬프 유지", "الاحتفاظ بالطوابع الزمنية"],
  "Scan again": ["Analyser à nouveau", "Сканировать снова", "다시 검사", "فحص مرة أخرى"],
  "Scan and deduplicate": ["Analyser et dédupliquer", "Сканировать и удалять дубликаты", "검사 및 중복 제거", "فحص وإزالة التكرار"],
  "Start backup and verify": ["Démarrer la sauvegarde et vérifier", "Начать копирование и проверку", "백업 및 검증 시작", "بدء النسخ والتحقق"],
  "Backup complete and verified": ["Sauvegarde terminée et vérifiée", "Копия завершена и проверена", "백업 및 검증 완료", "اكتمل النسخ وتم التحقق"],
  "Backup complete without read-back verification": ["Sauvegarde terminée sans relecture", "Копия завершена без обратной проверки", "다시 읽기 검증 없이 백업 완료", "اكتمل النسخ دون تحقق بالإعادة"],
  "Create next task": ["Créer la tâche suivante", "Создать следующую задачу", "다음 작업 만들기", "إنشاء المهمة التالية"],
  "Scan complete. Backup plan ready.": ["Analyse terminée. Plan de sauvegarde prêt.", "Сканирование завершено. План готов.", "검사 완료. 백업 계획이 준비되었습니다.", "اكتمل الفحص. خطة النسخ جاهزة."],
  "No duplicates found": ["Aucun doublon trouvé", "Дубликаты не найдены", "중복 항목이 없습니다", "لم يتم العثور على تكرارات"],
  "Analyzed": ["Analysés", "Проанализировано", "분석됨", "تم التحليل"],
  "ETA": ["Temps restant", "Осталось", "남은 시간", "الوقت المتبقي"],
  "Files": ["Fichiers", "Файлы", "파일", "الملفات"],
  "Data": ["Données", "Данные", "데이터", "البيانات"],
  "Verify": ["Vérification", "Проверка", "검증", "التحقق"],
  "Speed": ["Vitesse", "Скорость", "속도", "السرعة"],
  "Pause": ["Pause", "Пауза", "일시정지", "إيقاف مؤقت"],
  "Resume": ["Reprendre", "Продолжить", "계속", "استئناف"],
  "Total time": ["Durée totale", "Общее время", "총 시간", "الوقت الإجمالي"],
  "Completed": ["Terminé", "Завершено", "완료", "مكتمل"],
  "Review required": ["Vérification requise", "Требуется проверка", "검토 필요", "مطلوب مراجعة"],
  "Written": ["Écrit", "Записано", "작성됨", "تمت الكتابة"],
  "Effective throughput": ["Débit effectif", "Эффективная скорость", "유효 처리량", "معدل النقل الفعلي"],
  "Clear local history": ["Effacer l'historique local", "Очистить локальную историю", "로컬 기록 지우기", "مسح السجل المحلي"],
  "No task history yet": ["Aucun historique de tâche", "Истории задач пока нет", "아직 작업 기록이 없습니다", "لا يوجد سجل مهام بعد"],
  "Create backup": ["Créer une sauvegarde", "Создать копию", "백업 만들기", "إنشاء نسخة احتياطية"],
  "Interface and language": ["Interface et langue", "Интерфейс и язык", "인터페이스 및 언어", "الواجهة واللغة"],
  "Interface language": ["Langue de l'interface", "Язык интерфейса", "인터페이스 언어", "لغة الواجهة"],
  "Visual theme": ["Thème visuel", "Визуальная тема", "시각적 테마", "المظهر المرئي"],
  "Report language": ["Langue du rapport", "Язык отчёта", "보고서 언어", "لغة التقرير"],
  "Choose one language for all reports. HTML, PDF, Excel, and CSV use it directly; JSON also records localized metadata.": [
    "Choisissez une langue pour tous les rapports. HTML, PDF, Excel et CSV l'utilisent directement ; JSON conserve aussi les métadonnées localisées.",
    "Выберите один язык для всех отчётов. HTML, PDF, Excel и CSV используют его напрямую, а JSON также сохраняет локализованные метаданные.",
    "모든 보고서에 사용할 언어를 선택하세요. HTML, PDF, Excel, CSV에 직접 적용되며 JSON에도 현지화 메타데이터가 기록됩니다.",
    "اختر لغة واحدة لجميع التقارير. تستخدمها تقارير HTML وPDF وExcel وCSV مباشرة، ويسجل JSON أيضًا البيانات الوصفية المترجمة."
  ],
  "Diagnostic log": ["Journal de diagnostic", "Диагностический журнал", "진단 로그", "سجل التشخيص"],
  "Open log folder": ["Ouvrir le dossier des journaux", "Открыть папку журналов", "로그 폴더 열기", "فتح مجلد السجلات"],
  "Runtime and reports": ["Exécution et rapports", "Выполнение и отчёты", "실행 및 보고서", "التشغيل والتقارير"],
  "Automatic hardware policy": ["Stratégie matérielle automatique", "Автоматическая политика оборудования", "자동 하드웨어 정책", "سياسة الأجهزة التلقائية"],
  "Network compatibility": ["Compatibilité réseau", "Совместимость с сетью", "네트워크 호환성", "توافق الشبكة"],
  "Five report formats": ["Cinq formats de rapport", "Пять форматов отчётов", "다섯 가지 보고서 형식", "خمسة تنسيقات للتقارير"],
  "Long-transfer protection": ["Protection des transferts longs", "Защита длительных передач", "장시간 전송 보호", "حماية النقل الطويل"],
  "Connect network location": ["Connecter un emplacement réseau", "Подключить сетевое расположение", "네트워크 위치 연결", "الاتصال بموقع شبكة"],
  "SMB / UNC / mounted volumes": ["SMB / UNC / volumes montés", "SMB / UNC / смонтированные тома", "SMB / UNC / 탑재된 볼륨", "SMB / UNC / وحدات مثبتة"],
  "Protection engine ready": ["Moteur de protection prêt", "Модуль защиты готов", "보호 엔진 준비됨", "محرك الحماية جاهز"],
  "Resume and hashing engines available": ["Reprise et hachage disponibles", "Модули возобновления и хеширования доступны", "이어받기 및 해시 엔진 사용 가능", "محركا الاستئناف والتجزئة متاحان"],
  "No backup task yet": ["Aucune tâche de sauvegarde", "Задачи копирования пока нет", "아직 백업 작업이 없습니다", "لا توجد مهمة نسخ بعد"],
  "Last completed ·": ["Dernière réussite ·", "Последнее завершение ·", "마지막 완료 ·", "آخر اكتمال ·"],
  "Local": ["Local", "Локально", "로컬", "محلي"],
  "Close": ["Fermer", "Закрыть", "닫기", "إغلاق"],
  "Cancel": ["Annuler", "Отмена", "취소", "إلغاء"],
  "Save": ["Enregistrer", "Сохранить", "저장", "حفظ"],
  "Delete": ["Supprimer", "Удалить", "삭제", "حذف"],
  "Edit": ["Modifier", "Изменить", "편집", "تعديل"],
  "Run now": ["Exécuter", "Запустить", "지금 실행", "تشغيل الآن"],
  "Test": ["Tester", "Проверить", "테스트", "اختبار"],
  "Upload": ["Téléverser", "Загрузить", "업로드", "رفع"],
  "Running": ["En cours", "Выполняется", "실행 중", "قيد التشغيل"],
  "Ready": ["Prêt", "Готово", "준비됨", "جاهز"],
  "Finished": ["Terminé", "Завершено", "완료", "مكتمل"],
  "Failed": ["Échec", "Ошибка", "실패", "فشل"],
  "Unknown": ["Inconnu", "Неизвестно", "알 수 없음", "غير معروف"],
  "None": ["Aucun", "Нет", "없음", "لا شيء"],
  "Save reusable task templates and run them on schedule while the app is open.": [
    "Enregistrez des modèles et exécutez-les selon une planification tant que l'application est ouverte.",
    "Сохраняйте шаблоны и запускайте их по расписанию, пока приложение открыто.",
    "앱이 실행 중일 때 템플릿을 저장하고 일정에 따라 실행합니다.",
    "احفظ القوالب وشغّلها وفق جدول أثناء فتح التطبيق."
  ],
  "Schedules run while the app is open; a missed run is caught up once after restart.": [
    "Les planifications s'exécutent lorsque l'application est ouverte ; une exécution manquée est reprise après redémarrage.",
    "Расписания работают при открытом приложении; пропущенный запуск выполняется один раз после перезапуска.",
    "일정은 앱이 실행 중일 때 작동하며, 놓친 실행은 다시 시작한 뒤 한 번 보완됩니다.",
    "تعمل الجداول أثناء فتح التطبيق، ويتم تنفيذ تشغيل فائت مرة واحدة بعد إعادة التشغيل."
  ],
  "Create first task": ["Créer la première tâche", "Создать первую задачу", "첫 작업 만들기", "إنشاء أول مهمة"],
  "Save source folders, target folders, and verification policies for manual or scheduled runs.": [
    "Enregistrez les dossiers et les politiques de vérification pour les exécutions manuelles ou planifiées.",
    "Сохраните папки и политики проверки для ручных или плановых запусков.",
    "수동 또는 예약 실행을 위해 원본 폴더, 대상 폴더 및 검증 정책을 저장합니다.",
    "احفظ المجلدات وسياسات التحقق للتشغيل اليدوي أو المجدول."
  ],
  "Last run failed": ["La dernière exécution a échoué", "Последний запуск завершился ошибкой", "마지막 실행 실패", "فشل آخر تشغيل"],
  "Last run completed": ["Dernière exécution terminée", "Последний запуск завершён", "마지막 실행 완료", "اكتمل آخر تشغيل"],
  "Pause schedule": ["Suspendre la planification", "Приостановить расписание", "일정 일시 중지", "إيقاف الجدولة مؤقتًا"],
  "Enable schedule": ["Activer la planification", "Включить расписание", "일정 사용", "تفعيل الجدولة"],
  "Snapshot retention": ["Conservation des instantanés", "Хранение снимков", "스냅샷 보존", "الاحتفاظ باللقطات"],
  "Keep all": ["Tout conserver", "Хранить все", "모두 유지", "الاحتفاظ بالكل"],
  "Enabled": ["Activé", "Включено", "사용", "مفعّل"],
  "Disabled": ["Désactivé", "Отключено", "사용 안 함", "معطّل"],
  "Single frame": ["Image unique", "Один кадр", "단일 프레임", "إطار واحد"],
  "5-frame sequence": ["Séquence de 5 images", "Последовательность из 5 кадров", "5프레임 연속", "تسلسل من 5 إطارات"],
  "10-frame sequence": ["Séquence de 10 images", "Последовательность из 10 кадров", "10프레임 연속", "تسلسل من 10 إطارات"],
  "Native remote uploads": ["Téléversements distants natifs", "Встроенная удалённая загрузка", "기본 원격 업로드", "عمليات رفع بعيدة أصلية"],
  "SFTP, explicit FTPS, implicit FTPS, and plain FTP use their own upload engine. Files are uploaded to a remote temporary name, read back, verified, then renamed.": [
    "SFTP, FTPS explicite/implicite et FTP utilisent leur propre moteur. Les fichiers sont envoyés sous un nom temporaire, relus, vérifiés puis renommés.",
    "SFTP, явный и неявный FTPS и обычный FTP используют отдельный механизм. Файлы загружаются под временным именем, проверяются и затем переименовываются.",
    "SFTP, 명시적/암시적 FTPS 및 일반 FTP는 별도 업로드 엔진을 사용합니다. 파일은 임시 이름으로 업로드되고 다시 읽어 검증한 뒤 이름이 변경됩니다.",
    "تستخدم SFTP وFTPS الصريح والضمني وFTP محرك رفع مستقلًا. يُرفع الملف باسم مؤقت ثم يُقرأ ويُتحقق منه ويُعاد تسميته."
  ],
  "New remote": ["Nouvelle destination distante", "Новое удалённое назначение", "새 원격 대상", "هدف بعيد جديد"],
  "Passwords are stored only in the operating system credential vault. They are never written to application settings, task templates, or logs.": [
    "Les mots de passe sont stockés uniquement dans le coffre d'identifiants du système. Ils ne sont jamais écrits dans les paramètres, modèles ou journaux.",
    "Пароли хранятся только в системном хранилище учётных данных и никогда не записываются в настройки, шаблоны или журналы.",
    "비밀번호는 운영 체제 자격 증명 보관소에만 저장되며 앱 설정, 작업 템플릿 또는 로그에 기록되지 않습니다.",
    "تُحفظ كلمات المرور فقط في خزنة بيانات الاعتماد بالنظام ولا تُكتب في إعدادات التطبيق أو القوالب أو السجلات."
  ],
  "No native remote targets": ["Aucune destination distante native", "Нет встроенных удалённых назначений", "기본 원격 대상이 없습니다", "لا توجد أهداف بعيدة أصلية"],
  "Add an SFTP server first, then FTPS for encrypted compatibility, and use plain FTP only on trusted local networks.": [
    "Ajoutez d'abord un serveur SFTP, puis FTPS pour la compatibilité chiffrée. N'utilisez FTP que sur un réseau local fiable.",
    "Сначала добавьте SFTP, затем FTPS для шифрованной совместимости. Обычный FTP используйте только в доверенной локальной сети.",
    "먼저 SFTP를 추가하고 암호화 호환성을 위해 FTPS를 사용하세요. 일반 FTP는 신뢰할 수 있는 로컬 네트워크에서만 사용하십시오.",
    "أضف خادم SFTP أولًا ثم FTPS للتوافق المشفر، واستخدم FTP العادي فقط في شبكة محلية موثوقة."
  ],
  "Testing connection…": ["Test de connexion…", "Проверка подключения…", "연결 테스트 중…", "جارٍ اختبار الاتصال…"],
  "Connection, authentication, and remote directory check succeeded": [
    "Connexion, authentification et vérification du dossier distant réussies",
    "Подключение, проверка подлинности и удалённого каталога выполнены",
    "연결, 인증 및 원격 폴더 확인 성공",
    "نجح الاتصال والمصادقة وفحص المجلد البعيد"
  ],
  "Remote root": ["Racine distante", "Удалённый корень", "원격 루트", "الجذر البعيد"],
  "Password": ["Mot de passe", "Пароль", "비밀번호", "كلمة المرور"],
  "Name": ["Nom", "Имя", "이름", "الاسم"],
  "Protocol": ["Protocole", "Протокол", "프로토콜", "البروتوكول"],
  "Server": ["Serveur", "Сервер", "서버", "الخادم"],
  "Port": ["Port", "Порт", "포트", "المنفذ"],
  "Username": ["Nom d'utilisateur", "Имя пользователя", "사용자 이름", "اسم المستخدم"],
  "Expected SHA-256 host key": ["Empreinte SHA-256 attendue de l'hôte", "Ожидаемый отпечаток хоста SHA-256", "예상 SHA-256 호스트 키", "مفتاح المضيف المتوقع SHA-256"],
  "Plain FTP sends credentials and file data without encryption. Use it only on a trusted local network.": [
    "FTP transmet les identifiants et les fichiers sans chiffrement. Utilisez-le uniquement sur un réseau local fiable.",
    "Обычный FTP передаёт учётные данные и файлы без шифрования. Используйте только в доверенной локальной сети.",
    "일반 FTP는 자격 증명과 파일 데이터를 암호화하지 않습니다. 신뢰할 수 있는 로컬 네트워크에서만 사용하십시오.",
    "يرسل FTP بيانات الاعتماد والملفات دون تشفير. استخدمه فقط في شبكة محلية موثوقة."
  ],
  "SSH host key is not pinned. Run a connection test, then save the returned SHA-256 fingerprint for production use.": [
    "La clé de l'hôte SSH n'est pas épinglée. Testez la connexion puis enregistrez l'empreinte SHA-256 pour la production.",
    "Ключ SSH-хоста не закреплён. Выполните проверку и сохраните отпечаток SHA-256 для рабочего использования.",
    "SSH 호스트 키가 고정되지 않았습니다. 연결 테스트 후 반환된 SHA-256 지문을 저장하십시오.",
    "مفتاح مضيف SSH غير مثبت. اختبر الاتصال ثم احفظ بصمة SHA-256 للاستخدام الإنتاجي."
  ],
  "Invalid FTPS certificates are accepted for this profile. Use only with local or explicitly trusted test servers.": [
    "Ce profil accepte des certificats FTPS invalides. Utilisez-le uniquement avec des serveurs de test fiables.",
    "Этот профиль принимает недействительные сертификаты FTPS. Используйте только с доверенными тестовыми серверами.",
    "이 프로필은 유효하지 않은 FTPS 인증서를 허용합니다. 신뢰할 수 있는 테스트 서버에만 사용하십시오.",
    "يقبل هذا الملف شهادات FTPS غير صالحة. استخدمه فقط مع خوادم اختبار موثوقة."
  ],
  "Remote task folder": ["Dossier distant de la tâche", "Удалённая папка задачи", "원격 작업 폴더", "مجلد المهمة البعيد"],
  "Local sources": ["Sources locales", "Локальные источники", "로컬 원본", "المصادر المحلية"],
  "Choose folders": ["Choisir des dossiers", "Выбрать папки", "폴더 선택", "اختيار المجلدات"],
  "Start upload": ["Démarrer le téléversement", "Начать загрузку", "업로드 시작", "بدء الرفع"],
  "Read back and verify": ["Relire et vérifier", "Прочитать и проверить", "다시 읽고 검증", "إعادة القراءة والتحقق"],
  "Overwrite existing files": ["Remplacer les fichiers existants", "Перезаписывать существующие файлы", "기존 파일 덮어쓰기", "استبدال الملفات الحالية"],
  "Standard": ["Standard", "Стандартный", "표준", "قياسي"],
  "Terminal": ["Terminal", "Терминал", "터미널", "الطرفية"],
  "Gitee mirror": ["Miroir Gitee", "Зеркало Gitee", "Gitee 미러", "مرآة Gitee"],
  "Development preview": ["Aperçu du développement", "Предварительная версия", "개발 미리보기", "معاينة التطوير"],
  "Give every file": ["Donnez à chaque fichier", "Дайте каждому файлу", "모든 파일을", "امنح كل ملف"],
  "reliable copy.": ["une copie fiable.", "надёжную копию.", "안정적인 사본.", "نسخة موثوقة."],
  "a reliable copy.": ["une copie fiable.", "надёжную копию.", "안정적인 사본으로 보관하세요.", "نسخة موثوقة."],
  "Find duplicate content, tune concurrency to hardware throughput, and verify with the selected content fingerprint.": [
    "Trouvez les doublons, adaptez la concurrence au débit du matériel et vérifiez avec l'empreinte sélectionnée.",
    "Находите дубликаты, согласуйте параллелизм с пропускной способностью оборудования и проверяйте выбранным отпечатком.",
    "중복 콘텐츠를 찾고 하드웨어 처리량에 맞춰 동시성을 조정한 뒤 선택한 콘텐츠 지문으로 검증합니다.",
    "اكتشف المحتوى المكرر واضبط التوازي وفق سرعة الأجهزة وتحقق ببصمة المحتوى المحددة."
  ],
  "Start first backup": ["Démarrer la première sauvegarde", "Начать первую резервную копию", "첫 백업 시작", "بدء أول نسخة احتياطية"],
  "Add network target": ["Ajouter une cible réseau", "Добавить сетевое назначение", "네트워크 대상 추가", "إضافة هدف شبكة"],
  "Integrity first": ["Intégrité avant tout", "Целостность прежде всего", "무결성 우선", "السلامة أولًا"],
  "Copy → read back → compare": ["Copier → relire → comparer", "Копировать → прочитать → сравнить", "복사 → 다시 읽기 → 비교", "نسخ ← إعادة قراءة ← مقارنة"],
  "Protected files": ["Fichiers protégés", "Защищённые файлы", "보호된 파일", "الملفات المحمية"],
  "Checked with selected hash": ["Vérifié avec l'algorithme sélectionné", "Проверено выбранным хешем", "선택한 해시로 검증", "تم التحقق بالتجزئة المحددة"],
  "Total written": ["Total écrit", "Всего записано", "총 작성량", "إجمالي المكتوب"],
  "Across all destinations": ["Toutes destinations", "По всем назначениям", "모든 대상 합계", "عبر جميع الوجهات"],
  "Duplicates found": ["Doublons détectés", "Найдены дубликаты", "발견된 중복", "التكرارات المكتشفة"],
  "Can be skipped after scanning": ["Peuvent être ignorés après analyse", "Можно пропустить после сканирования", "검사 후 건너뛸 수 있음", "يمكن تخطيها بعد الفحص"],
  "Four steps to a reliable backup": ["Quatre étapes pour une sauvegarde fiable", "Четыре шага к надёжной копии", "안정적인 백업을 위한 4단계", "أربع خطوات لنسخة احتياطية موثوقة"],
  "Open workspace": ["Ouvrir l'espace de travail", "Открыть рабочее пространство", "작업 공간 열기", "فتح مساحة العمل"],
  "Select paths": ["Sélectionner les chemins", "Выбрать пути", "경로 선택", "اختيار المسارات"],
  "One or more source folders": ["Un ou plusieurs dossiers sources", "Одна или несколько исходных папок", "하나 이상의 원본 폴더", "مجلد مصدر واحد أو أكثر"],
  "Scan duplicates": ["Analyser les doublons", "Сканировать дубликаты", "중복 검사", "فحص التكرارات"],
  "Size pre-filter + content hash": ["Préfiltre par taille + empreinte", "Предварительный фильтр по размеру + хеш", "크기 사전 필터 + 콘텐츠 해시", "تصفية أولية حسب الحجم + تجزئة المحتوى"],
  "Parallel copy": ["Copie parallèle", "Параллельное копирование", "병렬 복사", "نسخ متوازٍ"],
  "Hardware-aware strategy": ["Stratégie adaptée au matériel", "Стратегия с учётом оборудования", "하드웨어 맞춤 전략", "استراتيجية حسب الأجهزة"],
  "Verification report": ["Rapport de vérification", "Отчёт о проверке", "검증 보고서", "تقرير التحقق"],
  "Tuned for real hardware": ["Optimisé pour le matériel réel", "Оптимизировано для реального оборудования", "실제 하드웨어에 최적화", "محسّن للأجهزة الفعلية"],
  "External drive": ["Disque externe", "Внешний диск", "외장 드라이브", "قرص خارجي"],
  "Large files stream in chunks with a checkpoint every 256 MB and up to 3 automatic retries.": [
    "Les gros fichiers sont copiés par blocs avec un point de reprise tous les 256 Mo et jusqu'à 3 nouvelles tentatives.",
    "Большие файлы копируются частями с контрольной точкой каждые 256 МБ и до 3 автоматических повторов.",
    "대용량 파일은 256MB마다 체크포인트를 만들고 최대 3회 자동 재시도하며 스트리밍됩니다.",
    "تُنقل الملفات الكبيرة على شكل مقاطع مع نقطة استئناف كل 256 ميجابايت وحتى 3 محاولات تلقائية."
  ],
  "Recent tasks": ["Tâches récentes", "Последние задачи", "최근 작업", "المهام الأخيرة"],
  "View all": ["Tout voir", "Показать все", "모두 보기", "عرض الكل"],
  "Verified": ["Vérifié", "Проверено", "검증됨", "تم التحقق"],
  "target backup": ["sauvegarde de la cible", "резервная копия назначения", "대상 백업", "نسخة النسخ الاحتياطي للهدف"],
  "file ·": ["fichier ·", "файл ·", "파일 ·", "ملف ·"],
  "Change menus, status text, and action guidance.": [
    "Modifiez les menus, les états et les instructions.",
    "Изменяйте меню, состояния и подсказки.",
    "메뉴, 상태 텍스트 및 작업 안내를 변경합니다.",
    "غيّر القوائم ونصوص الحالة وإرشادات الإجراءات."
  ],
  "Lattice uses color blocks; Terminal uses a phosphor-green CRT interface.": [
    "Lattice utilise des blocs de couleur ; Terminal utilise une interface CRT vert phosphorescent.",
    "Lattice использует цветовые блоки; Terminal использует фосфорно-зелёный интерфейс CRT.",
    "Lattice는 색상 블록을 사용하고 Terminal은 형광 녹색 CRT 인터페이스를 사용합니다.",
    "يستخدم Lattice كتلًا ملونة، بينما تستخدم Terminal واجهة CRT خضراء متوهجة."
  ],
  "Include hidden files": ["Inclure les fichiers masqués", "Включать скрытые файлы", "숨김 파일 포함", "تضمين الملفات المخفية"],
  "Include hidden files and folders that start with a dot.": [
    "Analyser les fichiers et dossiers masqués commençant par un point.",
    "Сканировать скрытые файлы и папки, начинающиеся с точки.",
    "점으로 시작하는 숨김 파일과 폴더를 검사합니다.",
    "فحص الملفات والمجلدات المخفية التي تبدأ بنقطة."
  ],
  "Skip zero-byte files": ["Ignorer les fichiers vides", "Пропускать файлы нулевого размера", "0바이트 파일 건너뛰기", "تخطي الملفات الفارغة"],
  "Reduce scan noise from large numbers of empty files.": [
    "Réduit le bruit d'analyse causé par de nombreux fichiers vides.",
    "Снижает шум сканирования от большого количества пустых файлов.",
    "많은 빈 파일로 인한 검사 노이즈를 줄입니다.",
    "يقلل ضوضاء الفحص الناتجة عن كثرة الملفات الفارغة."
  ],
  "Advanced filters": ["Filtres avancés", "Дополнительные фильтры", "고급 필터", "عوامل تصفية متقدمة"],
  "Exclusion rules": ["Règles d'exclusion", "Правила исключения", "제외 규칙", "قواعد الاستبعاد"],
  "Exclusion rules (one per line; * and ? wildcards supported)": ["Règles d'exclusion (une par ligne ; caractères * et ? pris en charge)", "Правила исключения (по одному в строке; поддерживаются подстановки * и ?)", "제외 규칙(줄당 하나, * 및 ? 와일드카드 지원)", "قواعد الاستبعاد (قاعدة في كل سطر؛ تدعم أحرف البدل * و?)"],
  "One rule per line; * and ? wildcards match relative paths and file names inside source folders, e.g. *.tmp, node_modules.": ["Une règle par ligne ; les caractères * et ? correspondent aux chemins relatifs et noms de fichiers dans les dossiers source, par ex. *.tmp, node_modules.", "Одно правило на строку; подстановки * и ? сопоставляются с относительными путями и именами файлов в исходных папках, например *.tmp, node_modules.", "줄당 규칙 하나; * 및 ? 와일드카드는 원본 폴더 내 상대 경로와 파일 이름에 적용됩니다(예: *.tmp, node_modules).", "قاعدة واحدة في كل سطر؛ تطابق أحرف البدل * و? المسارات النسبية وأسماء الملفات داخل مجلدات المصدر، مثل *.tmp وnode_modules."],
  "Maximum file size (MB)": ["Taille maximale de fichier (Mo)", "Максимальный размер файла (МБ)", "최대 파일 크기(MB)", "الحد الأقصى لحجم الملف (ميغابايت)"],
  "Maximum file size (MB, 0 = unlimited)": ["Taille maximale de fichier (Mo, 0 = illimité)", "Максимальный размер файла (МБ, 0 = без ограничений)", "최대 파일 크기(MB, 0 = 무제한)", "الحد الأقصى لحجم الملف (ميغابايت، 0 = بلا حد)"],
  "Files larger than this are skipped; 0 means no limit.": ["Les fichiers plus volumineux sont ignorés ; 0 signifie aucune limite.", "Файлы больше этого размера пропускаются; 0 означает отсутствие ограничения.", "이보다 큰 파일은 건너뜁니다. 0은 제한 없음을 뜻합니다.", "تُتخطى الملفات الأكبر من ذلك؛ ويعني 0 عدم وجود حد."],
  "Skip system folders": ["Ignorer les dossiers système", "Пропускать системные папки", "시스템 폴더 건너뛰기", "تخطي مجلدات النظام"],
  "Automatically skip system maintenance folders such as $RECYCLE.BIN, System Volume Information, and trash bins.": ["Ignorer automatiquement les dossiers de maintenance système comme $RECYCLE.BIN, System Volume Information et les corbeilles.", "Автоматически пропускать системные служебные папки, такие как $RECYCLE.BIN, System Volume Information и корзины.", "$RECYCLE.BIN, System Volume Information, 휴지통 등 시스템 유지 관리 폴더를 자동으로 건너뜁니다.", "تخطي مجلدات صيانة النظام تلقائيًا مثل $RECYCLE.BIN وSystem Volume Information وسلال المحذوفات."],
  "Default duplicate policy": ["Politique de doublons par défaut", "Политика дубликатов по умолчанию", "기본 중복 정책", "سياسة التكرار الافتراضية"],
  "Can be changed before each task.": ["Modifiable avant chaque tâche.", "Можно изменить перед каждой задачей.", "각 작업 전에 변경할 수 있습니다.", "يمكن تغييرها قبل كل مهمة."],
  "Skip": ["Ignorer", "Пропустить", "건너뛰기", "تخطي"],
  "Keep": ["Conserver", "Сохранять", "유지", "الاحتفاظ"],
  "Copy verification": ["Vérification de la copie", "Проверка копии", "복사 검증", "التحقق من النسخ"],
  "Verify content after copy": ["Vérifier le contenu après copie", "Проверять содержимое после копирования", "복사 후 콘텐츠 검증", "التحقق من المحتوى بعد النسخ"],
  "Reads destination files back after copying. Large jobs can take nearly twice as long; disabling reduces delivery time.": [
    "Relit les fichiers cibles après la copie. Les gros travaux peuvent prendre presque deux fois plus de temps ; désactiver réduit le délai.",
    "Перечитывает файлы назначения после копирования. Большие задания могут выполняться почти вдвое дольше; отключение сокращает время.",
    "복사 후 대상 파일을 다시 읽습니다. 큰 작업은 거의 두 배 오래 걸릴 수 있으며 끄면 전송 시간을 줄일 수 있습니다.",
    "يعيد قراءة ملفات الهدف بعد النسخ. قد تستغرق المهام الكبيرة وقتًا يقارب الضعف، بينما يقلل التعطيل مدة التسليم."
  ],
  "Current": ["Actuel", "Текущий", "현재", "الحالي"],
  "Used for both deduplication and read-back verification. MD5: 128-bit, SHA-1: 160-bit, SHA-256: 256-bit.": [
    "Utilisé pour la déduplication et la vérification par relecture. MD5 : 128 bits, SHA-1 : 160 bits, SHA-256 : 256 bits.",
    "Используется для дедупликации и обратной проверки. MD5: 128 бит, SHA-1: 160 бит, SHA-256: 256 бит.",
    "중복 제거와 다시 읽기 검증에 사용됩니다. MD5: 128비트, SHA-1: 160비트, SHA-256: 256비트.",
    "يُستخدم لإزالة التكرار والتحقق بالإعادة. MD5: 128 بت، SHA-1: 160 بت، SHA-256: 256 بت."
  ],
  "Video still mode": ["Mode d'image fixe vidéo", "Режим видеокадров", "비디오 정지 화면 모드", "وضع لقطات الفيديو"],
  "Capture a short consecutive frame sequence from a random point in the video for clearer visual review.": [
    "Capture une courte séquence consécutive à un point aléatoire de la vidéo pour faciliter la vérification visuelle.",
    "Захватывает короткую последовательность кадров из случайной точки видео для визуальной проверки.",
    "비디오의 임의 지점에서 짧은 연속 프레임을 캡처하여 시각적으로 확인할 수 있습니다.",
    "يلتقط تسلسلًا قصيرًا من الإطارات المتتالية من نقطة عشوائية في الفيديو لمراجعة بصرية أوضح."
  ],
  "Restore the source modified time after verification.": [
    "Restaure la date de modification source après vérification.",
    "Восстанавливает время изменения источника после проверки.",
    "검증 후 원본 수정 시간을 복원합니다.",
    "يستعيد وقت تعديل المصدر بعد التحقق."
  ],
  "Safe write workflow": ["Processus d'écriture sécurisé", "Безопасный процесс записи", "안전한 쓰기 흐름", "سير كتابة آمن"],
  "Each file is written to a temporary copy and renamed only after verification. Conflicts are never overwritten automatically.": [
    "Chaque fichier est d'abord écrit dans une copie temporaire et renommé seulement après vérification. Les conflits ne sont jamais écrasés automatiquement.",
    "Каждый файл сначала записывается во временную копию и переименовывается только после проверки. Конфликты никогда не перезаписываются автоматически.",
    "각 파일은 임시 복사본에 먼저 기록되고 검증된 후에만 이름이 변경됩니다. 충돌 파일은 자동으로 덮어쓰지 않습니다.",
    "يُكتب كل ملف أولًا في نسخة مؤقتة ولا يُعاد تسميته إلا بعد التحقق. لا تُستبدل التعارضات تلقائيًا."
  ],
  "Selects 1–3 file streams and a 1–8MB buffer based on target type.": [
    "Choisit 1 à 3 flux et un tampon de 1 à 8 Mo selon le type de cible.",
    "Выбирает от 1 до 3 файловых потоков и буфер 1–8 МБ по типу назначения.",
    "대상 유형에 따라 1~3개 파일 스트림과 1~8MB 버퍼를 선택합니다.",
    "يختار من 1 إلى 3 تدفقات ملفات ومخزنًا من 1 إلى 8 ميجابايت حسب نوع الهدف."
  ],
  "SMB / UNC use OS mounts; SFTP, FTPS, and FTP use the native transfer layer and system credential vault.": [
    "SMB / UNC utilisent les montages du système ; SFTP, FTPS et FTP utilisent la couche native et le coffre d'identifiants.",
    "SMB / UNC используют монтирование ОС; SFTP, FTPS и FTP используют встроенный уровень передачи и системное хранилище учётных данных.",
    "SMB / UNC는 운영 체제 탑재를 사용하고 SFTP, FTPS, FTP는 기본 전송 계층과 시스템 자격 증명 보관소를 사용합니다.",
    "تستخدم SMB / UNC نقاط التثبيت بالنظام، بينما تستخدم SFTP وFTPS وFTP طبقة النقل الأصلية وخزنة بيانات الاعتماد."
  ],
  "Generates HTML, PDF, Excel, JSON, and CSV; media reports include stills and A/V metadata.": [
    "Génère des rapports HTML, PDF, Excel, JSON et CSV ; les rapports média incluent des images et les métadonnées A/V.",
    "Создаёт HTML, PDF, Excel, JSON и CSV; медиаотчёты включают кадры и метаданные A/V.",
    "HTML, PDF, Excel, JSON 및 CSV를 생성하며 미디어 보고서에는 정지 화면과 A/V 메타데이터가 포함됩니다.",
    "ينشئ تقارير HTML وPDF وExcel وJSON وCSV، وتتضمن تقارير الوسائط اللقطات وبيانات A/V الوصفية."
  ],
  "Large files stream in chunks, preserve checkpoints, retry on errors, and are never loaded into memory at once.": [
    "Les gros fichiers sont lus par blocs, les points de reprise sont conservés, les erreurs sont réessayées et le fichier entier n'est jamais chargé en mémoire.",
    "Большие файлы читаются частями, контрольные точки сохраняются, ошибки повторяются, а весь файл никогда не загружается в память.",
    "대용량 파일은 블록 단위로 스트리밍되고 체크포인트가 유지되며 오류 시 재시도하고 파일 전체를 메모리에 올리지 않습니다.",
    "تُنقل الملفات الكبيرة على شكل مقاطع مع حفظ نقاط الاستئناف وإعادة المحاولة عند الأخطاء، ولا تُحمّل كاملة في الذاكرة."
  ],
  "Duplicate analysis": ["Analyse des doublons", "Анализ дубликатов", "중복 분석", "تحليل التكرارات"],
  "Find duplicate content": ["Trouver le contenu en double", "Поиск повторяющегося содержимого", "중복 콘텐츠 찾기", "العثور على المحتوى المكرر"],
  "Immutable snapshots and retention": ["Instantanés immuables et conservation", "Неизменяемые снимки и хранение", "불변 스냅샷 및 보존", "لقطات غير قابلة للتغيير وسياسة الاحتفاظ"],
  "Each run creates an immutable snapshot. Unchanged files prefer same-volume hard links; unsupported network targets fall back to a full copy. Old snapshots are retained unless cleanup is enabled.": [
    "Chaque exécution crée un instantané immuable. Les fichiers inchangés privilégient les liens physiques du même volume ; les cibles réseau non compatibles utilisent une copie complète. Les anciens instantanés sont conservés sauf si le nettoyage est activé.",
    "Каждый запуск создаёт неизменяемый снимок. Для неизменённых файлов используются жёсткие ссылки в пределах тома; неподдерживаемые сетевые назначения получают полную копию. Старые снимки сохраняются, если очистка не включена.",
    "각 실행은 변경되지 않는 스냅샷을 만듭니다. 변경되지 않은 파일은 같은 볼륨의 하드 링크를 우선 사용하고, 지원되지 않는 네트워크 대상은 전체 복사로 대체합니다. 정리를 켜지 않으면 이전 스냅샷을 모두 보존합니다.",
    "تنشئ كل عملية تشغيل لقطة غير قابلة للتغيير. تُفضّل الملفات غير المتغيرة الروابط الصلبة على المجلد نفسه، وتستخدم الوجهات الشبكية غير المدعومة نسخًا كاملًا. تبقى اللقطات القديمة إلا إذا فُعّل التنظيف."
  ],
  "Enable old snapshot cleanup": ["Activer le nettoyage des anciens instantanés", "Включить очистку старых снимков", "이전 스냅샷 정리 사용", "تفعيل تنظيف اللقطات القديمة"],
  "Keep recent snapshots": ["Nombre d'instantanés à conserver", "Хранить последние снимки", "최근 스냅샷 보존 수", "عدد اللقطات الحديثة المحفوظة"],
  "Example: Daily media backup to NAS": ["Exemple : sauvegarde quotidienne des médias vers un NAS", "Пример: ежедневная копия медиа на NAS", "예: NAS로 매일 미디어 백업", "مثال: نسخ الوسائط يوميًا إلى NAS"],
  "Enter a local, UNC, or mapped-drive path": ["Saisissez un chemin local, UNC ou un lecteur mappé", "Введите локальный путь, UNC или подключённый диск", "로컬, UNC 또는 매핑된 드라이브 경로를 입력하세요", "أدخل مسارًا محليًا أو UNC أو قرصًا معيّنًا"],
  "Enter a local, UNC, NAS, or sync-folder path": ["Saisissez un chemin local, UNC, NAS ou un dossier synchronisé", "Введите локальный путь, UNC, NAS или папку синхронизации", "로컬, UNC, NAS 또는 동기화 폴더 경로를 입력하세요", "أدخل مسارًا محليًا أو UNC أو NAS أو مجلد مزامنة"],
  "Run daily or weekly; manual runs remain available when disabled.": ["Exécution quotidienne ou hebdomadaire ; le lancement manuel reste disponible lorsque la planification est désactivée.", "Запуск ежедневно или еженедельно; при отключении ручной запуск остаётся доступен.", "매일 또는 매주 실행할 수 있으며 일정을 끄더라도 수동 실행은 가능합니다.", "شغّلها يوميًا أو أسبوعيًا، ويظل التشغيل اليدوي متاحًا عند التعطيل."],
  "Leave empty to use the automatic Lattice Snapshots group": ["Laissez vide pour utiliser le groupe automatique Lattice Snapshots", "Оставьте пустым для автоматической группы Lattice Snapshots", "비워 두면 자동 Lattice Snapshots 그룹을 사용합니다", "اتركه فارغًا لاستخدام مجموعة Lattice Snapshots التلقائية"],
  "Save paths, verification policy, and schedule. Runs do not happen while the app is closed; one missed run is caught up after restart.": [
    "Enregistrez les chemins, la vérification et la planification. Aucune exécution n'a lieu lorsque l'application est fermée ; une exécution manquée est rattrapée après redémarrage.",
    "Сохраните пути, политику проверки и расписание. При закрытом приложении запуск не выполняется; один пропущенный запуск компенсируется после перезапуска.",
    "경로, 검증 정책 및 일정을 저장합니다. 앱이 닫혀 있을 때는 실행하지 않으며, 다시 시작한 뒤 놓친 실행을 한 번 보완합니다.",
    "احفظ المسارات وسياسة التحقق والجدول. لا تعمل المهام أثناء إغلاق التطبيق، ويُعوّض تشغيل فائت واحد بعد إعادة التشغيل."
  ],
  "Today": ["Aujourd'hui", "Сегодня", "오늘", "اليوم"],
  "Pre-filter by size, then compare full content fingerprints instead of guessing from filenames.": [
    "Préfiltre par taille, puis compare les empreintes complètes au lieu de se fier aux noms de fichiers.",
    "Сначала фильтрует по размеру, затем сравнивает полные отпечатки содержимого, а не имена файлов.",
    "크기로 먼저 필터링한 뒤 파일 이름이 아니라 전체 콘텐츠 지문을 비교합니다.",
    "تُصفّى الملفات حسب الحجم أولًا ثم تُقارن بصمات المحتوى الكاملة بدل الاعتماد على أسماء الملفات."
  ],
  "During the scan,": ["Pendant l'analyse,", "Во время сканирования", "검사 중", "أثناء الفحص،"],
  "items were unreadable or skipped. Full details are included in the backup report.": [
    "éléments étaient illisibles ou ont été ignorés. Tous les détails figurent dans le rapport.",
    "элементов были недоступны или пропущены. Подробности включены в отчёт.",
    "개 항목을 읽을 수 없거나 건너뛰었습니다. 자세한 내용은 백업 보고서에 포함됩니다.",
    "عناصر تعذرت قراءتها أو تم تخطيها. ترد التفاصيل الكاملة في تقرير النسخ الاحتياطي."
  ],
  "Close notification": ["Fermer la notification", "Закрыть уведомление", "알림 닫기", "إغلاق الإشعار"],
  "Local SSD / NVMe": ["SSD / NVMe local", "Локальный SSD / NVMe", "로컬 SSD / NVMe", "SSD / NVMe محلي"],
  "SMB / LAN": ["SMB / LAN", "SMB / LAN", "SMB / LAN", "SMB / LAN"],
  "LAN / network volume": ["Volume réseau / LAN", "Сетевой том / LAN", "LAN / 네트워크 볼륨", "شبكة محلية / وحدة شبكة"],
  "Local disk": ["Disque local", "Локальный диск", "로컬 디스크", "قرص محلي"],
  "Removable drive": ["Disque amovible", "Съёмный диск", "이동식 드라이브", "قرص قابل للإزالة"],
  "MD5 · 128-bit": ["MD5 · 128 bits", "MD5 · 128 бит", "MD5 · 128비트", "MD5 · 128 بت"],
  "SHA-1 · 160-bit": ["SHA-1 · 160 bits", "SHA-1 · 160 бит", "SHA-1 · 160비트", "SHA-1 · 160 بت"],
  "XXH3 · 64-bit": ["XXH3 · 64 bits", "XXH3 · 64 бит", "XXH3 · 64비트", "XXH3 · 64 بت"],
  "No backup history yet": ["Aucun historique de sauvegarde", "Истории копирования пока нет", "아직 백업 기록이 없습니다", "لا يوجد سجل نسخ احتياطي بعد"],
  "Speed, verification results, and reports will appear here after the first task.": [
    "La vitesse, les résultats de vérification et les rapports apparaîtront ici après la première tâche.",
    "После первой задачи здесь появятся скорость, результаты проверки и отчёты.",
    "첫 작업이 끝나면 속도, 검증 결과 및 보고서가 여기에 표시됩니다.",
    "ستظهر السرعة ونتائج التحقق والتقارير هنا بعد إكمال أول مهمة."
  ],
  "Check required": ["Vérification requise", "Требуется проверка", "확인 필요", "يلزم الفحص"],
  "Add multiple folders; duplicate content is matched across all of them.": [
    "Ajoutez plusieurs dossiers ; les doublons sont détectés dans l'ensemble.",
    "Добавьте несколько папок; дубликаты определяются между всеми ними.",
    "여러 폴더를 추가하면 모든 폴더를 통틀어 중복 콘텐츠를 찾습니다.",
    "أضف عدة مجلدات، وسيتم اكتشاف المحتوى المكرر بينها جميعًا."
  ],
  "Write to multiple targets at once, with independent copy and verification for each target.": [
    "Écrivez simultanément vers plusieurs cibles, avec copie et vérification indépendantes pour chacune.",
    "Записывайте сразу на несколько назначений, независимо копируя и проверяя каждое.",
    "여러 대상에 동시에 쓰고 각 대상별로 복사와 검증을 독립적으로 수행합니다.",
    "اكتب إلى عدة أهداف في وقت واحد مع نسخ وتحقق مستقلين لكل هدف."
  ],
  "Select folders to back up": ["Sélectionner les dossiers à sauvegarder", "Выбрать папки для копирования", "백업할 폴더 선택", "اختيار المجلدات المراد نسخها"],
  "Local disks, external drives, and mounted network folders": ["Disques locaux, disques externes et dossiers réseau montés", "Локальные диски, внешние диски и смонтированные сетевые папки", "로컬 디스크, 외장 드라이브 및 탑재된 네트워크 폴더", "أقراص محلية وأقراص خارجية ومجلدات شبكة مثبتة"],
  "Browse folders": ["Parcourir les dossiers", "Обзор папок", "폴더 찾아보기", "استعراض المجلدات"],
  "Enter UNC / network path": ["Saisir un chemin UNC / réseau", "Введите путь UNC / сети", "UNC / 네트워크 경로 입력", "إدخال مسار UNC / شبكة"],
  "Skip empty files": ["Ignorer les fichiers vides", "Пропускать пустые файлы", "빈 파일 건너뛰기", "تخطي الملفات الفارغة"],
  "Select one or more target folders": ["Sélectionner un ou plusieurs dossiers cibles", "Выберите одну или несколько целевых папок", "하나 이상의 대상 폴더 선택", "اختيار مجلد هدف واحد أو أكثر"],
  "Local, portable, and mounted NAS drives": ["Disques locaux, portables et NAS montés", "Локальные, переносные и смонтированные NAS-диски", "로컬, 휴대용 및 탑재된 NAS 드라이브", "أقراص محلية ومحمولة وأقراص NAS مثبتة"],
  "Browse targets": ["Parcourir les cibles", "Обзор назначений", "대상 찾아보기", "استعراض الأهداف"],
  "Enter UNC / mapped drive target": ["Saisir une cible UNC / lecteur mappé", "Введите UNC / подключённый диск", "UNC / 매핑된 드라이브 대상 입력", "إدخال هدف UNC / قرص معيّن"],
  "Add another source folder": ["Ajouter un autre dossier source", "Добавить ещё одну исходную папку", "원본 폴더 추가", "إضافة مجلد مصدر آخر"],
  "Add target": ["Ajouter une cible", "Добавить назначение", "대상 추가", "إضافة هدف"],
  "Enter target path manually": ["Saisir manuellement le chemin cible", "Ввести путь назначения вручную", "대상 경로 직접 입력", "إدخال مسار الهدف يدويًا"],
  "Remove target": ["Retirer la cible", "Удалить назначение", "대상 제거", "إزالة الهدف"],
  "Remove source folder": ["Retirer le dossier source", "Удалить исходную папку", "원본 폴더 제거", "إزالة مجلد المصدر"],
  "Integrity core · current": ["Noyau d'intégrité · actuel", "Ядро целостности · текущее", "무결성 코어 · 현재", "نواة السلامة · الحالي"],
  "Shared by duplicate detection and read-back verification. XXH3 is fastest, SHA-256 is strongest, and MD5/SHA-1 exist for legacy snapshots.": [
    "Partagé par la détection des doublons et la vérification après copie. XXH3 est le plus rapide, SHA-256 le plus robuste ; MD5 et SHA-1 servent uniquement aux anciens instantanés.",
    "Используется для дедупликации и проверки после копирования. XXH3 самый быстрый, SHA-256 самый надёжный; MD5 и SHA-1 предназначены только для старых снимков.",
    "중복 탐지와 복사 후 검증에 함께 사용됩니다. XXH3가 가장 빠르고 SHA-256이 가장 강력하며, MD5와 SHA-1은 이전 스냅샷 호환용입니다.",
    "يُستخدم لإزالة التكرار والتحقق بعد النسخ. XXH3 الأسرع وSHA-256 الأقوى، وMD5 وSHA-1 للتوافق مع اللقطات القديمة فقط."
  ],
  "Choose a random point within the video and capture a short sequence; single-frame mode captures one still.": [
    "Choisit un point aléatoire dans la vidéo et capture une courte séquence ; le mode image unique capture une seule image.",
    "Выбирает случайную точку видео и захватывает короткую последовательность; режим одного кадра создаёт один кадр.",
    "비디오의 임의 지점에서 짧은 연속 프레임을 캡처하며 단일 프레임 모드에서는 한 장만 생성합니다.",
    "يختار نقطة عشوائية في الفيديو ويلتقط تسلسلًا قصيرًا، بينما يلتقط وضع الإطار الواحد صورة واحدة."
  ],
  "Keep the first file in each duplicate group and skip the rest.": [
    "Conserve le premier fichier de chaque groupe de doublons et ignore les autres.",
    "Сохраняет первый файл в каждой группе дубликатов и пропускает остальные.",
    "각 중복 그룹의 첫 파일을 유지하고 나머지는 건너뜁니다.",
    "يحتفظ بأول ملف في كل مجموعة تكرار ويتخطى الباقي."
  ],
  "Write every path to the target for a complete mirror.": [
    "Écrit chaque chemin vers la cible pour obtenir un miroir complet.",
    "Записывает все пути в назначение для полного зеркала.",
    "모든 경로를 대상에 기록하여 완전한 미러를 만듭니다.",
    "يكتب كل مسار إلى الهدف لإنشاء نسخة مطابقة كاملة."
  ],
  "Disabled: faster, but destination content is not compared.": [
    "Désactivé : plus rapide, mais le contenu cible n'est pas comparé.",
    "Отключено: быстрее, но содержимое назначения не сравнивается.",
    "사용 안 함: 더 빠르지만 대상 콘텐츠를 비교하지 않습니다.",
    "معطّل: أسرع، لكن لا تتم مقارنة محتوى الهدف."
  ],
  "Restore the source modified time after the final copy is verified.": [
    "Restaure la date de modification source après vérification de la copie finale.",
    "Восстанавливает время изменения источника после проверки итоговой копии.",
    "최종 복사본 검증 후 원본 수정 시간을 복원합니다.",
    "يستعيد وقت تعديل المصدر بعد التحقق من النسخة النهائية."
  ],
  "e.g. MacBook Archive 2026": ["ex. MacBook Archive 2026", "например, MacBook Archive 2026", "예: MacBook Archive 2026", "مثال: MacBook Archive 2026"],
  "Each run creates a separate snapshot in the group; unfinished work keeps its resumable working directory": [
    "Chaque exécution crée un instantané distinct dans le groupe ; un travail inachevé conserve son dossier de reprise.",
    "Каждый запуск создаёт отдельный снимок в группе; незавершённая работа сохраняет каталог для возобновления.",
    "각 실행은 그룹에 별도 스냅샷을 만들며, 미완료 작업은 이어받기 작업 폴더를 유지합니다.",
    "تنشئ كل عملية لقطة منفصلة في المجموعة، ويحتفظ العمل غير المكتمل بمجلد قابل للاستئناف."
  ],
  "Scanning only reads files; it never moves, renames, or deletes source files.": [
    "L'analyse lit uniquement les fichiers ; elle ne déplace, renomme ou supprime jamais les sources.",
    "Сканирование только читает файлы и никогда не перемещает, не переименовывает и не удаляет источники.",
    "검사는 파일을 읽기만 하며 원본을 이동, 이름 변경 또는 삭제하지 않습니다.",
    "الفحص يقرأ الملفات فقط ولا ينقل ملفات المصدر أو يعيد تسميتها أو يحذفها."
  ],
  "To be written": ["À écrire", "К записи", "작성 예정", "المطلوب كتابته"],
  "Duplicate files": ["Fichiers en double", "Файлы-дубликаты", "중복 파일", "الملفات المكررة"],
  "Can save": ["Économie possible", "Можно сэкономить", "절약 가능", "يمكن توفير"],
  "Target free space": ["Espace libre des cibles", "Свободное место на целях", "대상 여유 공간", "المساحة الحرة للهدف"],
  "Not enough free space: these targets have less room than the estimated write size.": ["Espace insuffisant : l'espace libre de ces cibles est inférieur au volume estimé à écrire.", "Недостаточно места: свободного места на этих целях меньше расчётного объёма записи.", "공간이 부족합니다. 다음 대상의 여유 공간이 예상 기록량보다 적습니다.", "المساحة غير كافية: المساحة الحرة في هذه الأهداف أقل من الحجم المتوقع كتابته."],
  "Duplicate size": ["Taille des doublons", "Размер дубликатов", "중복 크기", "حجم التكرارات"],
  "Deduplication is complete. Inspect duplicate groups.": [
    "La déduplication est terminée. Consultez les groupes de doublons.",
    "Дедупликация завершена. Просмотрите группы дубликатов.",
    "중복 제거가 완료되었습니다. 중복 그룹을 확인하세요.",
    "اكتملت إزالة التكرار. راجع مجموعات التكرار."
  ],
  "files": ["fichiers", "файлы", "파일", "ملفات"],
  "will skip": ["seront ignorés", "будет пропущено", "건너뜀", "سيتم تخطي"],
  "duplicates": ["doublons", "дубликаты", "중복", "تكرارات"],
  "Estimated total time": ["Durée totale estimée", "Ожидаемое общее время", "예상 총 시간", "الوقت الإجمالي المتوقع"],
  "Based on": ["D'après", "На основе", "기준", "استنادًا إلى"],
  "parallel targets,": ["cibles parallèles,", "параллельных назначений,", "병렬 대상,", "أهداف متوازية،"],
  "content fingerprint, and current interface policy.": [
    "de l'empreinte du contenu et de la politique actuelle de l'interface.",
    "отпечатка содержимого и текущей политики интерфейсов.",
    "콘텐츠 지문 및 현재 인터페이스 정책을 반영합니다.",
    "بصمة المحتوى وسياسة الواجهة الحالية."
  ],
  "Copy only": ["Copie seule", "Только копирование", "복사만", "النسخ فقط"],
  "Read-back verify": ["Vérification par relecture", "Проверка обратным чтением", "다시 읽기 검증", "التحقق بإعادة القراءة"],
  "using measured history": ["d'après les mesures précédentes", "по результатам прошлых запусков", "측정된 이전 기록 사용", "وفق السجل المقاس"],
  "by interface type": ["selon le type d'interface", "по типу интерфейса", "인터페이스 유형 기준", "حسب نوع الواجهة"],
  "Backup complete. Review conflicts.": ["Sauvegarde terminée. Vérifiez les conflits.", "Копирование завершено. Проверьте конфликты.", "백업이 완료되었습니다. 충돌을 확인하세요.", "اكتمل النسخ. راجع التعارضات."],
  "new files": ["nouveaux fichiers", "новые файлы", "새 파일", "ملفات جديدة"],
  "verified": ["vérifiés", "проверено", "검증됨", "تم التحقق"],
  "items need review": ["éléments à vérifier", "элементов требуют проверки", "항목 검토 필요", "عناصر تحتاج إلى مراجعة"],
  "Full HTML, PDF, Excel, JSON, and CSV reports are saved to each target's": [
    "Les rapports complets HTML, PDF, Excel, JSON et CSV sont enregistrés dans le dossier",
    "Полные отчёты HTML, PDF, Excel, JSON и CSV сохранены в папке",
    "전체 HTML, PDF, Excel, JSON 및 CSV 보고서가 다음 대상 폴더에 저장되었습니다:",
    "تُحفظ تقارير HTML وPDF وExcel وJSON وCSV الكاملة في مجلد كل هدف:"
  ],
  "folder.": ["de chaque cible.", "каждого назначения.", "폴더.", "لكل هدف."],
  "No files with identical content were found": ["Aucun fichier au contenu identique n'a été trouvé", "Файлы с одинаковым содержимым не найдены", "내용이 동일한 파일을 찾지 못했습니다", "لم يتم العثور على ملفات متطابقة المحتوى"],
  "of duplicate content.": ["de contenu en double.", "повторяющегося содержимого.", "중복 콘텐츠입니다.", "من المحتوى المكرر."],
  "Run a content scan first": ["Lancez d'abord une analyse du contenu", "Сначала запустите сканирование содержимого", "먼저 콘텐츠 검사를 실행하세요", "شغّل فحص المحتوى أولًا"],
  "Deduplication groups files by size, then compares full content fingerprints.": [
    "La déduplication regroupe les fichiers par taille, puis compare les empreintes complètes.",
    "Дедупликация группирует файлы по размеру, затем сравнивает полные отпечатки.",
    "중복 제거는 크기별로 파일을 묶은 뒤 전체 콘텐츠 지문을 비교합니다.",
    "تجمع إزالة التكرار الملفات حسب الحجم ثم تقارن بصمات المحتوى الكاملة."
  ],
  "Go to scan": ["Aller à l'analyse", "Перейти к сканированию", "검사로 이동", "الانتقال إلى الفحص"],
  "The UI previews up to 50 duplicate groups. Full details are available in the backup report.": [
    "L'interface affiche jusqu'à 50 groupes de doublons. Tous les détails figurent dans le rapport.",
    "Интерфейс показывает до 50 групп дубликатов. Полные сведения доступны в отчёте.",
    "UI에는 최대 50개 중복 그룹이 표시됩니다. 전체 내용은 백업 보고서에서 확인할 수 있습니다.",
    "تعرض الواجهة حتى 50 مجموعة تكرار. التفاصيل الكاملة متاحة في تقرير النسخ الاحتياطي."
  ],
  "local task records": ["tâches locales", "локальных записей задач", "로컬 작업 기록", "سجلات مهام محلية"],
  "Report paths, destination speed, and verification results will be stored here.": [
    "Les chemins des rapports, la vitesse des cibles et les résultats de vérification seront conservés ici.",
    "Здесь будут сохранены пути отчётов, скорость назначений и результаты проверки.",
    "보고서 경로, 대상 속도 및 검증 결과가 여기에 저장됩니다.",
    "ستُحفظ هنا مسارات التقارير وسرعة الوجهات ونتائج التحقق."
  ],
  "source folders": ["dossiers sources", "исходные папки", "원본 폴더", "مجلدات مصدر"],
  "targets": ["cibles", "назначения", "대상", "أهداف"],
  "source data": ["données sources", "исходные данные", "원본 데이터", "بيانات المصدر"],
  "Selects 1–3 file streams and a 1–8 MB buffer based on target type.": [
    "Choisit 1 à 3 flux et un tampon de 1 à 8 Mo selon le type de cible.",
    "Выбирает от 1 до 3 потоков и буфер 1–8 МБ по типу назначения.",
    "대상 유형에 따라 1~3개 파일 스트림과 1~8MB 버퍼를 선택합니다.",
    "يختار من 1 إلى 3 تدفقات ملفات ومخزنًا من 1 إلى 8 ميجابايت حسب نوع الهدف."
  ],
  "The log location will be created after app startup.": [
    "L'emplacement du journal sera créé au démarrage.",
    "Расположение журнала будет создано после запуска приложения.",
    "로그 위치는 앱을 시작한 뒤 생성됩니다.",
    "سيتم إنشاء موقع السجل بعد بدء التطبيق."
  ],
  "Open current log": ["Ouvrir le journal actuel", "Открыть текущий журнал", "현재 로그 열기", "فتح السجل الحالي"],
  "Export diagnostic report": ["Exporter le rapport de diagnostic", "Экспортировать диагностический отчёт", "진단 보고서 내보내기", "تصدير تقرير التشخيص"],
  "The diagnostic file automatically redacts local paths, network addresses, IP addresses, and identifiers. Review it before uploading.": [
    "Le fichier de diagnostic masque automatiquement les chemins locaux, les adresses réseau, les adresses IP et les identifiants. Vérifiez-le avant de le téléverser.",
    "В диагностическом файле автоматически скрываются локальные пути, сетевые адреса, IP-адреса и идентификаторы. Проверьте его перед отправкой.",
    "진단 파일은 로컬 경로, 네트워크 주소, IP 주소 및 식별자를 자동으로 가립니다. 업로드하기 전에 검토하세요.",
    "يخفي ملف التشخيص تلقائيًا المسارات المحلية وعناوين الشبكة وعناوين IP والمعرّفات. راجعه قبل رفعه."
  ],
  "Diagnostic report exported. Review it before attaching it to an issue.": [
    "Rapport de diagnostic exporté. Vérifiez-le avant de le joindre à un problème.",
    "Диагностический отчёт экспортирован. Проверьте его перед прикреплением к задаче.",
    "진단 보고서를 내보냈습니다. 문제 보고서에 첨부하기 전에 검토하세요.",
    "تم تصدير تقرير التشخيص. راجعه قبل إرفاقه بتقرير مشكلة."
  ],
  "Connect SMB / network location": ["Connecter un emplacement SMB / réseau", "Подключить SMB / сетевое расположение", "SMB / 네트워크 위치 연결", "الاتصال بموقع SMB / شبكة"],
  "SMB 2/3, UNC, and OS-mounted AFP, NFS, WebDAV, and SFTP paths can be used. The OS handles credentials and the app never stores passwords.": [
    "SMB 2/3, UNC et les chemins AFP, NFS, WebDAV et SFTP montés par le système sont pris en charge. Le système gère les identifiants et l'application ne stocke jamais les mots de passe.",
    "Поддерживаются SMB 2/3, UNC и смонтированные ОС пути AFP, NFS, WebDAV и SFTP. Учётные данные обрабатывает ОС, приложение не хранит пароли.",
    "SMB 2/3, UNC 및 운영 체제에 탑재된 AFP, NFS, WebDAV, SFTP 경로를 사용할 수 있습니다. 자격 증명은 운영 체제가 관리하며 앱은 비밀번호를 저장하지 않습니다.",
    "يمكن استخدام SMB 2/3 وUNC ومسارات AFP وNFS وWebDAV وSFTP المثبتة في النظام. يتولى النظام بيانات الاعتماد ولا يحفظ التطبيق كلمات المرور."
  ],
  "Server or share path": ["Serveur ou chemin de partage", "Сервер или путь к общей папке", "서버 또는 공유 경로", "الخادم أو مسار المشاركة"],
  "Open the system network location and sign in": ["Ouvrir l'emplacement réseau du système et se connecter", "Откройте сетевое расположение системы и войдите", "시스템 네트워크 위치를 열고 로그인하세요", "افتح موقع الشبكة في النظام وسجّل الدخول"],
  "Confirm the mount in Explorer or Finder": ["Confirmer le montage dans l'Explorateur ou le Finder", "Подтвердите подключение в Проводнике или Finder", "탐색기 또는 Finder에서 탑재를 확인하세요", "أكّد التثبيت في مستكشف الملفات أو Finder"],
  "Return to New backup and add the mounted folder as a target": [" revenez à Nouvelle sauvegarde et ajoutez le dossier monté comme cible", "Вернитесь в «Новая резервная копия» и добавьте смонтированную папку как назначение", "새 백업으로 돌아가 탑재된 폴더를 대상으로 추가하세요", "ارجع إلى نسخ احتياطي جديد وأضف المجلد المثبت كهدف"],
  "Set up later": ["Configurer plus tard", "Настроить позже", "나중에 설정", "الإعداد لاحقًا"],
  "Open network location": ["Ouvrir l'emplacement réseau", "Открыть сетевое расположение", "네트워크 위치 열기", "فتح موقع الشبكة"],
  "Mount SMB / UNC here through the OS. SFTP, FTPS, and FTP are available from Remote transfer in the sidebar; passwords are stored only in the system credential vault.": [
    "Montez SMB / UNC ici via le système. SFTP, FTPS et FTP sont disponibles dans Transfert distant ; les mots de passe restent dans le coffre d'identifiants du système.",
    "Подключайте SMB / UNC через ОС. SFTP, FTPS и FTP доступны в разделе «Удалённая передача»; пароли хранятся только в системном хранилище.",
    "운영 체제를 통해 SMB / UNC를 탑재하세요. SFTP, FTPS, FTP는 원격 전송에서 사용할 수 있으며 비밀번호는 시스템 자격 증명 보관소에만 저장됩니다.",
    "ثبّت SMB / UNC عبر النظام. تتوفر SFTP وFTPS وFTP في النقل عن بُعد، وتُحفظ كلمات المرور فقط في خزنة النظام."
  ],
  "Baidu Netdisk, Quark, 115, and Aliyun Drive": ["Baidu Netdisk, Quark, 115 et Aliyun Drive", "Baidu Netdisk, Quark, 115 и Aliyun Drive", "Baidu Netdisk, Quark, 115 및 Aliyun Drive", "Baidu Netdisk وQuark و115 وAliyun Drive"],
  "If the desktop client provides a local sync folder, select it as a backup target. Official API access requires provider permission and OAuth.": [
    "Si le client de bureau fournit un dossier synchronisé local, sélectionnez-le comme cible. L'accès officiel à l'API nécessite une autorisation du fournisseur et OAuth.",
    "Если настольный клиент создаёт локальную папку синхронизации, выберите её как назначение. Официальный API требует разрешения провайдера и OAuth.",
    "데스크톱 클라이언트가 로컬 동기화 폴더를 제공하면 백업 대상으로 선택하세요. 공식 API 액세스에는 공급자 권한과 OAuth가 필요합니다.",
    "إذا وفّر تطبيق سطح المكتب مجلد مزامنة محليًا، فاختره كهدف نسخ. يتطلب الوصول الرسمي إلى API إذن المزوّد وOAuth."
  ],
  "Enter source path": ["Saisir le chemin source", "Введите путь источника", "원본 경로 입력", "إدخال مسار المصدر"],
  "Enter target path": ["Saisir le chemin cible", "Введите путь назначения", "대상 경로 입력", "إدخال مسار الهدف"],
  "This bypasses the system folder picker and avoids crashes from third-party cloud Shell extensions. Works with UNC shares, mapped drives, and local absolute paths.": [
    "Contourne le sélecteur système et évite les plantages liés aux extensions Shell des services cloud. Compatible avec UNC, lecteurs mappés et chemins locaux absolus.",
    "Обходит системный выбор папок и предотвращает сбои из-за расширений облачных проводников. Работает с UNC, подключёнными дисками и локальными абсолютными путями.",
    "시스템 폴더 선택기를 우회하여 타사 클라우드 Shell 확장으로 인한 충돌을 피합니다. UNC 공유, 매핑된 드라이브 및 로컬 절대 경로를 지원합니다.",
    "يتجاوز منتقي المجلدات بالنظام لتجنب الأعطال الناتجة عن إضافات Shell السحابية. يدعم مشاركات UNC والأقراص المعيّنة والمسارات المحلية المطلقة."
  ],
  "Full folder path": ["Chemin complet du dossier", "Полный путь к папке", "전체 폴더 경로", "مسار المجلد الكامل"],
  "Add path": ["Ajouter le chemin", "Добавить путь", "경로 추가", "إضافة المسار"],
  "Path cannot be empty": ["Le chemin ne peut pas être vide", "Путь не может быть пустым", "경로는 비워 둘 수 없습니다", "لا يمكن أن يكون المسار فارغًا"],
  "Unable to open the folder picker": ["Impossible d'ouvrir le sélecteur de dossier", "Не удалось открыть выбор папки", "폴더 선택기를 열 수 없습니다", "تعذر فتح منتقي المجلدات"],
  "Unable to add target folder": ["Impossible d'ajouter le dossier cible", "Не удалось добавить целевую папку", "대상 폴더를 추가할 수 없습니다", "تعذر إضافة مجلد الهدف"],
  "Add at least one source folder first": ["Ajoutez d'abord au moins un dossier source", "Сначала добавьте хотя бы одну исходную папку", "먼저 원본 폴더를 하나 이상 추가하세요", "أضف مجلد مصدر واحدًا على الأقل أولًا"],
  "Run a scan first": ["Lancez d'abord une analyse", "Сначала запустите сканирование", "먼저 검사를 실행하세요", "شغّل الفحص أولًا"],
  "Add at least one target folder": ["Ajoutez au moins un dossier cible", "Добавьте хотя бы одну целевую папку", "대상 폴더를 하나 이상 추가하세요", "أضف مجلد هدف واحدًا على الأقل"],
  "Starting scan engine": ["Démarrage du moteur d'analyse", "Запуск модуля сканирования", "검사 엔진 시작 중", "بدء محرك الفحص"],
  "Preparing multi-target write": ["Préparation de l'écriture multi-cible", "Подготовка записи на несколько назначений", "다중 대상 쓰기 준비 중", "تحضير الكتابة إلى عدة أهداف"],
  "Backup and integrity verification completed": ["Sauvegarde et vérification d'intégrité terminées", "Копирование и проверка целостности завершены", "백업 및 무결성 검증 완료", "اكتمل النسخ والتحقق من السلامة"],
  "Backup completed with items to review": ["Sauvegarde terminée avec des éléments à vérifier", "Копирование завершено, есть элементы для проверки", "검토할 항목과 함께 백업 완료", "اكتمل النسخ مع عناصر تحتاج إلى مراجعة"],
  "Processing folder structure": ["Traitement de l'arborescence", "Обработка структуры папок", "폴더 구조 처리 중", "معالجة بنية المجلدات"],
  "Preparing files": ["Préparation des fichiers", "Подготовка файлов", "파일 준비 중", "تحضير الملفات"],
  "The network location is open. After signing in, return here and select the mounted folder as a target.": [
    "L'emplacement réseau est ouvert. Après connexion, revenez ici et sélectionnez le dossier monté comme cible.",
    "Сетевое расположение открыто. После входа вернитесь и выберите смонтированную папку как назначение.",
    "네트워크 위치가 열렸습니다. 로그인한 뒤 돌아와 탑재된 폴더를 대상으로 선택하세요.",
    "تم فتح موقع الشبكة. بعد تسجيل الدخول عُد واختر المجلد المثبت كهدف."
  ],
  "Start backup": ["Démarrer la sauvegarde", "Начать копирование", "백업 시작", "بدء النسخ الاحتياطي"],
  "Restore": ["Restaurer", "Восстановить", "복원", "استعادة"],
  "中文": ["中文", "中文", "中文", "中文"],
  "Lattice Backup": ["Lattice Backup", "Lattice Backup", "Lattice Backup", "Lattice Backup"],
  "Select backup targets; multiple folders are allowed": ["Sélectionner les cibles de sauvegarde ; plusieurs dossiers sont autorisés", "Выберите назначения резервного копирования; можно выбрать несколько папок", "백업 대상을 선택하세요. 여러 폴더를 선택할 수 있습니다", "اختر أهداف النسخ الاحتياطي، ويمكن اختيار عدة مجلدات"],
  "A scheduled backup is running. Wait for it to finish.": ["Une sauvegarde planifiée est en cours. Attendez sa fin.", "Выполняется плановая резервная копия. Дождитесь её завершения.", "예약 백업이 실행 중입니다. 완료될 때까지 기다리세요.", "تجري نسخة احتياطية مجدولة. انتظر حتى تكتمل."],
  "Another backup task is running. Wait for it to finish.": ["Une autre tâche de sauvegarde est en cours. Attendez sa fin.", "Выполняется другая задача копирования. Дождитесь её завершения.", "다른 백업 작업이 실행 중입니다. 완료될 때까지 기다리세요.", "تجري مهمة نسخ احتياطي أخرى. انتظر حتى تكتمل."],
  "The task template is missing source or target folders.": ["Le modèle ne contient pas de dossiers sources ou cibles.", "В шаблоне отсутствуют исходные или целевые папки.", "작업 템플릿에 원본 또는 대상 폴더가 없습니다.", "قالب المهمة يفتقد مجلدات المصدر أو الهدف."],
  "Preparing remote upload": ["Préparation du téléversement distant", "Подготовка удалённой загрузки", "원격 업로드 준비 중", "تحضير الرفع البعيد"],
  "Remote upload and read-back verification completed": ["Téléversement distant et vérification par relecture terminés", "Удалённая загрузка и обратная проверка завершены", "원격 업로드 및 다시 읽기 검증 완료", "اكتمل الرفع البعيد والتحقق بإعادة القراءة"],
  "Standard UI": ["Interface standard", "Стандартный интерфейс", "표준 인터페이스", "الواجهة القياسية"],
  "Terminal UI": ["Interface Terminal", "Интерфейс Terminal", "터미널 인터페이스", "واجهة الطرفية"],
  "Use standard UI": ["Utiliser l'interface standard", "Использовать стандартный интерфейс", "표준 인터페이스 사용", "استخدام الواجهة القياسية"],
  "Use terminal UI": ["Utiliser l'interface Terminal", "Использовать интерфейс Terminal", "터미널 인터페이스 사용", "استخدام واجهة الطرفية"],
  "Lattice 0.9.0 · Development preview": ["Lattice 0.9.0 · Aperçu de développement", "Lattice 0.9.0 · Предварительная версия", "Lattice 0.9.0 · 개발 미리보기", "Lattice 0.9.0 · إصدار تطوير"],
  "3 streams · 8 MB buffer": ["3 flux · tampon de 8 Mo", "3 потока · буфер 8 МБ", "스트림 3개 · 버퍼 8MB", "3 تدفقات · مخزن 8 ميجابايت"],
  "2 streams · 4 MB buffer": ["2 flux · tampon de 4 Mo", "2 потока · буфер 4 МБ", "스트림 2개 · 버퍼 4MB", "تدفقان · مخزن 4 ميجابايت"],
  "2 streams · 1 MB buffer": ["2 flux · tampon de 1 Mo", "2 потока · буфер 1 МБ", "스트림 2개 · 버퍼 1MB", "تدفقان · مخزن 1 ميجابايت"],
  "streams ·": ["flux ·", "потоки ·", "스트림 ·", "تدفقات ·"],
  "buffer": ["tampon", "буфер", "버퍼", "مخزن"],
  "Each run creates an independent snapshot; unchanged files prefer same-volume hard links, while unsupported network targets fall back to a full copy. All old snapshots are retained by default.": [
    "Chaque exécution crée un instantané indépendant ; les fichiers inchangés privilégient les liens physiques du même volume et les cibles réseau non compatibles utilisent une copie complète. Tous les anciens instantanés sont conservés par défaut.",
    "Каждый запуск создаёт независимый снимок; неизменённые файлы используют жёсткие ссылки в пределах тома, а неподдерживаемые сетевые назначения получают полную копию. Все старые снимки по умолчанию сохраняются.",
    "각 실행은 독립 스냅샷을 만들며, 변경되지 않은 파일은 같은 볼륨의 하드 링크를 사용하고 네트워크 대상이 지원되지 않으면 전체 복사로 전환합니다. 모든 이전 스냅샷은 기본적으로 보존됩니다.",
    "تنشئ كل عملية لقطة مستقلة، وتستخدم الملفات غير المتغيرة روابط صلبة على المجلد نفسه، بينما تستخدم الوجهات الشبكية غير المدعومة نسخًا كاملًا. تبقى جميع اللقطات القديمة افتراضيًا."
  ],
  "files · total": ["fichiers · total", "файлов · всего", "파일 · 총계", "ملفات · الإجمالي"],
  "· elapsed": ["· écoulé", "· прошло", "· 경과", "· المنقضي"],
  "video": ["vidéo", "видео", "비디오", "فيديو"],
  "· audio": ["· audio", "· аудио", "· 오디오", "· صوت"],
  "· image": ["· image", "· изображение", "· 이미지", "· صورة"],
  "files, ": ["fichiers, ", "файлов, ", "개 파일, ", "ملفات، "],
  "files verified": ["fichiers vérifiés", "файлов проверено", "개 파일 검증됨", "ملفات تم التحقق منها"],
  "hard links": ["liens physiques", "жёсткие ссылки", "하드 링크", "روابط صلبة"],
  "source folders →": ["dossiers sources →", "исходные папки →", "원본 폴더 →", "مجلدات المصدر ←"],
  "FTPS · explicit TLS": ["FTPS · TLS explicite", "FTPS · явный TLS", "FTPS · 명시적 TLS", "FTPS · TLS صريح"],
  "FTPS · implicit TLS": ["FTPS · TLS implicite", "FTPS · неявный TLS", "FTPS · 암시적 TLS", "FTPS · TLS ضمني"],
  "FTP · unencrypted": ["FTP · non chiffré", "FTP · без шифрования", "FTP · 암호화 안 함", "FTP · غير مشفر"],
  "Native remote transfer layer": ["Couche de transfert distant native", "Встроенный уровень удалённой передачи", "기본 원격 전송 계층", "طبقة نقل بعيدة أصلية"],
  "SFTP, explicit FTPS, implicit FTPS, and plain FTP use an independent upload engine. Files are uploaded to a temporary remote name, read back, verified, and then renamed.": [
    "SFTP, FTPS explicite/implicite et FTP utilisent un moteur indépendant. Les fichiers sont envoyés sous un nom temporaire, relus, vérifiés puis renommés.",
    "SFTP, явный и неявный FTPS и обычный FTP используют отдельный механизм. Файлы загружаются под временным именем, проверяются и затем переименовываются.",
    "SFTP, 명시적/암시적 FTPS 및 일반 FTP는 별도 업로드 엔진을 사용합니다. 파일은 임시 이름으로 업로드되고 다시 읽어 검증한 뒤 이름이 변경됩니다.",
    "تستخدم SFTP وFTPS الصريح والضمني وFTP محرك رفع مستقلًا. يُرفع الملف باسم مؤقت ثم يُقرأ ويُتحقق منه ويُعاد تسميته."
  ],
  "New remote target": ["Nouvelle cible distante", "Новое удалённое назначение", "새 원격 대상", "هدف بعيد جديد"],
  "Passwords are stored only in the operating system credential vault and never written to settings, task templates, or logs.": [
    "Les mots de passe sont stockés uniquement dans le coffre d'identifiants du système et ne sont jamais écrits dans les paramètres, modèles ou journaux.",
    "Пароли хранятся только в системном хранилище учётных данных и никогда не записываются в настройки, шаблоны или журналы.",
    "비밀번호는 운영 체제 자격 증명 보관소에만 저장되며 앱 설정, 작업 템플릿 또는 로그에 기록되지 않습니다.",
    "تُحفظ كلمات المرور فقط في خزنة بيانات الاعتماد بالنظام ولا تُكتب في الإعدادات أو القوالب أو السجلات."
  ],
  "Add SFTP first, use FTPS for encrypted compatibility, and reserve plain FTP for trusted local networks.": [
    "Ajoutez d'abord SFTP, utilisez FTPS pour la compatibilité chiffrée et réservez FTP aux réseaux locaux fiables.",
    "Сначала добавьте SFTP, используйте FTPS для шифрованной совместимости, а обычный FTP — только в доверенных локальных сетях.",
    "먼저 SFTP를 추가하고 암호화 호환성을 위해 FTPS를 사용하세요. 일반 FTP는 신뢰할 수 있는 로컬 네트워크에서만 사용하십시오.",
    "أضف SFTP أولًا واستخدم FTPS للتوافق المشفر، واقصر FTP العادي على الشبكات المحلية الموثوقة."
  ],
  "Insecure": ["Non sécurisé", "Небезопасно", "안전하지 않음", "غير آمن"],
  "Encrypted": ["Chiffré", "Зашифровано", "암호화됨", "مشفر"],
  "The SSH host key is not pinned. Test the connection, then save the returned SHA-256 fingerprint in the profile.": [
    "La clé de l'hôte SSH n'est pas épinglée. Testez la connexion puis enregistrez l'empreinte SHA-256 renvoyée dans le profil.",
    "Ключ SSH-хоста не закреплён. Проверьте подключение и сохраните полученный отпечаток SHA-256 в профиле.",
    "SSH 호스트 키가 고정되지 않았습니다. 연결을 테스트한 뒤 반환된 SHA-256 지문을 프로필에 저장하세요.",
    "مفتاح مضيف SSH غير مثبت. اختبر الاتصال ثم احفظ بصمة SHA-256 التي تم إرجاعها في الملف."
  ],
  "This profile accepts invalid FTPS certificates. Use it only with local or explicitly trusted test servers.": [
    "Ce profil accepte des certificats FTPS invalides. Utilisez-le uniquement avec des serveurs de test locaux ou explicitement fiables.",
    "Этот профиль принимает недействительные сертификаты FTPS. Используйте только с локальными или явно доверенными тестовыми серверами.",
    "이 프로필은 유효하지 않은 FTPS 인증서를 허용합니다. 로컬 또는 명시적으로 신뢰하는 테스트 서버에만 사용하십시오.",
    "يقبل هذا الملف شهادات FTPS غير صالحة. استخدمه فقط مع خوادم اختبار محلية أو موثوقة صراحة."
  ],
  "Upload files": ["Téléverser des fichiers", "Загрузить файлы", "파일 업로드", "رفع الملفات"],
  "Test connection": ["Tester la connexion", "Проверить подключение", "연결 테스트", "اختبار الاتصال"],
  "Remote upload completed": ["Téléversement distant terminé", "Удалённая загрузка завершена", "원격 업로드 완료", "اكتمل الرفع البعيد"],
  "Upload completed with failures": ["Téléversement terminé avec des échecs", "Загрузка завершена с ошибками", "업로드 완료, 실패 항목 있음", "اكتمل الرفع مع أخطاء"],
  "Uploaded": ["Téléversés", "Загружено", "업로드됨", "تم الرفع"],
  "Resumed": ["Repris", "Возобновлено", "이어받음", "تم الاستئناف"],
  "Existing file reused": ["Fichier existant réutilisé", "Существующий файл переиспользован", "기존 파일 재사용", "أعيد استخدام ملف موجود"],
  "Plain FTP": ["FTP simple", "Обычный FTP", "일반 FTP", "FTP العادي"],
  "Enter the password.": ["Saisissez le mot de passe.", "Введите пароль.", "비밀번호를 입력하세요.", "أدخل كلمة المرور."],
  "Edit remote target": ["Modifier la cible distante", "Изменить удалённое назначение", "원격 대상 편집", "تعديل الهدف البعيد"],
  "Connection details are stored in app settings; the password is written only to the system credential vault.": [
    "Les paramètres de connexion sont enregistrés dans l'application ; le mot de passe est écrit uniquement dans le coffre du système.",
    "Параметры подключения сохраняются в настройках приложения; пароль записывается только в системное хранилище.",
    "연결 정보는 앱 설정에 저장되며 비밀번호는 시스템 자격 증명 보관소에만 기록됩니다.",
    "تُحفظ تفاصيل الاتصال في إعدادات التطبيق، وتُكتب كلمة المرور فقط في خزنة النظام."
  ],
  "Server address": ["Adresse du serveur", "Адрес сервера", "서버 주소", "عنوان الخادم"],
  "Required; stored only in the system credential vault": ["Obligatoire ; stocké uniquement dans le coffre d'identifiants du système", "Обязательно; хранится только в системном хранилище", "필수, 시스템 자격 증명 보관소에만 저장", "مطلوب، ويُحفظ فقط في خزنة النظام"],
  "Leave blank to use the password already stored in the system vault": ["Laissez vide pour utiliser le mot de passe déjà stocké dans le coffre du système", "Оставьте пустым, чтобы использовать пароль из системного хранилища", "시스템 보관소에 저장된 비밀번호를 사용하려면 비워 두세요", "اتركه فارغًا لاستخدام كلمة المرور المحفوظة في خزنة النظام"],
  "Expected SHA-256 host fingerprint": ["Empreinte SHA-256 attendue de l'hôte", "Ожидаемый SHA-256 отпечаток хоста", "예상 SHA-256 호스트 지문", "بصمة مضيف SHA-256 المتوقعة"],
  "Recommended for production. Leave blank only when another trust mechanism is in place.": [
    "Recommandé en production. Laissez vide uniquement si un autre mécanisme de confiance est présent.",
    "Рекомендуется для рабочей среды. Оставляйте пустым только при наличии другого механизма доверия.",
    "프로덕션 환경에 권장됩니다. 다른 신뢰 메커니즘이 있을 때만 비워 두세요.",
    "يوصى به في الإنتاج. اتركه فارغًا فقط عند وجود آلية ثقة أخرى."
  ],
  "Accept invalid FTPS certificates (local or self-signed test servers only)": [
    "Accepter les certificats FTPS invalides (serveurs de test locaux ou auto-signés uniquement)",
    "Принимать недействительные сертификаты FTPS (только локальные или самоподписанные тестовые серверы)",
    "유효하지 않은 FTPS 인증서 허용 (로컬 또는 자체 서명 테스트 서버만)",
    "قبول شهادات FTPS غير الصالحة (خوادم اختبار محلية أو ذاتية التوقيع فقط)"
  ],
  "Plain FTP does not encrypt credentials or file content. Use it only on a trusted local network.": [
    "FTP simple ne chiffre ni les identifiants ni le contenu. Utilisez-le uniquement sur un réseau local fiable.",
    "Обычный FTP не шифрует учётные данные и содержимое. Используйте только в доверенной локальной сети.",
    "일반 FTP는 자격 증명과 파일 콘텐츠를 암호화하지 않습니다. 신뢰할 수 있는 로컬 네트워크에서만 사용하십시오.",
    "لا يشفر FTP العادي بيانات الاعتماد أو محتوى الملفات. استخدمه فقط في شبكة محلية موثوقة."
  ],
  "Save and write to the system credential vault": ["Enregistrer et écrire dans le coffre d'identifiants du système", "Сохранить и записать в системное хранилище учётных данных", "저장하고 시스템 자격 증명 보관소에 기록", "حفظ وكتابة في خزنة بيانات اعتماد النظام"],
  "Select folders to upload": ["Sélectionner les dossiers à téléverser", "Выбрать папки для загрузки", "업로드할 폴더 선택", "اختيار المجلدات للرفع"],
  "Or enter a local file or folder path": ["Ou saisissez le chemin d'un fichier ou dossier local", "Или введите путь к локальному файлу или папке", "또는 로컬 파일/폴더 경로 입력", "أو أدخل مسار ملف أو مجلد محلي"],
  "Remote read-back verification": ["Vérification distante par relecture", "Удалённая проверка обратным чтением", "원격 다시 읽기 검증", "التحقق البعيد بإعادة القراءة"],
  "Overwrite existing remote files": ["Remplacer les fichiers distants existants", "Перезаписывать существующие удалённые файлы", "기존 원격 파일 덮어쓰기", "استبدال الملفات البعيدة الحالية"],
  "task templates": ["modèles de tâches", "шаблоны задач", "작업 템플릿", "قوالب مهام"],
  "Schedules run while the app is open; one missed run is caught up after restart.": [
    "Les planifications s'exécutent lorsque l'application est ouverte ; une exécution manquée est rattrapée après redémarrage.",
    "Расписания работают при открытом приложении; один пропущенный запуск выполняется после перезапуска.",
    "일정은 앱이 실행 중일 때 작동하며, 놓친 실행 하나는 다시 시작한 뒤 보완됩니다.",
    "تعمل الجداول أثناء فتح التطبيق، ويُعوّض تشغيل فائت واحد بعد إعادة التشغيل."
  ],
  "Next": ["Prochain", "Далее", "다음", "التالي"],
  "Sequence": ["Séquence", "Последовательность", "연속", "تسلسل"],
  "frames": ["images", "кадров", "프레임", "إطارات"],
  "Source": ["Source", "Источник", "원본", "المصدر"],
  "Target": ["Cible", "Назначение", "대상", "الهدف"],
  "Schedule time": ["Heure planifiée", "Время расписания", "예약 시간", "وقت الجدولة"],
  "Unchanged files prefer same-volume hard links; unsupported network targets fall back to a full copy. No old snapshots are deleted by default.": [
    "Les fichiers inchangés privilégient les liens physiques du même volume ; les cibles réseau non compatibles utilisent une copie complète. Aucun ancien instantané n'est supprimé par défaut.",
    "Неизменённые файлы используют жёсткие ссылки в пределах тома; неподдерживаемые сетевые назначения получают полную копию. Старые снимки по умолчанию не удаляются.",
    "변경되지 않은 파일은 같은 볼륨의 하드 링크를 사용하고 네트워크 대상이 지원되지 않으면 전체 복사로 전환합니다. 이전 스냅샷은 기본적으로 삭제하지 않습니다.",
    "تستخدم الملفات غير المتغيرة روابط صلبة على المجلد نفسه، وتستخدم الوجهات الشبكية غير المدعومة نسخًا كاملًا. لا تُحذف اللقطات القديمة افتراضيًا."
  ],
  "smb://192.168.1.20/Backup or \\\\NAS\\Backup": ["smb://192.168.1.20/Backup ou \\\\NAS\\Backup", "smb://192.168.1.20/Backup или \\\\NAS\\Backup", "smb://192.168.1.20/Backup 또는 \\\\NAS\\Backup", "smb://192.168.1.20/Backup أو \\\\NAS\\Backup"],
  "\\\\NAS\\Backup or Z:\\Backup": ["\\\\NAS\\Backup ou Z:\\Backup", "\\\\NAS\\Backup или Z:\\Backup", "\\\\NAS\\Backup 또는 Z:\\Backup", "\\\\NAS\\Backup أو Z:\\Backup"],
  "C:\\Files or \\\\NAS\\Source": ["C:\\Files ou \\\\NAS\\Source", "C:\\Files или \\\\NAS\\Source", "C:\\Files 또는 \\\\NAS\\Source", "C:\\Files أو \\\\NAS\\Source"],
  "· total": ["· total", "· всего", "· 총계", "· الإجمالي"],
  "Snapshot": ["Instantané", "Снимок", "스냅샷", "لقطة"],
  "WORKSPACE": ["ESPACE DE TRAVAIL", "РАБОЧАЯ ОБЛАСТЬ", "작업 공간", "مساحة العمل"],
  "NEW BACKUP": ["NOUVELLE SAUVEGARDE", "НОВАЯ РЕЗЕРВНАЯ КОПИЯ", "새 백업", "نسخ احتياطي جديد"],
  "ACTIVITY": ["ACTIVITÉ", "АКТИВНОСТЬ", "활동", "النشاط"],
  "AUTOMATION": ["AUTOMATISATION", "АВТОМАТИЗАЦИЯ", "자동화", "الأتمتة"],
  "NATIVE REMOTE": ["DISTANT NATIF", "ВСТРОЕННЫЙ УДАЛЁННЫЙ ДОСТУП", "기본 원격", "نقل بعيد أصلي"],
  "PREFERENCES": ["PRÉFÉRENCES", "НАСТРОЙКИ", "환경 설정", "التفضيلات"],
  "CONTENT-ADDRESSED BACKUP": ["SAUVEGARDE ADRESSÉE PAR CONTENU", "КОПИЯ ПО СОДЕРЖИМОМУ", "콘텐츠 주소 기반 백업", "نسخ احتياطي حسب المحتوى"],
  "PIPELINE": ["PIPELINE", "ЭТАПЫ", "파이프라인", "مراحل النسخ"],
  "OPTIMIZATION": ["OPTIMISATION", "ОПТИМИЗАЦИЯ", "최적화", "التحسين"],
  "RECENT": ["RÉCENT", "НЕДАВНИЕ", "최근", "الأحدث"],
  "SCANNING": ["ANALYSE", "СКАНИРОВАНИЕ", "검사", "الفحص"],
  "INTEGRITY": ["INTÉGRITÉ", "ЦЕЛОСТНОСТЬ", "무결성", "السلامة"],
  "SYSTEM": ["SYSTÈME", "СИСТЕМА", "시스템", "النظام"],
  "INTERFACE": ["INTERFACE", "ИНТЕРФЕЙС", "인터페이스", "الواجهة"],
  "SCAN COMPLETE": ["ANALYSE TERMINÉE", "СКАНИРОВАНИЕ ЗАВЕРШЕНО", "검사 완료", "اكتمل الفحص"],
  "ESTIMATED COMPLETION": ["FIN ESTIMÉE", "ОЦЕНКА ЗАВЕРШЕНИЯ", "예상 완료", "الاكتمال المتوقع"],
  "ANALYZING": ["ANALYSE", "АНАЛИЗ", "분석 중", "جارٍ الفحص"],
  "TRANSFERRING": ["TRANSFERT", "ПЕРЕДАЧА", "전송 중", "جارٍ النقل"],
  "REMOTE PROFILE": ["PROFIL DISTANT", "УДАЛЁННЫЙ ПРОФИЛЬ", "원격 프로필", "ملف بعيد"],
  "REMOTE UPLOAD": ["TÉLÉVERSEMENT DISTANT", "УДАЛЁННАЯ ЗАГРУЗКА", "원격 업로드", "رفع بعيد"],
  "REMOTE TRANSFER": ["TRANSFERT DISTANT", "УДАЛЁННАЯ ПЕРЕДАЧА", "원격 전송", "نقل بعيد"],
  "REMOTE RESULT": ["RÉSULTAT DISTANT", "РЕЗУЛЬТАТ ПЕРЕДАЧИ", "원격 결과", "نتيجة النقل البعيد"],
  "DIRECT PATH": ["CHEMIN DIRECT", "ПРЯМОЙ ПУТЬ", "직접 경로", "مسار مباشر"],
  "NETWORK BACKUP": ["SAUVEGARDE RÉSEAU", "СЕТЕВАЯ КОПИЯ", "네트워크 백업", "نسخ احتياطي شبكي"],
  "DUPLICATES": ["DOUBLONS", "ДУБЛИКАТЫ", "중복", "تكرارات"],
  "DATA STRATEGY": ["STRATÉGIE DE DONNÉES", "СТРАТЕГИЯ ДАННЫХ", "데이터 전략", "استراتيجية البيانات"],
  "ISOLATED TRANSFER LAYER": ["COUCHE DE TRANSFERT ISOLÉE", "ИЗОЛИРОВАННЫЙ УРОВЕНЬ ПЕРЕДАЧИ", "격리된 전송 계층", "طبقة نقل معزولة"],
  "GROUP": ["GROUPE", "ГРУППА", "그룹", "مجموعة"],
  "UPDATES": ["MISES À JOUR", "ОБНОВЛЕНИЯ", "업데이트", "التحديثات"],
  "RESTORE": ["RESTAURATION", "ВОССТАНОВЛЕНИЕ", "복원", "الاستعادة"],
  "RESTORING": ["RESTAURATION", "ВОССТАНОВЛЕНИЕ", "복원 중", "جارٍ الاستعادة"],
  "RESTORE SOURCE": ["SOURCE DE RESTAURATION", "ИСТОЧНИК ВОССТАНОВЛЕНИЯ", "복원 원본", "مصدر الاستعادة"],
  "RESTORE CONTENT": ["CONTENU À RESTAURER", "СОДЕРЖИМОЕ ВОССТАНОВЛЕНИЯ", "복원 내용", "محتوى الاستعادة"],
  "RESTORE DESTINATION": ["DESTINATION DE RESTAURATION", "НАЗНАЧЕНИЕ ВОССТАНОВЛЕНИЯ", "복원 대상", "وجهة الاستعادة"],
  "RESTORE REPORT": ["RAPPORT DE RESTAURATION", "ОТЧЁТ О ВОССТАНОВЛЕНИИ", "복원 보고서", "تقرير الاستعادة"],
  "Restore backup": ["Restaurer une sauvegarde", "Восстановить из копии", "백업 복원", "استعادة نسخة احتياطية"],
  "Restore files from snapshots": ["Restaurer des fichiers depuis les instantanés", "Восстановление файлов из снимков", "스냅샷에서 파일 복원", "استعادة الملفات من اللقطات"],
  "Restore files from immutable snapshot manifests, keep the backup's internal layout, and never overwrite existing files.": ["Restaure les fichiers depuis des manifestes d'instantanés immuables, conserve la structure interne de la sauvegarde et n'écrase jamais les fichiers existants.", "Восстанавливает файлы из неизменяемых манифестов снимков, сохраняет внутреннюю структуру копии и никогда не перезаписывает существующие файлы.", "불변 스냅샷 매니페스트에서 파일을 복원하고 백업 내부 구조를 유지하며 기존 파일을 절대 덮어쓰지 않습니다.", "استعادة الملفات من بيانات اللقطات الثابتة مع الحفاظ على البنية الداخلية للنسخة وعدم استبدال الملفات الموجودة أبدًا."],
  "Enter a snapshot folder or manifest path": ["Saisissez un dossier d'instantané ou le chemin d'un manifeste", "Укажите папку снимка или путь к манифесту", "스냅샷 폴더 또는 매니페스트 경로를 입력하세요", "أدخل مجلد لقطة أو مسار بيان"],
  "No complete restorable snapshot was found in the selected location.": ["Aucun instantané complet restaurable n'a été trouvé à l'emplacement sélectionné.", "В выбранном месте не найдено полного снимка для восстановления.", "선택한 위치에서 복원 가능한 완전한 스냅샷을 찾지 못했습니다.", "لم يُعثر على لقطة كاملة قابلة للاستعادة في الموقع المحدد."],
  "Choose a backup target or snapshot folder": ["Choisir une cible de sauvegarde ou un dossier d'instantanés", "Выберите цель резервного копирования или папку снимков", "백업 대상 또는 스냅샷 폴더 선택", "اختر هدف نسخ احتياطي أو مجلد لقطات"],
  "Choose the restore destination folder": ["Choisir le dossier de destination de la restauration", "Выберите папку назначения для восстановления", "복원 대상 폴더 선택", "اختر مجلد وجهة الاستعادة"],
  "Select a snapshot first.": ["Sélectionnez d'abord un instantané.", "Сначала выберите снимок.", "먼저 스냅샷을 선택하세요.", "حدد لقطة أولًا."],
  "Choose a restore destination folder.": ["Choisissez un dossier de destination pour la restauration.", "Выберите папку назначения для восстановления.", "복원 대상 폴더를 선택하세요.", "اختر مجلد وجهة الاستعادة."],
  "Select at least one file.": ["Sélectionnez au moins un fichier.", "Выберите хотя бы один файл.", "파일을 하나 이상 선택하세요.", "حدد ملفًا واحدًا على الأقل."],
  "Choose a backup source": ["Choisir une source de sauvegarde", "Выберите источник резервной копии", "백업 원본 선택", "اختر مصدر النسخة الاحتياطية"],
  "Choose backup folder": ["Choisir le dossier de sauvegarde", "Выбрать папку резервной копии", "백업 폴더 선택", "اختر مجلد النسخة الاحتياطية"],
  "Recent backups": ["Sauvegardes récentes", "Недавние копии", "최근 백업", "النسخ الاحتياطية الأخيرة"],
  "Finish a backup to pick it quickly here.": ["Terminez une sauvegarde pour la sélectionner rapidement ici.", "Завершите копирование, чтобы быстро выбрать её здесь.", "백업을 완료하면 여기에서 빠르게 선택할 수 있습니다.", "أكمل نسخة احتياطية لاختيارها بسرعة هنا."],
  "Backup folder or manifest": ["Dossier de sauvegarde ou manifeste", "Папка копии или манифест", "백업 폴더 또는 매니페스트", "مجلد النسخة الاحتياطية أو البيان"],
  "Backup folder, snapshot folder, or .lattice-snapshot.json path": ["Dossier de sauvegarde, dossier d'instantané ou chemin .lattice-snapshot.json", "Папка копии, папка снимка или путь .lattice-snapshot.json", "백업 폴더, 스냅샷 폴더 또는 .lattice-snapshot.json 경로", "مجلد النسخة الاحتياطية أو مجلد اللقطة أو مسار .lattice-snapshot.json"],
  "Scan snapshots": ["Analyser les instantanés", "Сканировать снимки", "스냅샷 검사", "فحص اللقطات"],
  "Choose restore content": ["Choisir le contenu à restaurer", "Выберите содержимое для восстановления", "복원할 내용 선택", "اختر محتوى الاستعادة"],
  "Restore entire snapshot": ["Restaurer tout l'instantané", "Восстановить весь снимок", "전체 스냅샷 복원", "استعادة اللقطة بالكامل"],
  "Restore selected files": ["Restaurer les fichiers sélectionnés", "Восстановить выбранные файлы", "선택한 파일 복원", "استعادة الملفات المحددة"],
  "Pick the files you need from the snapshot manifest.": ["Choisissez les fichiers nécessaires dans le manifeste de l'instantané.", "Выберите нужные файлы в манифесте снимка.", "스냅샷 매니페스트에서 필요한 파일을 선택하세요.", "اختر الملفات التي تحتاجها من بيان اللقطة."],
  "Destination and options": ["Destination et options", "Назначение и параметры", "대상 및 옵션", "الوجهة والخيارات"],
  "Restore destination folder": ["Dossier de destination de la restauration", "Папка назначения восстановления", "복원 대상 폴더", "مجلد وجهة الاستعادة"],
  "Choose or enter an existing folder": ["Choisissez ou saisissez un dossier existant", "Выберите или введите существующую папку", "기존 폴더를 선택하거나 입력하세요", "اختر مجلدًا موجودًا أو أدخله"],
  "Choose folder": ["Choisir un dossier", "Выбрать папку", "폴더 선택", "اختر مجلدًا"],
  "Read back each file and compare it with the fingerprint in the snapshot.": ["Relit chaque fichier et le compare à l'empreinte de l'instantané.", "Считывает каждый файл и сравнивает его с отпечатком в снимке.", "각 파일을 다시 읽어 스냅샷의 지문과 비교합니다.", "يقرأ كل ملف مرة أخرى ويقارنه بالبصمة في اللقطة."],
  "Restore each file's modified time to its backup value.": ["Restaure la date de modification de chaque fichier à sa valeur de sauvegarde.", "Восстанавливает время изменения каждого файла по значению из копии.", "각 파일의 수정 시간을 백업 당시 값으로 복원합니다.", "يستعيد وقت تعديل كل ملف إلى قيمته في النسخة الاحتياطية."],
  "Files that already exist are skipped, never overwritten.": ["Les fichiers déjà présents sont ignorés et jamais écrasés.", "Существующие файлы пропускаются и никогда не перезаписываются.", "이미 존재하는 파일은 건너뛰며 절대 덮어쓰지 않습니다.", "تُتخطى الملفات الموجودة مسبقًا ولا تُستبدل أبدًا."],
  "Start restore": ["Démarrer la restauration", "Начать восстановление", "복원 시작", "بدء الاستعادة"],
  "Preparing restore": ["Préparation de la restauration", "Подготовка восстановления", "복원 준비 중", "جارٍ تحضير الاستعادة"],
  "Search file paths": ["Rechercher des chemins de fichiers", "Поиск путей файлов", "파일 경로 검색", "البحث عن مسارات الملفات"],
  "Select this page": ["Sélectionner cette page", "Выбрать эту страницу", "이 페이지 선택", "تحديد هذه الصفحة"],
  "Clear": ["Effacer", "Очистить", "지우기", "مسح"],
  "Loading file list…": ["Chargement de la liste des fichiers…", "Загрузка списка файлов…", "파일 목록 불러오는 중…", "جارٍ تحميل قائمة الملفات…"],
  "No matching files.": ["Aucun fichier correspondant.", "Подходящих файлов нет.", "일치하는 파일이 없습니다.", "لا توجد ملفات مطابقة."],
  "Previous page": ["Page précédente", "Предыдущая страница", "이전 페이지", "الصفحة السابقة"],
  "Next page": ["Page suivante", "Следующая страница", "다음 페이지", "الصفحة التالية"],
  "Restore cancelled; completed files were kept": ["Restauration annulée ; les fichiers terminés sont conservés", "Восстановление отменено; завершённые файлы сохранены", "복원 취소됨: 완료된 파일은 유지됩니다", "أُلغيت الاستعادة؛ أُبقيت الملفات المكتملة"],
  "Restore paused": ["Restauration en pause", "Восстановление приостановлено", "복원 일시중지됨", "الاستعادة متوقفة مؤقتًا"],
  "Restore complete; files are ready": ["Restauration terminée ; les fichiers sont prêts", "Восстановление завершено; файлы готовы", "복원 완료: 파일이 준비되었습니다", "اكتملت الاستعادة؛ الملفات جاهزة"],
  "Restore complete; review skipped and failed items": ["Restauration terminée ; vérifiez les éléments ignorés et échoués", "Восстановление завершено; проверьте пропущенные и неудачные элементы", "복원 완료: 건너뛴 항목과 실패한 항목을 확인하세요", "اكتملت الاستعادة؛ راجع العناصر المتخطاة والفاشلة"],
  "Restored": ["Restaurés", "Восстановлено", "복원됨", "تمت الاستعادة"],
  "Skipped": ["Ignorés", "Пропущено", "건너뜀", "تم التخطي"],
  "Restored data": ["Données restaurées", "Восстановлено данных", "복원된 데이터", "البيانات المستعادة"],
  "Elapsed": ["Durée", "Затрачено", "소요 시간", "المدة"],
  "Skipped and failed items": ["Éléments ignorés et échoués", "Пропущенные и неудачные элементы", "건너뛴 항목 및 실패 항목", "العناصر المتخطاة والفاشلة"],
  "Already exists": ["Existe déjà", "Уже существует", "이미 존재함", "موجود بالفعل"],
  "Open restore folder": ["Ouvrir le dossier restauré", "Открыть папку восстановления", "복원 폴더 열기", "فتح مجلد الاستعادة"],
  "Restore again": ["Restaurer à nouveau", "Восстановить снова", "다시 복원", "الاستعادة مرة أخرى"],
  "Verify backup": ["Vérifier la sauvegarde", "Проверить резервную копию", "백업 검증", "التحقق من النسخة الاحتياطية"],
  "Recompute content fingerprints from the snapshot manifest to confirm the copies are still intact years later.": ["Recalculer les empreintes du manifeste de l'instantané pour confirmer que les copies restent intactes des années plus tard.", "Пересчитать отпечатки содержимого по манифесту снимка, чтобы подтвердить целостность копий спустя годы.", "스냅샷 매니페스트에서 콘텐츠 지문을 다시 계산하여 오랜 시간이 지나도 사본이 온전한지 확인합니다.", "أعد حساب بصمات المحتوى من بيان اللقطة للتأكد من سلامة النسخ بعد سنوات."],
  "Recheck snapshot integrity": ["Revérifier l'intégrité de l'instantané", "Повторно проверить целостность снимка", "스냅샷 무결성 재검사", "إعادة فحص سلامة اللقطة"],
  "Choose a snapshot to verify": ["Choisir un instantané à vérifier", "Выберите снимок для проверки", "검증할 스냅샷 선택", "اختر لقطة للتحقق منها"],
  "Verify snapshot integrity": ["Vérifier l'intégrité de l'instantané", "Проверить целостность снимка", "스냅샷 무결성 검증", "التحقق من سلامة اللقطة"],
  "Each file's content hash will be recomputed and compared with the manifest record.": ["Le hachage du contenu de chaque fichier sera recalculé et comparé à l'enregistrement du manifeste.", "Хеш содержимого каждого файла будет пересчитан и сверен с записью в манифесте.", "각 파일의 콘텐츠 해시를 다시 계산하여 매니페스트 기록과 비교합니다.", "ستُعاد حساب بصمة محتوى كل ملف ومقارنتها بسجل البيان."],
  "Read-only check; no files in the snapshot are modified.": ["Vérification en lecture seule ; aucun fichier de l'instantané n'est modifié.", "Проверка только для чтения; файлы снимка не изменяются.", "읽기 전용 검사로 스냅샷의 어떤 파일도 수정하지 않습니다.", "فحص للقراءة فقط؛ لا يتم تعديل أي ملف في اللقطة."],
  "Start verification": ["Lancer la vérification", "Начать проверку", "검증 시작", "بدء التحقق"],
  "Verification paused": ["Vérification en pause", "Проверка приостановлена", "검증 일시중지됨", "التحقق متوقف مؤقتًا"],
  "Preparing verification": ["Préparation de la vérification", "Подготовка проверки", "검증 준비 중", "تحضير التحقق"],
  "Missing file": ["Fichier manquant", "Файл отсутствует", "파일 누락", "ملف مفقود"],
  "Size mismatch": ["Taille différente", "Размер не совпадает", "크기 불일치", "حجم غير مطابق"],
  "Content hash mismatch": ["Hachage du contenu différent", "Хеш содержимого не совпадает", "콘텐츠 해시 불일치", "بصمة المحتوى غير مطابقة"],
  "Unreadable": ["Illisible", "Не читается", "읽을 수 없음", "غير قابل للقراءة"],
  "Unsafe path": ["Chemin dangereux", "Небезопасный путь", "안전하지 않은 경로", "مسار غير آمن"],
  "Unknown fingerprint algorithm": ["Algorithme d'empreinte inconnu", "Неизвестный алгоритм отпечатка", "알 수 없는 지문 알고리즘", "خوارزمية بصمة غير معروفة"],
  "Not in manifest": ["Absent du manifeste", "Нет в манифесте", "매니페스트에 없음", "غير موجود في البيان"],
  "Verification cancelled; checked results were kept": ["Vérification annulée ; les résultats vérifiés sont conservés", "Проверка отменена; проверенные результаты сохранены", "검증 취소됨: 확인된 결과는 유지됩니다", "أُلغي التحقق؛ أُبقيت النتائج المفحوصة"],
  "Verification complete; snapshot is intact": ["Vérification terminée ; l'instantané est intact", "Проверка завершена; снимок цел", "검증 완료: 스냅샷이 온전합니다", "اكتمل التحقق؛ اللقطة سليمة"],
  "Verification complete; problem files found": ["Vérification terminée ; des fichiers problématiques ont été trouvés", "Проверка завершена; найдены проблемные файлы", "검증 완료: 문제 파일 발견", "اكتمل التحقق؛ عُثر على ملفات بها مشكلات"],
  "Intact": ["Intacts", "Целые", "온전함", "سليم"],
  "Issues": ["Problèmes", "Проблемы", "문제", "مشكلات"],
  "Checked data": ["Données vérifiées", "Проверено данных", "검사한 데이터", "بيانات مفحوصة"],
  "Algorithm": ["Algorithme", "Алгоритм", "알고리즘", "الخوارزمية"],
  "Issue details": ["Détail des problèmes", "Подробности проблем", "문제 세부 정보", "تفاصيل المشكلات"],
  "Open snapshot folder": ["Ouvrir le dossier de l'instantané", "Открыть папку снимка", "스냅샷 폴더 열기", "فتح مجلد اللقطة"],
  "Verify again": ["Vérifier à nouveau", "Проверить снова", "다시 검증", "التحقق مرة أخرى"],
  "Export ASC MHL": ["Exporter ASC MHL", "Экспорт ASC MHL", "ASC MHL 내보내기", "تصدير ASC MHL"],
  "Verify latest MHL": ["Vérifier le dernier MHL", "Проверить последний MHL", "최신 MHL 검증", "التحقق من أحدث MHL"],
  "Verify MHL": ["Vérifier un MHL", "Проверить MHL", "MHL 검증", "التحقق من MHL"],
  "Choose an ASC MHL file": ["Choisir un fichier ASC MHL", "Выберите файл ASC MHL", "ASC MHL 파일 선택", "اختر ملف ASC MHL"],
  "Preparing ASC MHL": ["Préparation d'ASC MHL", "Подготовка ASC MHL", "ASC MHL 준비 중", "جارٍ تحضير ASC MHL"],
  "Hashing for ASC MHL": ["Calcul des empreintes ASC MHL", "Вычисление хешей ASC MHL", "ASC MHL 해시 계산 중", "جارٍ حساب بصمات ASC MHL"],
  "ASC MHL exported": ["ASC MHL exporté", "ASC MHL экспортирован", "ASC MHL 내보내기 완료", "تم تصدير ASC MHL"],
  "ASC MHL verified; delivery is intact": ["ASC MHL vérifié ; livraison intacte", "ASC MHL проверен; поставка не повреждена", "ASC MHL 검증 완료; 전달 내용 온전함", "تم التحقق من ASC MHL؛ التسليم سليم"],
  "ASC MHL verified; issues found": ["ASC MHL vérifié ; anomalies détectées", "ASC MHL проверен; обнаружены проблемы", "ASC MHL 검증 완료; 문제 발견", "تم التحقق من ASC MHL؛ تم العثور على مشكلات"],
  "ASC MHL verification cancelled": ["Vérification ASC MHL annulée", "Проверка ASC MHL отменена", "ASC MHL 검증 취소됨", "تم إلغاء التحقق من ASC MHL"],
  "Open MHL folder": ["Ouvrir le dossier MHL", "Открыть папку MHL", "MHL 폴더 열기", "فتح مجلد MHL"],
  "Verified actions": ["Actions vérifiées", "Проверенные действия", "검증된 작업", "إجراءات تم التحقق منها"],
  "Failed actions": ["Actions en échec", "Неудачные действия", "실패한 작업", "إجراءات فاشلة"],
  "Directory hashes": ["Empreintes de dossiers", "Хеши каталогов", "디렉터리 해시", "بصمات المجلدات"],
  "Directory content hash mismatch": ["Empreinte de contenu de dossier différente", "Несовпадение хеша содержимого каталога", "디렉터리 내용 해시 불일치", "عدم تطابق بصمة محتوى المجلد"],
  "Directory structure hash mismatch": ["Empreinte de structure de dossier différente", "Несовпадение хеша структуры каталога", "디렉터리 구조 해시 불일치", "عدم تطابق بصمة بنية المجلد"],
  "Verify the file, directory, and root hashes of an ASC MHL delivery; the manifest is not modified.": ["Vérifier les empreintes de fichiers, de dossiers et racine d'une livraison ASC MHL ; le manifeste n'est pas modifié.", "Проверить хеши файлов, каталогов и корневой хеш поставки ASC MHL; манифест не изменяется.", "ASC MHL 전달물의 파일, 디렉터리 및 루트 해시를 검증합니다. 매니페스트는 수정되지 않습니다.", "تحقق من بصمات الملفات والمجلدات والجذر لتسليم ASC MHL؛ لا يتم تعديل البيان."],
  "MHL file": ["Fichier MHL", "Файл MHL", "MHL 파일", "ملف MHL"],
  "Job completion notifications": ["Notifications de fin de tâche", "Уведомления о завершении задач", "작업 완료 알림", "إشعارات اكتمال المهام"],
  "Send a system notification when a backup, restore, or verification finishes while the window is in the background.": ["Envoyer une notification système lorsqu'une sauvegarde, une restauration ou une vérification se termine alors que la fenêtre est en arrière-plan.", "Отправлять системное уведомление по завершении копирования, восстановления или проверки, если окно неактивно.", "백업, 복원 또는 검증이 완료될 때 창이 백그라운드에 있으면 시스템 알림을 보냅니다.", "إرسال إشعار نظام عند اكتمال النسخ أو الاستعادة أو التحقق بينما تكون النافذة في الخلفية."],
  "Keep running in the tray when closed": ["Rester dans la zone de notification à la fermeture", "Оставаться в трее при закрытии", "닫을 때 트레이에서 계속 실행", "البقاء في شريط النظام عند الإغلاق"],
  "Keep running in the system tray after the main window closes so scheduled tasks can continue; quit fully from the tray menu.": ["Rester dans la zone de notification après la fermeture de la fenêtre principale pour que les tâches planifiées continuent ; quitter complètement depuis le menu de la zone de notification.", "После закрытия главного окна приложение остаётся в системном трее, чтобы плановые задачи продолжали выполняться; полный выход — из меню трея.", "기본 창을 닫은 뒤에도 시스템 트레이에 남아 예약 작업을 계속 실행합니다. 트레이 메뉴에서 완전히 종료할 수 있습니다.", "يبقى التطبيق في شريط النظام بعد إغلاق النافذة الرئيسية لتستمر المهام المجدولة؛ ويمكن الخروج بالكامل من قائمة شريط النظام."],
  "Recommended": ["Recommandé", "Рекомендуется", "권장", "موصى به"],
  "Compatibility with old snapshots only": ["Compatibilité avec les anciens instantanés uniquement", "Только для совместимости со старыми снимками", "이전 스냅샷 호환용", "للتوافق مع اللقطات القديمة فقط"],
  "Used for both deduplication and post-copy verification. SHA-256 is recommended by default; XXH3 suits very large files; MD5 and SHA-1 are kept only for compatibility with old snapshots and are not recommended for new backups.": ["Utilisé pour la déduplication et la vérification après copie. SHA-256 est recommandé par défaut ; XXH3 convient aux très gros fichiers ; MD5 et SHA-1 ne servent qu'à la compatibilité avec les anciens instantanés et ne sont pas recommandés pour les nouvelles sauvegardes.", "Используется для дедупликации и проверки после копирования. По умолчанию рекомендуется SHA-256; XXH3 подходит для очень больших файлов; MD5 и SHA-1 оставлены только для совместимости со старыми снимками и не рекомендуются для новых копий.", "중복 제거와 복사 후 검증에 사용됩니다. 기본적으로 SHA-256을 권장하며, XXH3는 대용량 파일에 적합합니다. MD5와 SHA-1은 이전 스냅샷 호환용으로만 유지되며 새 백업에는 권장하지 않습니다.", "يُستخدم لإزالة التكرار والتحقق بعد النسخ. يُوصى بـ SHA-256 افتراضيًا؛ وXXH3 مناسب للملفات الضخمة؛ ويُحتفظ بـ MD5 وSHA-1 للتوافق مع اللقطات القديمة فقط."],
  "Report logo": ["Logo du rapport", "Логотип отчёта", "보고서 로고", "شعار التقرير"],
  "Show a brand mark in the HTML and PDF report headers; supports PNG and JPG. Leave empty to use the default header.": ["Affichez une marque dans l'en-tête des rapports HTML et PDF ; formats PNG et JPG pris en charge. Laissez vide pour conserver l'en-tête par défaut.", "Показывайте фирменный знак в заголовке отчётов HTML и PDF; поддерживаются PNG и JPG. Оставьте пустым для заголовка по умолчанию.", "HTML 및 PDF 보고서 머리글에 브랜드 표시를 넣습니다. PNG와 JPG를 지원하며, 비워 두면 기본 머리글을 사용합니다.", "اعرض علامة تجارية في رأس تقارير HTML وPDF؛ يدعم PNG وJPG. اتركه فارغًا لاستخدام الرأس الافتراضي."],
  "Not selected": ["Non sélectionné", "Не выбрано", "선택 안 함", "غير محدد"],
  "Choose image": ["Choisir une image", "Выбрать изображение", "이미지 선택", "اختيار صورة"],
  "Remove": ["Retirer", "Удалить", "제거", "إزالة"],
  "Start backup automatically after scanning": ["Démarrer la sauvegarde automatiquement après l'analyse", "Автоматически начинать копирование после сканирования", "검사 후 자동으로 백업 시작", "بدء النسخ الاحتياطي تلقائيًا بعد الفحص"],
  "Once the scan analysis finishes and targets are configured, writing and verification start immediately without another click. When off, you still confirm before starting.": ["Une fois l'analyse terminée et des cibles configurées, l'écriture et la vérification démarrent immédiatement, sans autre clic. Désactivé, vous confirmez toujours avant de démarrer.", "Когда анализ завершён и цели настроены, запись и проверка начинаются сразу, без дополнительного нажатия. Если выключено, запуск по-прежнему требует подтверждения.", "검사 분석이 끝나고 대상이 설정되어 있으면 추가 클릭 없이 즉시 쓰기와 검증을 시작합니다. 꺼져 있으면 시작 전에 항상 확인합니다.", "بعد انتهاء تحليل الفحص وتهيئة الأهداف، تبدأ الكتابة والتحقق مباشرة دون نقرة أخرى. عند الإيقاف، تظل تؤكد قبل البدء."]
};

const localizedNumberRules: Record<TargetLanguage, Array<[RegExp, string]>> = {
  "fr-FR": [
    [/\b1\s+run\b/g, "1 exécution"],
    [/(\d[\d,]*)\s+files/g, "$1 fichiers"],
    [/(\d[\d,]*)\s+source files/g, "$1 fichiers sources"],
    [/(\d[\d,]*)\s+targets/g, "$1 cibles"],
    [/(\d[\d,]*)\s+runs/g, "$1 exécutions"],
    [/(\d[\d,]*)\s+streams/g, "$1 flux"],
    [/(\d[\d,]*)\s+MB\s+buffer/g, "$1 Mo de tampon"],
    [/(\d[\d,]*)\s+hard links/g, "$1 liens physiques"]
  ],
  "ru-RU": [
    [/\b1\s+run\b/g, "1 запуск"],
    [/(\d[\d,]*)\s+files/g, "$1 файлов"],
    [/(\d[\d,]*)\s+source files/g, "$1 исходных файлов"],
    [/(\d[\d,]*)\s+targets/g, "$1 целей"],
    [/(\d[\d,]*)\s+runs/g, "$1 запусков"],
    [/(\d[\d,]*)\s+streams/g, "$1 потоков"],
    [/(\d[\d,]*)\s+MB\s+buffer/g, "$1 МБ буфера"],
    [/(\d[\d,]*)\s+hard links/g, "$1 жёстких ссылок"]
  ],
  "ko-KR": [
    [/\b1\s+run\b/g, "1회 실행"],
    [/(\d[\d,]*)\s+files/g, "$1개 파일"],
    [/(\d[\d,]*)\s+source files/g, "$1개 원본 파일"],
    [/(\d[\d,]*)\s+targets/g, "$1개 대상"],
    [/(\d[\d,]*)\s+runs/g, "$1회 실행"],
    [/(\d[\d,]*)\s+streams/g, "$1개 스트림"],
    [/(\d[\d,]*)\s+MB\s+buffer/g, "$1MB 버퍼"],
    [/(\d[\d,]*)\s+hard links/g, "$1개 하드 링크"]
  ],
  "ar-SA": [
    [/\b1\s+run\b/g, "عملية تشغيل واحدة"],
    [/(\d[\d,]*)\s+files/g, "$1 ملفات"],
    [/(\d[\d,]*)\s+source files/g, "$1 ملفات مصدر"],
    [/(\d[\d,]*)\s+targets/g, "$1 أهداف"],
    [/(\d[\d,]*)\s+runs/g, "$1 عمليات تشغيل"],
    [/(\d[\d,]*)\s+streams/g, "$1 مسارات نقل"],
    [/(\d[\d,]*)\s+MB\s+buffer/g, "$1 ميجابايت مخزن"],
    [/(\d[\d,]*)\s+hard links/g, "$1 روابط صلبة"]
  ]
};

const fragmentRules: Array<[RegExp, string]> = [
  [/(\d[\d,]*)\s*个文件/g, "$1 files"],
  [/(\d[\d,]*)\s*个源文件/g, "$1 source files"],
  [/(\d[\d,]*)\s*个目标/g, "$1 targets"],
  [/(\d[\d,]*)\s*个源目录/g, "$1 source folders"],
  [/(\d[\d,]*)\s*个相同文件/g, "$1 identical files"],
  [/(\d[\d,]*)\s*个媒体文件/g, "$1 media files"],
  [/(\d[\d,]*)\s*个并行目标/g, "$1 parallel targets"],
  [/(\d[\d,]*)\s*次任务/g, "$1 runs"],
  [/(\d[\d,]*)\s*条本地任务记录/g, "$1 local task records"],
  [/(\d[\d,]*)\s*路并发/g, "$1 streams"],
  [/(\d[\d,]*)\s*个百分点/g, "$1 percentage points"],
  [/(\d[\d,]*)\s*毫秒/g, "$1 ms"],
  [/(\d[\d,.]*)\s*秒/g, "$1 sec"],
  [/(\d[\d,]*)\s*分\s*(\d[\d,]*)\s*秒/g, "$1 min $2 sec"],
  [/(\d[\d,]*)\s*小时\s*(\d[\d,]*)\s*分/g, "$1 hr $2 min"],
  [/总计/g, "Total"],
  [/用时/g, "Elapsed"],
  [/个源文件/g, "source files"],
  [/源数据/g, "source data"],
  [/个目标/g, "targets"],
  [/路并发/g, "streams"],
  [/可用/g, "Free"],
  [/(\d+)\s*位/g, "$1-bit"],
  [/实际待写入/g, "To be written"],
  [/实际写入/g, "Written"],
  [/平均有效吞吐/g, "Effective throughput"],
  [/总耗时/g, "Total time"],
  [/预计剩余/g, "ETA"],
  [/本地运行/g, "Local"],
  [/缓冲/g, "buffer"],
  [/当前/g, "Current"],
  [/预计总耗时/g, "Estimated total time"],
  [/纯拷贝约/g, "Copy only"],
  [/复制后校验约/g, "Read-back verify"],
  [/已分析/g, "Analyzed"],
  [/个文件/g, "files"],
  [/个重复项/g, "duplicates"],
  [/个目标的备份/g, "target backup"],
  [/个源目录/g, "source folders"],
  [/个目标/g, "targets"],
  [/次任务/g, "runs"],
  [/条本地任务记录/g, "local task records"],
  [/新文件/g, "new files"],
  [/已验证/g, "verified"],
  [/项待检查/g, "items need review"],
  [/扫描时有/g, "During the scan,"],
  [/个项目无法读取或已跳过，完整信息会写入备份报告。/g, "items were unreadable or skipped. Full details are included in the backup report."],
  [/内容指纹和当前接口策略估算。/g, "content fingerprint, and current interface policy."],
  [/回读目标文件并使用/g, "Reads back the destination and compares with"],
  [/\s比对。/g, "."],
  [/、/g, ", "]
];

const translatedAttributes = ["placeholder", "title", "aria-label"];

function singularizeOne(text: string): string {
  return text.replace(
    /\b1\s+(source folders|targets|files|duplicates|runs|local task records|media files)\b/g,
    (_match, phrase: string) => `1 ${singularizePhrase(phrase)}`
  );
}

function singularizePhrase(phrase: string): string {
  return phrase
    .replace(/source folders$/, "source folder")
    .replace(/targets$/, "target")
    .replace(/files$/, "file")
    .replace(/duplicates$/, "duplicate")
    .replace(/runs$/, "run")
    .replace(/local task records$/, "local task record")
    .replace(/media files$/, "media file");
}

function singularizeFragment(text: string): string {
  return text.replace(
    /\b(source folders|targets|files|duplicates|runs|local task records|media files)\b/g,
    (phrase) => singularizePhrase(phrase)
  );
}

function targetIndex(language: TargetLanguage): number {
  switch (language) {
    case "fr-FR":
      return 0;
    case "ru-RU":
      return 1;
    case "ko-KR":
      return 2;
    case "ar-SA":
      return 3;
  }
}

function localizeEnglishText(input: string, language: TargetLanguage): string {
  const leading = input.match(/^\s*/)?.[0] ?? "";
  const trailing = input.match(/\s*$/)?.[0] ?? "";
  const trimmed = input.trim();
  const exact = multilingualTranslations[trimmed];
  if (exact) return `${leading}${exact[targetIndex(language)]}${trailing}`;

  let output = input;
  for (const [pattern, replacement] of localizedNumberRules[language]) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

export function translateUiText(
  input: string,
  language: UiLanguage = "en-US"
): string {
  if (!input) return input;
  if (/[\\/]/.test(input) && /(^[A-Za-z]:|[\\/]{1,2}[\w.-]+[\\/])/.test(input.trim())) {
    return input;
  }
  if (language === "zh-CN") return input;
  if (!/[\u3400-\u9fff]/.test(input)) {
    return language === "en-US"
      ? input
      : localizeEnglishText(input, language as TargetLanguage);
  }
  const leading = input.match(/^\s*/)?.[0] ?? "";
  const trailing = input.match(/\s*$/)?.[0] ?? "";
  const trimmed = input.trim();
  const exact = exactTranslations[trimmed];
  let output = exact ?? input;
  if (!exact) {
    for (const [pattern, replacement] of fragmentRules) {
      output = output.replace(pattern, replacement);
    }
    output = singularizeOne(output);
  }
  const translated = `${leading}${output}${trailing}`;
  return language === "en-US"
    ? translated
    : localizeEnglishText(translated, language as TargetLanguage);
}

export function installDomTranslation(language: UiLanguage): () => void {
  if (language === "zh-CN") return () => undefined;

  const textOriginals = new Map<Text, { original: string; translated: string }>();
  const attributeOriginals = new Map<Element, Map<string, { original: string; translated: string }>>();
  let active = true;
  let scheduled = false;
  let observer: MutationObserver | null = null;

  const shouldSkipText = (node: Node) => {
    const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    return Boolean(element?.closest("code, input, textarea, script, style, [data-no-i18n]"));
  };

  const shouldSkipAttributes = (node: Node) => {
    const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    return Boolean(element?.closest("code, script, style, [data-no-i18n]"));
  };

  const translateTextNode = (node: Text) => {
    const current = node.nodeValue ?? "";
    const previous = textOriginals.get(node);
    if (previous && current === previous.translated) return;
    const canonical =
      node.previousSibling?.textContent?.trim() === "1"
        ? singularizeFragment(singularizeOne(translateUiText(current)))
        : translateUiText(current);
    const translated =
      language === "en-US"
        ? canonical
        : translateUiText(canonical, language);
    if (translated !== current) {
      textOriginals.set(node, { original: current, translated });
      node.nodeValue = translated;
    }
  };

  const translateAttributes = (element: Element) => {
    for (const attribute of translatedAttributes) {
      const current = element.getAttribute(attribute);
      if (!current) continue;
      const records = attributeOriginals.get(element) ?? new Map();
      const previous = records.get(attribute);
      if (previous && current === previous.translated) continue;
      const translated = translateUiText(current, language);
      if (translated !== current) {
        records.set(attribute, { original: current, translated });
        attributeOriginals.set(element, records);
        element.setAttribute(attribute, translated);
      }
    }
  };

  const apply = () => {
    if (!active || !document.body) return;
    observer?.disconnect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!shouldSkipText(node)) translateTextNode(node as Text);
    }
    for (const element of document.body.querySelectorAll("*")) {
      if (!shouldSkipAttributes(element)) translateAttributes(element);
    }
    observer?.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: translatedAttributes
    });
  };

  const schedule = () => {
    if (scheduled || !active) return;
    scheduled = true;
    window.requestAnimationFrame(() => {
      scheduled = false;
      apply();
    });
  };

  observer = new MutationObserver(schedule);
  apply();

  return () => {
    active = false;
    observer?.disconnect();
    for (const [node, record] of textOriginals) {
      if (node.nodeValue === record.translated) node.nodeValue = record.original;
    }
    for (const [element, records] of attributeOriginals) {
      for (const [attribute, record] of records) {
        if (element.getAttribute(attribute) === record.translated) {
          element.setAttribute(attribute, record.original);
        }
      }
    }
    textOriginals.clear();
    attributeOriginals.clear();
  };
}
