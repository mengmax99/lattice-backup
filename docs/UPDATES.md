# 自动更新

Lattice Backup 使用 Tauri Updater。默认行为如下：

- 启动后延迟检查一次。
- 两次自动检查之间至少间隔 24 小时。
- 设置页可以关闭自动检查，也可以手动“立即检查”。
- 发现新版本后只提示，不自动下载。
- 用户确认后才下载并启动安装程序。
- 正在扫描、备份或上传时禁止安装更新。
- 更新包必须通过内嵌公钥的数字签名校验。

当前已发布的 0.8.5 构建未配置更新服务器地址和 Updater 公钥，因此设置页会显示
“此构建尚未配置更新服务器”。这不影响其他功能。

## 发布配置

生成一次 Updater 密钥，并安全保存私钥：

```bash
npm run tauri -- signer generate -w D:\secure\lattice-updater.key
```

不要把私钥提交到 Git。构建带自动更新的发布包时设置：

```powershell
$env:LATTICE_UPDATE_ENDPOINT="https://github.com/mengmax99/lattice-backup/releases/latest/download/latest.json"
$env:LATTICE_UPDATER_PUBLIC_KEY="<tauri signer 输出的公钥>"
$env:TAURI_SIGNING_PRIVATE_KEY="D:\secure\lattice-updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<私钥密码>"
.\scripts\build.ps1
```

macOS 和 Linux 使用相同的环境变量运行对应构建脚本。

构建脚本会生成临时 Tauri 配置，并启用 `createUpdaterArtifacts`。发布目录中会
产生安装包和 `.sig` 签名文件。更新服务器必须提供 Tauri Updater JSON，并在
`platforms` 中引用这些安装包和签名。

更新配置默认写入两个清单地址：

- GitHub Releases 的 `latest.json`（主地址）。
- Gitee 仓库 `main` 分支的 `updater/latest-gitee.json`（国内回退地址）。

更新器按顺序尝试两个地址，GitHub 不可达时自动回退到 Gitee。可以用
`LATTICE_UPDATE_ENDPOINT_GITEE` 覆盖 Gitee 地址。

典型静态清单：

```json
{
  "version": "0.8.5",
  "notes": "Release notes",
  "pub_date": "2026-12-04T00:00:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "contents of the .sig file",
      "url": "https://github.com/mengmax99/<repo>/releases/download/v0.8.5/Lattice-Backup-setup.exe"
    }
  }
}
```

## 生成更新清单

构建完成后，NSIS 安装包旁边会生成 `.sig` 签名文件。使用仓库脚本生成
`latest.json`：

```bash
node scripts/generate-latest-json.mjs \
  --endpoint "https://github.com/mengmax99/lattice-backup/releases/latest/download/latest.json" \
  --notes-file docs/releases/v0.8.6.md
```

脚本会从 `tauri.conf.json` 读取版本号，定位 NSIS 安装包和对应的 `.sig`，
并生成带签名的更新清单。GitHub 会把资产名中的空格替换为点，脚本已按该
规则生成下载 URL。Gitee 保留资产原名，生成镜像清单时用 `--asset-name`
指定安装包原始文件名：

```bash
node scripts/generate-latest-json.mjs \
  --base-url "https://gitee.com/max-zzz99/lattice-backup/releases/download/v0.8.6" \
  --asset-name "Lattice Backup_0.8.6_x64-setup.exe" \
  --output updater/latest-gitee.json \
  --notes-file docs/releases/v0.8.6.md
```

`updater/latest-gitee.json` 随版本一起提交并推送到 Gitee 的 `main` 分支，
作为应用内的国内更新回退地址。

发布时把安装包、`.sig` 和 `latest.json` 上传到同一个 Release，例如：

```bash
gh release upload v0.8.6 \
  "src-tauri/target/release/bundle/nsis/Lattice Backup_0.8.6_x64-setup.exe" \
  "src-tauri/target/release/bundle/nsis/Lattice Backup_0.8.6_x64-setup.exe.sig" \
  "src-tauri/target/release/bundle/latest.json"
```

正式发布时建议通过 GitHub Actions 或另一个可信 CI 构建，把私钥和密码保存为
CI secrets。更新清单必须通过 HTTPS 提供。
