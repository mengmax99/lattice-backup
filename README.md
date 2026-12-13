# Lattice Backup

**本地优先、可验证、可审计的多目标文件备份工具。**

作者 / Author：[Max-Zzz](https://github.com/mengmax99)

**语言 / Languages：** 简体中文 · [English](README.md) · [Français](README.fr.md) · [Русский](README.ru.md) · [한국어](README.ko.md) · [العربية](README.ar.md)

![Version](https://img.shields.io/badge/version-0.10.0-0b9073)
![Status](https://img.shields.io/badge/status-active%20development-e05d7b)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-3476e8)
[![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-7764d9)](LICENSE)
[![Sponsor](https://img.shields.io/badge/sponsor-support%20development-e05d7b)](SPONSOR.md)
[![Gitee](https://gitee.com/max-zzz99/lattice-backup/badge/star.svg?theme=dark)](https://gitee.com/max-zzz99/lattice-backup)

**国内镜像：** [Gitee](https://gitee.com/max-zzz99/lattice-backup)（代码、安装包与发布说明同步更新，国内下载更快）

Lattice Backup 是一个使用 Rust、Tauri 和 React 构建的本地备份工具。它针对摄影、视频、素材归档和 NAS 用户最关心的问题：**重复内容识别、多目标写入、完整性校验、长任务稳定性，以及可交付的备份报告。**

> [!WARNING]
> Lattice Backup 仍在积极开发中，**尚未完成全面测试，可能存在缺陷或数据损坏风险**。
> 不要把它作为唯一备份。请始终保留至少一份独立副本，并实际验证备份文件可以读取和恢复。

> 当前状态：**Development Preview**。自动化测试和 Windows 冒烟测试不能证明所有硬件、网络、
> 文件系统与异常场景都安全。macOS 和 Linux 仍需要各自的平台发布验证。

---

## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-lattice.jpg"><img src="docs/screenshots/overview-lattice.jpg" alt="Lattice 彩色主题：中文总览界面"></a><br>
      <sub>中文 · Lattice 彩色主题总览</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-terminal.jpg"><img src="docs/screenshots/overview-terminal.jpg" alt="Lattice 终端主题：中文总览界面"></a><br>
      <sub>中文 · Terminal 终端主题总览</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/backup-lattice.jpg"><img src="docs/screenshots/backup-lattice.jpg" alt="Lattice 新建备份：源目录、多目标与内容处理策略"></a><br>
      <sub>新建备份 · 源目录、多目标与内容策略</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/restore-lattice.jpg"><img src="docs/screenshots/restore-lattice.jpg" alt="Lattice 恢复备份：从快照清单还原文件"></a><br>
      <sub>恢复备份 · 从快照清单还原文件</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/verify-lattice.jpg"><img src="docs/screenshots/verify-lattice.jpg" alt="Lattice 验证备份：重新计算内容指纹并复检快照完整性"></a><br>
      <sub>验证备份 · 重新计算内容指纹复检完整性</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/backup-en-terminal.jpg"><img src="docs/screenshots/backup-en-terminal.jpg" alt="Lattice English 终端主题：新建备份界面"></a><br>
      <sub>English · Terminal 终端主题</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/overview-en-lattice.jpg"><img src="docs/screenshots/overview-en-lattice.jpg" alt="Lattice English 彩色主题：总览界面"></a><br>
      <sub>English · Lattice 彩色主题</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/preferences-ar-lattice.jpg"><img src="docs/screenshots/preferences-ar-lattice.jpg" alt="Lattice 阿拉伯语从右到左偏好设置界面"></a><br>
      <sub>العربية · 从右到左（RTL）偏好设置</sub>
    </td>
  </tr>
</table>

<details>
  <summary>更多界面：偏好设置（六语言与双主题切换）</summary>
  <p align="center">
    <a href="docs/screenshots/preferences-lattice.jpg"><img src="docs/screenshots/preferences-lattice.jpg" width="85%" alt="Lattice 偏好设置：界面语言、视觉主题与任务通知"></a>
  </p>
</details>

## 为什么是 Lattice

普通复制工具通常只负责把文件从 A 写到 B，很难回答下面这些问题：

- 两个文件是否真的内容相同？
- 目标文件和源文件是否逐字节一致？
- 多块硬盘、NAS 和同步目录是否都完成了写入？
- 视频和音频文件是什么格式，是否成功生成封面或连续静帧？
- 长时间复制中断后，能否继续而不是从头开始？
- 最终能否提供一份可打印、可审计的完整报告？

Lattice Backup 围绕这些需求设计，而不是做一个功能复杂的文件浏览器。

## 核心能力

### 内容查重

- 多目录递归扫描。
- 先按文件大小预筛，再比较完整内容哈希。
- 支持 MD5、SHA-1、SHA-256 和 XXH3-64。
- 可选排除规则：通配符（`*.tmp`、`node_modules`）、跳过系统目录和最大文件大小。
- 可选择跳过重复内容，或保留每个重复路径。
- 扫描过程只读取源文件，不会移动、重命名或删除源文件。

### 多目标备份

- 一次选择多个本地、外接或已挂载网络目录。
- 每个目标独立复制和校验。
- 复制前用预计写入量对比每个目标的可用空间，空间不足时在页面上给出警示。
- 可在偏好设置中开启「扫描完成后自动开始备份」，省去扫描后的再次确认。
- 根据目标类型自动选择并发流和缓冲区。
- 自动记录每个目标的写入量、验证数、失败数、平均速度和耗时。

### 任务模板与计划

- 保存常用源目录、目标目录、校验算法、视频静帧和报告语言。
- 支持仅手动、每日或每周计划。
- 计划任务复用同一套扫描、复制、校验和报告引擎，不建立第二套复制流程。
- 手动任务和计划任务共用运行锁，避免同一时间启动多个复制任务。
- 关闭主窗口时默认留在系统托盘，计划任务继续运行；可在「偏好设置」中改为关闭即退出。从托盘菜单可彻底退出应用。
- 任务完成时，如果窗口不在前台，会发送系统通知；通知可在「偏好设置」中关闭。
- 每次计划执行都会写入普通任务历史，并保留上次完成时间和下一次运行时间。

### 增量快照

- 每次成功任务进入独立、不会被后续任务覆盖的快照目录。
- 每个快照包含 `.lattice-snapshot.json` 清单，记录快照编号、源目录、相对路径、大小、内容指纹和媒体信息。
- 同一源集合自动寻找上一份完整快照作为比较基线。
- 同卷本地目标优先为未变化文件创建硬链接，避免重复写入数据。
- 新文件和内容发生变化文件会完整写入；路径未变但内容变化会标记为“修改”。
- 网络目标或文件系统不支持硬链接时，自动回退为完整复制。
- 旧快照默认全部保留。只有用户显式开启保留策略并设置数量后，才会清理更早的快照。
- HTML、PDF、Excel、JSON 和 CSV 报告记录新增、修改、复用、硬链接、复制回退和删除候选。
- 未完成任务保留工作目录和断点文件，下一次任务仍可继续断点续传。

### 从快照恢复

- 在「恢复备份」中直接扫描备份目标、快照目录或 `.lattice-snapshot.json` 清单文件。
- 自动列出所有来源集合的完整快照，按创建时间倒序排列。
- 默认恢复整份快照，也可以从清单中搜索、分页并勾选部分文件。
- 恢复到用户选定的目录，保持快照内部的相对结构；不会写回原始绝对路径。
- 目标已存在同名文件时跳过并列入结果，绝不覆盖现有数据。
- 恢复时可选择逐文件回读校验，并把修改时间还原为备份时的值。
- 支持暂停、继续与取消；取消时保留已完成的文件，未完成文件不会留下临时文件。
- 不保存恢复历史，也不修改源目录或快照本身。

### 验证快照完整性

- 在「验证备份」中扫描备份目标、快照目录或 `.lattice-snapshot.json` 清单。
- 只读地重新计算快照内每个文件的内容哈希，并与清单记录逐一比对，不会修改快照。
- 覆盖 MD5、SHA-1 与 SHA-256 旧清单；新备份可使用 SHA-256 或 XXH3-64。
- 可把完整快照导出为 ASC MHL 2.0（`ascmhl/NNNN_*.mhl` 与 `ascmhl_chain.xml`），包含逐文件指纹、目录哈希与根哈希，供影视交付使用。
- 可校验本工具或其他工具生成的 ASC MHL：逐文件比对、复算目录与根哈希，并核对链记录中的 C4 指纹；在「验证备份」中选择快照后可直接导出，也可选择任意 `.mhl` 文件校验。
- 快照使用 SHA-256 时，导出会重新读取文件并记录 MD5 与 XXH64（ASC MHL 2.0 不包含 SHA-256）。
- 可在任意两份快照之间对比，恢复前列出新增、修改和删除的文件及其大小。
- 显示文件与字节进度、实时速度和预计剩余时间；支持暂停、继续与取消。
- 按文件缺失、大小不一致、哈希不一致、无法读取、路径不安全、算法未知分类列出异常。
- 验证结果不写入任务历史，也不会自动修复或替换损坏文件。

### 原生远程传输

- 独立 SFTP 客户端，不依赖系统挂载或外部 `sftp` 命令。
- 独立 FTP / FTPS 客户端，支持普通 FTP、显式 TLS 和隐式 TLS。
- 普通 FTP 在界面中明确标记为不安全协议。
- 上传先写入远端 `.lattice-part` 临时文件，支持按远端文件大小继续传输。
- 回读校验可选择 MD5、SHA-1 或 SHA-256；校验通过后才把临时文件重命名为正式文件。
- 远端已存在同名文件时默认不覆盖；可先比对远端哈希并复用相同内容，或由用户显式允许覆盖。
- 连接信息保存为非敏感配置；密码只写入 Windows Credential Manager、macOS Keychain 或 Linux Secret Service。
- SFTP 支持固定 SHA-256 主机密钥指纹，避免无提示接受未知服务器。
- FTPS 默认验证系统信任链；接受无效证书必须单独开启，并会持续显示风险提示。

### 长时间传输稳定性

- 大文件采用流式分块复制，不会一次性载入内存。
- 每 256 MB 写入断点信息。
- 中断后保留 `.lattice-part` 临时文件，可继续断点续传。
- 每个文件最多自动重试 3 次。
- 成功写入并完成可选校验后，才将临时文件改成正式文件名。
- 同名但内容不同的目标文件不会自动覆盖，而是记录为冲突。

### 完整性验证

- 可以关闭复制后校验以缩短任务时间。
- 可以选择 MD5、SHA-1、SHA-256 或 XXH3-64。
- 开启校验后，会回读目标文件并比较完整内容哈希。
- 重要归档建议使用 SHA-256；XXH3-64 在大文件场景速度最快。

### 媒体信息与静帧

- 内置 FFmpeg/FFprobe，不依赖用户预装媒体解析工具。
- 读取视频、音频、图像、轨道、时长、分辨率、编码、码率和标签。
- 支持单帧、5 帧连贯静帧和 10 帧连贯静帧。
- 多帧模式会从视频有效时长内随机选择起点，连续截取一小段画面。
- HTML 和 PDF 使用完整缩略图网格，不裁切画面。
- Excel 和 CSV 报告记录帧序列文件。

### 完整报告

每个目标生成五种报告：

- `HTML`：适合浏览器查看。
- `PDF`：A4 横向，适合打印和归档。
- `Excel`：适合筛选和二次统计。
- `JSON`：适合自动化处理。
- `CSV`：适合导入其他工具。

报告包含内容指纹、快照对比、新增/修改/复用/删除候选、冲突、失败、重试、断点续传、速度和媒体信息。应用界面与报告模板均支持简体中文、English、Français、Русский、한국어和العربية，并可独立选择。

- 可选自定义 Logo（PNG 或 JPG），嵌入 HTML 报告页眉和 PDF 报告封面。
- 任务历史支持按报告编号、目标路径或快照搜索，并按完成状态与最近 7 / 30 天筛选。

## 界面

- 中文、English、Français、Русский、한국어和العربية界面切换。
- 六种报告语言，覆盖 HTML、PDF、Excel、CSV 和 JSON。
- 阿拉伯语界面和 HTML/Excel 报告使用从右到左排版；路径与内容指纹保持从左到右。
- 扫描、复制和远程上传进度使用当前语言展示阶段、文件数、容量、速度、百分比和预计剩余时间。
- 文件数、目标数、任务数和时长使用本地复数规则与数字格式；路径、哈希、网络地址保持 LTR。
- `Lattice` 彩色分区主题。
- `Terminal` 终端主题：黑底荧光绿、等宽字体、绿色线框和 CRT 扫描线。
- 算法选择、当前哈希、备份目标和报告入口集中展示。
- 任务历史和媒体选项都有独立区块。

## 平台与协议

| 平台 / 协议 | 状态 |
| --- | --- |
| Windows 10 / 11 | 主要发布平台，已测试 |
| macOS | 源码构建支持，实验性 |
| Linux | 源码构建支持，实验性 |
| SMB 2/3、Windows UNC、映射盘 | 已支持 |
| macOS Finder 挂载、Linux GVFS | 已支持 |
| AFP / NFS / WebDAV | 通过系统挂载支持 |
| SFTP | 已支持原生客户端、密码凭据库、断点续传和远端回读校验 |
| FTPS 显式 TLS | 已支持原生客户端、证书验证、续传和回读校验 |
| FTPS 隐式 TLS | 已支持原生客户端、证书验证、续传和回读校验 |
| FTP | 已支持原生客户端；协议不加密，界面明确标记为不安全 |
| 百度网盘 / 夸克 / 115 / 阿里云盘 | 可通过客户端同步目录使用；尚未接入官方 OAuth |

网盘和远程协议不会使用非官方私有接口。正式 API 直连需要依次完成开放平台申请、应用审核、OAuth 授权和 Token 刷新。

## 升级

未配置更新清单的开发构建采用关闭程序后覆盖安装的方式升级。Windows 覆盖安装、
macOS 替换应用和 Linux 包升级时，只要继续使用应用标识 `com.lattice.backup`，
界面设置、任务模板和历史记录通常会保留；备份目标、快照和报告位于用户选择的目录，
不会因程序升级被删除。

升级前请等待或取消正在运行的任务，并保留上一版安装包以便回退。完整说明见
[docs/UPGRADING.md](docs/UPGRADING.md)。不要在卸载时勾选删除应用数据，除非确定
不再需要本地任务模板和历史。

0.8.5 及更早的版本没有内置更新端点，需要手动安装一次 0.8.6 或更新版本；
之后的版本可以直接在应用内更新。安装包同时发布在
[Gitee Releases](https://gitee.com/max-zzz99/lattice-backup/releases)，国内用户
可以直接下载手动升级；应用内自动更新清单目前读取 GitHub 发布页。

带 Updater 配置的正式发布版会每天最多自动检查一次新版本。下载和安装始终需要
用户确认；扫描、备份或上传期间不会安装更新。应用内更新会依次尝试 GitHub 与
Gitee 的更新清单，GitHub 不可达时自动回退到 Gitee 镜像。开发构建未配置更新
服务器时会显示“尚未配置更新服务器”。发布配置见 [docs/UPDATES.md](docs/UPDATES.md)。

## 数据安全原则

- 本地运行，不上传文件，不包含遥测。
- 扫描只读取源文件。
- 备份不会修改、移动或删除源文件。
- 未知冲突不会自动覆盖。
- 网络凭据由操作系统管理，应用不保存密码。
- 报告保存在每个目标的 `.lattice-reports` 目录。
- 关闭复制后校验会提高速度，但无法发现“大小相同、内容不同”的损坏。

这不是系统镜像或裸机恢复工具。默认目标是文件内容备份；ACL、扩展属性、系统状态和特殊文件元数据不在当前完整备份承诺内。

## 大文件稳定性测试

项目包含一个手动大文件压力测试，可选择文件大小和目标磁盘。测试会自动创建独立临时目录，并在结束后删除源文件、目标副本和中间文件。

| 文件大小 | 扫描耗时 | 复制与回读校验 | 有效吞吐 | 结果 |
|---|---:|---:|---:|---|
| 1 GB | 6.23 秒 | 10.64 秒 | 96.22 MB/s | 通过 |
| 10 GB | 1 分 19 秒 | 1 分 49 秒 | 93.83 MB/s | 通过 |
| 100 GB | 8 分 42 秒 | 29 分 41 秒 | 57.51 MB/s | 通过 |

以上数据来自 Windows 测试机器，仅用于稳定性参考，不代表所有硬件配置。100 GB 测试期间进程内存保持在约 14 MB，确认使用流式处理。

PowerShell 手动测试示例：

```powershell
$env:LATTICE_STRESS_ROOT = Join-Path $env:TEMP "lattice-transfer-stress"
$env:LATTICE_STRESS_SIZE_GB = "10"

cargo test --release --manifest-path src-tauri/Cargo.toml `
  manual_large_file_stability -- --ignored --nocapture
```

该测试默认会进行额外的源/目标哈希复算。特大文件可使用：

```powershell
$env:LATTICE_STRESS_SKIP_REHASH = "1"
```

这会跳过多余的第三遍读取，但应用自身的复制后回读 SHA-256 校验仍然执行。

## 快速开始

### Windows 安装版

[GitHub Releases](https://github.com/mengmax99/lattice-backup/releases) 与
[Gitee Releases](https://gitee.com/max-zzz99/lattice-backup/releases) 同步提供：

- NSIS 安装程序（`.exe`）。
- MSI 安装程序（`.msi`），按 `zh-CN` 和 `en-US` 两种安装向导语言各生成一个。
- 每个安装包各自的 `.sig` 签名文件；应用内更新在下载和安装前用它校验来源。
- `latest.json`：自动更新清单，记录最新版本号、双语更新说明和安装包下载地址。
- `checksums.txt`：上述安装包的 SHA-256 校验值。

当前开发版要求 Windows 10/11 x64。

### 从源码运行

前置依赖：

- Node.js 20+
- Rust stable
- Tauri 2 对应平台依赖
- Windows：Visual Studio C++ Build Tools 与 WebView2
- macOS：Xcode Command Line Tools
- Linux：WebKitGTK 4.1 等 Tauri 系统依赖

```bash
# GitHub
git clone https://github.com/mengmax99/lattice-backup.git
# 或 Gitee 国内镜像
git clone https://gitee.com/max-zzz99/lattice-backup.git
cd lattice-backup
npm ci
npm run prepare:media
npm run app
```

### 构建发布包

```bash
npm ci
npm run prepare:media
npm run build
npm run tauri build
```

Windows 需要 MSVC 工具链，也可以直接运行 `scripts/build.ps1`。macOS 和 Linux
可以运行 `scripts/build-macos.sh`、`scripts/build-linux.sh`。正式分发前，
macOS 仍需 Developer ID 签名和公证，Windows 建议进行代码签名。

## 测试

```bash
npm run build
npm run test:unit
cargo test --manifest-path src-tauri/Cargo.toml
```

`npm run test:unit` 使用 Vitest 覆盖纯前端逻辑（计划时间计算、设置迁移和备份耗时估算）；`npm test` 会依次执行构建、前端单元测试和 Rust 测试。

常规测试覆盖：

- 内容哈希和查重，包括 XXH3-64 与 MD5/SHA-1 旧清单。
- 扫描排除规则（通配符、系统目录和最大文件大小）。
- 多目标复制。
- SHA-256 回读校验。
- 断点续传。
- 映射盘和 UNC 路径分类。
- 音视频元数据。
- 单帧和多帧报告。
- 自定义报告 Logo 在 HTML 与 PDF 中的嵌入。
- HTML、PDF、Excel、JSON、CSV 报告生成。
- 两份快照清单之间的差异对比。
- ASC MHL 2.0 导出与校验：C4 编码、按官方参考实现核对的 Appendix G 目录哈希、篡改检测、第二代动作标记与链校验。
- 快照发现与恢复：整份/勾选恢复、跳过已存在文件、复制后校验、修改时间还原与取消。
- 前端计划、设置归一化与耗时估算（Vitest）。

大文件压力测试标记为 ignored，不会拖慢日常 CI，需要显式执行。

## 项目结构

```text
.
├─ src/                         React 界面、六语言和双主题
├─ src/lib/domain.test.ts       Vitest：计划、设置与耗时估算测试
├─ src-tauri/
│  ├─ src/                      扫描、复制、校验、媒体与报告后端
│  ├─ src/diff.rs               验证页使用的只读快照对比
│  ├─ src/mhl.rs                ASC MHL 2.0 导出与交付校验
│  ├─ resources/                字体、FFmpeg/FFprobe 与许可证
│  └─ tauri.conf.json           Tauri 打包配置
├─ vendor/genpdf/               PDF 排版依赖
├─ docs/                        架构、开源发布与云服务接入说明
├─ scripts/                     可移植开发、媒体准备与构建脚本
└─ package.json
```

## 已知限制

- macOS 和 Linux 尚未达到 Windows 发布版测试覆盖。
- 原生远程客户端当前使用密码认证；SSH 私钥认证尚未加入。
- 网盘尚未接入官方 OAuth API。
- 计划任务要求应用保持运行；当前不安装常驻系统服务。
- 硬链接复用仅在目标文件系统支持硬链接时生效，否则会完整复制。
- 当前每次任务仍会完整扫描源目录；尚未提供跨任务的文件元数据快速索引缓存。
- 没有 iPhone/iPad 系统级备份。
- 恢复以文件为单位：空目录、ACL 与扩展属性不会重建。
- 当前不是系统镜像、裸机恢复或数据库一致性备份工具。

## 路线图

- Windows 安装包的 Authenticode 代码签名。
- 原生远程客户端的 SSH 私钥认证和并发流调优。
- 官方网盘 OAuth 接入。
- 跨任务增量索引缓存。
- 更强的特殊文件元数据处理。

当前开发与测试资源集中在 Windows 发布版。macOS 与 Linux 的发布构建、Developer ID
签名和公证暂不安排。

## 参与贡献

欢迎在 [GitHub Issues](https://github.com/mengmax99/lattice-backup/issues) 或
[Gitee Issues](https://gitee.com/max-zzz99/lattice-backup/issues) 提交问题、复现步骤和稳定性测试结果。

提交 Pull Request 时请遵循：

1. 不破坏源文件只读原则。
2. 不引入静默覆盖或静默删除。
3. 新路径、复制或校验逻辑必须附带回归测试。
4. 不提交网络密码、访问令牌、用户路径或未脱敏日志。
5. 提交前运行前端构建和 Rust 测试。
6. 第三方组件必须保留许可证和来源说明。

## 开源原则

- 本地优先。
- 无遥测。
- 用户可以验证每一个成功写入的文件。
- 迁移、冲突和失败必须明确可见。
- 许可证和第三方来源必须透明。
- 不用非官方接口冒充云盘官方集成。

## 开源组件与致谢

本项目并非所有代码都由项目作者从零编写。应用建立在 Tauri、React、Rust
开源生态之上，并包含公开第三方代码；这些组件的版权归各自作者所有。

本地内置的 `vendor/genpdf` 来自 **genpdf 0.2.0**，原作者为 Robin Krahl
及贡献者，使用 Apache-2.0 或 MIT 许可证。媒体功能使用 FFmpeg / FFprobe，
PDF 字体使用 Noto Sans、Vazirmatn 和 Nanum Gothic 等开源字体。

完整来源、作者、许可证和感谢名单见
[`ACKNOWLEDGEMENTS.md`](ACKNOWLEDGEMENTS.md) 与
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

## 许可证

Lattice Backup 采用 **GNU AGPL v3.0 or later** 发布，完整文本见
[`LICENSE`](LICENSE)。如果修改后的版本通过网络向用户提供服务，需要按 AGPL
第 13 条向这些用户提供对应源代码。

无法遵守 AGPL 或需要闭源商业分发的组织，可以另行申请
[商业授权](COMMERCIAL_LICENSE.md)。第三方组件和分发义务见
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

当前发布包内置的 `ffmpeg-static` 是启用 GPL 组件的 FFmpeg 构建，继续遵守其
原有 GPL 条款；项目主体使用 AGPL-3.0-or-later，两者可以兼容分发。

AGPL 的效力与代码托管平台无关。无论发布在 GitHub、Gitee 还是自有服务器，
只要保留完整许可证、源代码和必要署名，项目就继续按 AGPL 授权；Gitee 的平台
服务条款不会替代项目的开源许可证。

## 赞助与支持

如果 Lattice Backup 对你有帮助，可以自愿赞助项目的持续开发和跨平台测试。
赞助不代表购买商业授权或优先技术支持；商业授权仍以单独书面协议为准。

<p align="center">
  <img src="assets/sponsor/wechat-pay-qr.jpg" width="170" alt="微信支付赞助收款码">
  &nbsp;&nbsp;&nbsp;
  <img src="assets/sponsor/alipay-qr.jpg" width="170" alt="支付宝赞助收款码">
  &nbsp;&nbsp;&nbsp;
  <img src="assets/sponsor/afdian-qr.jpg" width="170" alt="爱发电赞助二维码">
</p>

也可以通过[爱发电](https://afdian.com/u/06824dcc238011ef917852540025c377)赞助。
完整说明、各平台二维码与收款安全提示见 [`SPONSOR.md`](SPONSOR.md)。

发布二进制包时仍需附带：

- 根目录 `LICENSE`
- `THIRD_PARTY_NOTICES.md`
- `src-tauri/resources/licenses/` 中的全部 FFmpeg、FFprobe 和字体许可证
- 与所发布 FFmpeg 构建对应的源码获取方式

## 参与与安全

- [贡献指南](CONTRIBUTING.md)
- [安全策略](SECURITY.md)
- [隐私说明](PRIVACY.md)
- [行为准则](CODE_OF_CONDUCT.md)
- [开源组件与致谢](ACKNOWLEDGEMENTS.md)
- [赞助与支持](SPONSOR.md)
- [代码来源与质量审计](docs/CODE_AUDIT.md)
- [架构说明](docs/ARCHITECTURE.md)
- [诊断日志与问题反馈](docs/DIAGNOSTICS.md)
- [开源发布清单](docs/OPEN_SOURCE_RELEASE.md)
- [更新记录](CHANGELOG.md)

## English summary

Lattice Backup is a local-first, cross-platform backup utility focused on content deduplication, multi-destination writes, resumable large-file transfers, hash verification, media metadata, still-frame previews, and printable audit reports.

The Windows build is the primary supported release. macOS and Linux source builds are available but still experimental. The UI supports Chinese, English, French, Russian, Korean, and Arabic. Reports are available as HTML, PDF, Excel, JSON, and CSV.

The project contains no telemetry, never modifies source files, avoids automatic overwrite on conflicts, and includes native SFTP, explicit/implicit FTPS, and plain FTP clients with resumable uploads and read-back verification.
